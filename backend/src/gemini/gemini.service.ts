import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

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
    this.textModel = this.config.get<string>('GEMINI_TEXT_MODEL', 'gemini-3-flash');
    this.embeddingModel = this.config.get<string>('GEMINI_EMBEDDING_MODEL', 'gemini-embedding-001');
    this.ttsModel = this.config.get<string>('GEMINI_TTS_MODEL', 'gemini-2.5-flash-tts');
    this.embeddingDimensions = Number(this.config.get<string>('GEMINI_EMBEDDING_DIMENSIONS', '768'));

    if (!this.apiKey) {
      this.logger.warn('GEMINI_API_KEY nao configurada - chamadas ao Gemini vao falhar.');
    }
  }

  private headers() {
    return {
      'Content-Type': 'application/json',
      'x-goog-api-key': this.apiKey,
    };
  }

  /**
   * Gera N depoimentos a partir de um esqueleto de caso sorteado por template.
   * Um dos depoimentos deve conter uma contradicao sutil (horario, cor, quem estava presente).
   * Retorna JSON estrito - o "gabarito" (hasPlantedInconsistency) vem junto pra validacao interna.
   */
  async generateCaseNarrative(params: {
    crimeType: string;
    sector: string;
    witnesses: { name: string; role: string }[];
  }): Promise<{ title: string; testimonies: GeneratedTestimony[] }> {
    const prompt = `Voce e um gerador de casos ficticios para um sistema de treino de investigadores.
Crime: ${params.crimeType}
Setor: ${params.sector}
Testemunhas: ${params.witnesses.map((w) => `${w.name} (${w.role})`).join(', ')}

Gere um titulo curto para o dossie e um depoimento em primeira pessoa para cada testemunha (2 a 4 frases cada).
Exatamente UMA das testemunhas deve contradizer sutilmente as outras em um detalhe factual (horario, cor de algo, quem estava presente, etc). As outras devem ser consistentes entre si.

Responda APENAS com JSON valido, sem markdown, sem texto fora do JSON, no formato:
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
      throw new Error(`Gemini generateCaseNarrative falhou: ${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    const parsed = JSON.parse(text);
    return { title: parsed.title, testimonies: parsed.testimonies };
  }

  /**
   * VERITAS: recebe a pergunta + as evidencias trazidas pela busca semantica (top-k) e responde.
   */
  async answerWithContext(question: string, contextChunks: string[]): Promise<string> {
    const prompt = `Voce e VERITAS, um sistema de analise investigativa. Responda a pergunta do investigador usando APENAS as evidencias abaixo. Se apontar uma inconsistencia, cite quais trechos se contradizem.

Evidencias:
${contextChunks.map((c, i) => `[${i + 1}] ${c}`).join('\n')}

Pergunta: ${question}`;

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
      throw new Error(`Gemini answerWithContext falhou: ${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  }

  /**
   * Gera embedding de um texto. Usa MRL para truncar pra GEMINI_EMBEDDING_DIMENSIONS (default 768).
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
      throw new Error(`Gemini embedText falhou: ${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    return data.embedding?.values ?? [];
  }

  /**
   * ECHO passo 1: gera audio (base64 PCM/WAV) a partir de um depoimento em texto.
   */
  async synthesizeSpeech(text: string, voice = 'Kore'): Promise<Buffer> {
    const body = {
      contents: [{ role: 'user', parts: [{ text: `Diga em tom de depoimento formal: ${text}` }] }],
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
      throw new Error(`Gemini synthesizeSpeech falhou: ${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    const audioB64 = data.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!audioB64) throw new Error('Gemini synthesizeSpeech nao retornou audio.');
    return Buffer.from(audioB64, 'base64');
  }

  /**
   * ECHO passo 2: transcreve o audio gerado (substitui o Whisper - Gemini faz audio understanding nativo).
   */
  async transcribeAudio(audioBuffer: Buffer, mimeType = 'audio/wav'): Promise<string> {
    const body = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: 'Transcreva o audio abaixo literalmente, sem comentarios adicionais.' },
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
      throw new Error(`Gemini transcribeAudio falhou: ${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  }

  /**
   * RETINA: gera uma descricao/laudo textual pra "evidencia de imagem" (MVP nao gera imagem real).
   */
  async generateImageDescription(context: string): Promise<string> {
    const prompt = `Escreva um laudo pericial curto (3-4 frases) descrevendo uma foto de cena relacionada a: ${context}. Foque em detalhes objetivos visiveis (objetos, posicoes, iluminacao).`;

    const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }] };

    const res = await fetch(`${API_BASE}/models/${this.textModel}:generateContent`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      throw new Error(`Gemini generateImageDescription falhou: ${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  }
}
