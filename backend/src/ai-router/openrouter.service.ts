import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ProviderUnavailableError } from './ai-unavailable.error';

const API_BASE = 'https://openrouter.ai/api/v1';

async function assertOk(res: Response, context: string): Promise<void> {
  if (res.ok) return;
  if (res.status === 429 || res.status === 503) {
    throw new ProviderUnavailableError('openrouter', context);
  }
  throw new Error(`openrouter ${context} failed: ${res.status} ${await res.text()}`);
}

/**
 * OpenRouter adapter - second fallback for text generation, behind Groq.
 * Deliberately not a peer to Groq in the routing order: OpenRouter's free
 * tier caps at 50 requests/day until the account has ever spent $10 in
 * credits (1000/day after that), versus Groq's 14,400/day. Put it first in
 * a round-robin and it becomes the first thing to break in a demo.
 *
 * NOTE: the `:free` model roster on OpenRouter rotates without notice -
 * confirm the configured OPENROUTER_TEXT_MODEL is still listed at
 * openrouter.ai/models before relying on it, this isn't a "set once" id.
 */
@Injectable()
export class OpenRouterService {
  private readonly logger = new Logger(OpenRouterService.name);

  private readonly apiKey: string;
  private readonly textModel: string;

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get<string>('OPENROUTER_API_KEY', '');
    this.textModel = this.config.get<string>('OPENROUTER_TEXT_MODEL', 'meta-llama/llama-3.3-70b-instruct:free');

    if (!this.apiKey) {
      this.logger.warn('OPENROUTER_API_KEY not configured - calls to OpenRouter will fail immediately.');
    }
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
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
        'HTTP-Referer': 'https://eitikobata.com',
        'X-Title': 'CASEFILE: UMBRA',
      },
      body: JSON.stringify(body),
    });
    await assertOk(res, 'generateText');

    const data = await res.json();
    return data.choices?.[0]?.message?.content ?? '';
  }
}
