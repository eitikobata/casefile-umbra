import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * Gemini TTS returns raw 16-bit PCM samples, not a real WAV file (their own
 * docs wrap the output with Python's `wave` module before saving it). We
 * have to build the RIFF/fmt/data header ourselves before sending this
 * buffer anywhere that expects a real WAV container - otherwise Gemini's
 * own audio-understanding endpoint rejects it with 400 INVALID_ARGUMENT.
 */
function pcmToWav(pcm: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // fmt chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

export interface GeneratedTestimony {
  sourceName: string;
  sourceRole: string;
  testimony: string;
  hasPlantedInconsistency: boolean;
}

@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);

  private readonly apiKey: string;
  private readonly textModel: string;
  private readonly embeddingModel: string;
  private readonly ttsModel: string;
  private readonly embeddingDimensions: number;

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get<string>('GEMINI_API_KEY', '');
    this.textModel = this.config.get<string>('GEMINI_TEXT_MODEL', 'gemini-3.6-flash');
    this.embeddingModel = this.config.get<string>('GEMINI_EMBEDDING_MODEL', 'gemini-embedding-001');
    this.ttsModel = this.config.get<string>('GEMINI_TTS_MODEL', 'gemini-3.1-flash-tts-preview');
    this.embeddingDimensions = Number(this.config.get<string>('GEMINI_EMBEDDING_DIMENSIONS', '768'));

    if (!this.apiKey) {
      this.logger.warn('GEMINI_API_KEY not configured - calls to Gemini will fail.');
    }
  }

  private headers() {
    return {
      'Content-Type': 'application/json',
      'x-goog-api-key': this.apiKey,
    };
  }

  /**
   * Generates N testimonies from a template-rolled case skeleton.
   * One of the testimonies must contain a subtle contradiction (time, color, who was present).
   * Returns strict JSON - the "answer key" (hasPlantedInconsistency) comes along for internal validation.
   */
  async generateCaseNarrative(params: {
    crimeType: string;
    sector: string;
    witnesses: { name: string; role: string }[];
  }): Promise<{ title: string; testimonies: GeneratedTestimony[] }> {
    const prompt = `You are a fictional case generator for an investigator training system.
Crime: ${params.crimeType}
Sector: ${params.sector}
Witnesses: ${params.witnesses.map((w) => `${w.name} (${w.role})`).join(', ')}

Generate a short case title and a first-person testimony for each witness (2 to 4 sentences each).
Exactly ONE witness must subtly contradict the others on a factual detail (time, color of something, who was present, etc). The others must be consistent with each other.

Respond ONLY with valid JSON, no markdown, no text outside the JSON, in this format:
{
  "title": "string",
  "testimonies": [
    { "sourceName": "string", "sourceRole": "string", "testimony": "string", "hasPlantedInconsistency": boolean }
  ]
}`;

    const body = {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.9, responseMimeType: 'application/json' },
    };

    const res = await fetch(`${API_BASE}/models/${this.textModel}:generateContent`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      throw new Error(`Gemini generateCaseNarrative failed: ${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    const parsed = JSON.parse(text);
    return { title: parsed.title, testimonies: parsed.testimonies };
  }

  /**
   * VERITAS: receives the question + the evidence brought back by semantic search (top-k) and answers.
   */
  async answerWithContext(question: string, contextChunks: string[]): Promise<string> {
    const prompt = `You are VERITAS, an investigative analysis system. Answer the investigator's question using ONLY the evidence below. If you point out an inconsistency, cite which excerpts contradict each other.

Evidence:
${contextChunks.map((c, i) => `[${i + 1}] ${c}`).join('\n')}

Question: ${question}`;

    const body = {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.3 },
    };

    const res = await fetch(`${API_BASE}/models/${this.textModel}:generateContent`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      throw new Error(`Gemini answerWithContext failed: ${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  }

  /**
   * Generates the embedding for a text. Uses MRL to truncate to GEMINI_EMBEDDING_DIMENSIONS (default 768).
   */
  async embedText(text: string): Promise<number[]> {
    const body = {
      model: `models/${this.embeddingModel}`,
      content: { parts: [{ text }] },
      outputDimensionality: this.embeddingDimensions,
    };

    const res = await fetch(`${API_BASE}/models/${this.embeddingModel}:embedContent`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      throw new Error(`Gemini embedText failed: ${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    return data.embedding?.values ?? [];
  }

  /**
   * ECHO step 1: generates audio (base64 PCM/WAV) from a text testimony.
   */
  async synthesizeSpeech(text: string, voice = 'Kore'): Promise<Buffer> {
    const body = {
      contents: [{ role: 'user', parts: [{ text: `Say in a formal testimony tone: ${text}` }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
      },
    };

    const res = await fetch(`${API_BASE}/models/${this.ttsModel}:generateContent`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      throw new Error(`Gemini synthesizeSpeech failed: ${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    const audioB64 = data.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!audioB64) throw new Error('Gemini synthesizeSpeech did not return audio.');
    const pcm = Buffer.from(audioB64, 'base64');
    return pcmToWav(pcm);
  }

  /**
   * ECHO step 2: transcribes the generated audio (replaces Whisper - Gemini does native audio understanding).
   */
  async transcribeAudio(audioBuffer: Buffer, mimeType = 'audio/wav'): Promise<string> {
    const body = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: 'Transcribe the audio below literally, with no additional commentary.' },
            { inlineData: { mimeType, data: audioBuffer.toString('base64') } },
          ],
        },
      ],
    };

    const res = await fetch(`${API_BASE}/models/${this.textModel}:generateContent`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      throw new Error(`Gemini transcribeAudio failed: ${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  }

  /**
   * RETINA: generates a text description/report for "image evidence" (MVP does not generate a real image).
   */
  async generateImageDescription(context: string): Promise<string> {
    const prompt = `Write a short forensic report (3-4 sentences) describing a scene photo related to: ${context}. Focus on visible objective details (objects, positions, lighting).`;

    const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }] };

    const res = await fetch(`${API_BASE}/models/${this.textModel}:generateContent`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      throw new Error(`Gemini generateImageDescription failed: ${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  }
}
