import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ProviderUnavailableError } from './ai-unavailable.error';

const API_BASE = 'https://api.groq.com/openai/v1';

async function assertOk(res: Response, context: string): Promise<void> {
  if (res.ok) return;
  if (res.status === 429 || res.status === 503) {
    throw new ProviderUnavailableError('groq', context);
  }
  throw new Error(`groq ${context} failed: ${res.status} ${await res.text()}`);
}

/**
 * Groq adapter - primary provider for plain text generation (testimony,
 * VERITAS answers, image reports) because its free tier's daily cap
 * (14,400 req/day at time of writing) dwarfs OpenRouter's, and transcription
 * via Whisper (confirmed live: whisper-large-v3 and whisper-large-v3-turbo
 * are both available). Groq does NOT offer an embeddings endpoint - confirmed
 * live against /v1/models, nothing with "embed" in the name - so embeddings
 * stay Gemini-only, same as TTS. See ai-router.service.ts.
 *
 * NOTE: unlike OpenRouter's free tier, Groq's models aren't tagged as
 * "rotating" anywhere in their docs, but the catalog changes in practice too -
 * llama-3.3-70b-versatile, the first default here, stopped existing on this
 * account between when this was written and when it was first run. If
 * GROQ_TEXT_MODEL starts 404ing, check `GET /v1/models` before assuming
 * something else broke.
 */
@Injectable()
export class GroqService {
  private readonly logger = new Logger(GroqService.name);

  private readonly apiKey: string;
  private readonly textModel: string;
  private readonly transcribeModel: string;

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get<string>('GROQ_API_KEY', '');
    this.textModel = this.config.get<string>('GROQ_TEXT_MODEL', 'openai/gpt-oss-120b');
    this.transcribeModel = this.config.get<string>('GROQ_TRANSCRIBE_MODEL', 'whisper-large-v3');

    if (!this.apiKey) {
      this.logger.warn('GROQ_API_KEY not configured - calls to Groq will fail immediately.');
    }
  }

  private headers() {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.apiKey}`,
    };
  }

  async generateText(prompt: string, opts: { json?: boolean; temperature?: number } = {}): Promise<string> {
    const body: Record<string, unknown> = {
      model: this.textModel,
      messages: [{ role: 'user', content: prompt }],
      temperature: opts.temperature ?? 0.7,
    };
    if (opts.json) body.response_format = { type: 'json_object' };

    const res = await fetch(`${API_BASE}/chat/completions`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
    });
    await assertOk(res, 'generateText');

    const data = await res.json();
    return data.choices?.[0]?.message?.content ?? '';
  }

  async transcribeAudio(audioBuffer: Buffer, mimeType = 'audio/wav'): Promise<string> {
    const form = new FormData();
    form.append('model', this.transcribeModel);
    form.append('file', new Blob([new Uint8Array(audioBuffer)], { type: mimeType }), 'audio.wav');

    const res = await fetch(`${API_BASE}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}` },
      body: form,
    });
    await assertOk(res, 'transcribeAudio');

    const data = await res.json();
    return data.text ?? '';
  }
}
