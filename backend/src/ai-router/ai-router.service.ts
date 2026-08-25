import { Injectable, Logger } from '@nestjs/common';
import { GeminiService, GeneratedTestimony } from '../gemini/gemini.service';
import { GroqService } from './groq.service';
import { OpenRouterService } from './openrouter.service';
import { ProviderStateService } from './provider-state.service';
import { AiUnavailableError, ProviderUnavailableError } from './ai-unavailable.error';

// RPM limits recover within the window; RPD (daily) ones just keep failing
// until the provider's own clock resets. One minute is enough to stop a
// burst of requests from hammering an exhausted provider on every call
// without meaningfully delaying recovery from a transient RPM trip.
const COOLDOWN_MS = 60_000;

/**
 * Drop-in replacement for GeminiService's public surface, used by the four
 * places that used to inject GeminiService directly (generation, indexing,
 * echo, veritas). Every method keeps the same signature GeminiService had
 * so swapping the injected service was a one-line change in each consumer.
 *
 * Routing follows the free-tier budget, not raw preference:
 * - Text generation (testimony, VERITAS answers, image reports): Groq first
 *   (its daily cap dwarfs OpenRouter's), OpenRouter second, Gemini last -
 *   Gemini's own budget is reserved for TTS and embeddings, the two tasks
 *   with no free alternative among these three providers.
 * - Transcription: Groq's Whisper first, Gemini's audio-understanding
 *   endpoint as the fallback - frees up more of Gemini's daily quota.
 * - TTS (synthesizeSpeech) and embeddings (embedText): Gemini only, no
 *   fallback chain for either - confirmed live that neither Groq nor
 *   OpenRouter's free tier reliably covers these. Left calling GeminiService
 *   directly for both, so GeminiUnavailableError propagates exactly as it
 *   did before this change.
 */
@Injectable()
export class AiRouterService {
  private readonly logger = new Logger(AiRouterService.name);

  constructor(
    private readonly gemini: GeminiService,
    private readonly groq: GroqService,
    private readonly openrouter: OpenRouterService,
    private readonly providerState: ProviderStateService,
  ) {}

  async generateCaseNarrative(params: {
    crimeType: string;
    sector: string;
    witnesses: { name: string; role: string }[];
  }): Promise<{ title: string; testimonies: GeneratedTestimony[] }> {
    const prompt = buildCaseNarrativePrompt(params);

    const raw = await this.withFallback('generateCaseNarrative', [
      { provider: 'groq', run: () => this.groq.generateText(prompt, { json: true, temperature: 0.9 }) },
      { provider: 'openrouter', run: () => this.openrouter.generateText(prompt, { json: true, temperature: 0.9 }) },
      {
        provider: 'gemini',
        // GeminiService.generateCaseNarrative already parses its own response;
        // re-stringify so every branch of this fallback returns the same
        // shape (a raw JSON string) for the single JSON.parse below.
        run: () => this.gemini.generateCaseNarrative(params).then((r) => JSON.stringify(r)),
      },
    ]);

    const parsed = JSON.parse(raw);
    return { title: parsed.title, testimonies: parsed.testimonies };
  }

  async answerWithContext(question: string, contextChunks: string[]): Promise<string> {
    const prompt = buildVeritasPrompt(question, contextChunks);

    return this.withFallback('answerWithContext', [
      { provider: 'groq', run: () => this.groq.generateText(prompt, { temperature: 0.3 }) },
      { provider: 'openrouter', run: () => this.openrouter.generateText(prompt, { temperature: 0.3 }) },
      { provider: 'gemini', run: () => this.gemini.answerWithContext(question, contextChunks) },
    ]);
  }

  async generateImageDescription(context: string): Promise<string> {
    const prompt = buildImageDescriptionPrompt(context);

    return this.withFallback('generateImageDescription', [
      { provider: 'groq', run: () => this.groq.generateText(prompt) },
      { provider: 'openrouter', run: () => this.openrouter.generateText(prompt) },
      { provider: 'gemini', run: () => this.gemini.generateImageDescription(context) },
    ]);
  }

  async transcribeAudio(audioBuffer: Buffer, mimeType = 'audio/wav'): Promise<string> {
    return this.withFallback('transcribeAudio', [
      { provider: 'groq', run: () => this.groq.transcribeAudio(audioBuffer, mimeType) },
      { provider: 'gemini', run: () => this.gemini.transcribeAudio(audioBuffer, mimeType) },
    ]);
  }

  /**
   * Gemini-only, no fallback chain. Groq doesn't offer an embeddings
   * endpoint (confirmed live against /v1/models) and OpenRouter's free
   * tier doesn't reliably cover embeddings either, so this is in the same
   * boat as synthesizeSpeech: one provider, no alternative, no per-case
   * lock needed because there's nothing to accidentally mix.
   *
   * caseId is accepted (and ignored) to keep the call sites in
   * indexing.processor and veritas.service unchanged if a second free
   * embedding provider ever shows up later - not needed today.
   */
  async embedText(text: string, _caseId?: string): Promise<number[]> {
    return this.gemini.embedText(text);
  }

  private async withFallback<T>(
    context: string,
    attempts: { provider: string; run: () => Promise<T> }[],
  ): Promise<T> {
    const tried: string[] = [];

    for (const attempt of attempts) {
      if (!this.providerState.isAvailable(attempt.provider)) {
        tried.push(`${attempt.provider} (cooling down)`);
        continue;
      }

      try {
        return await attempt.run();
      } catch (err) {
        const isQuotaError =
          err instanceof ProviderUnavailableError || (err as { code?: string })?.code === 'AI_UNAVAILABLE';

        if (isQuotaError) {
          this.providerState.markUnavailable(attempt.provider, COOLDOWN_MS, context);
          tried.push(attempt.provider);
          continue;
        }

        // Not a quota problem - a real bug in this app or a genuine 4xx/5xx
        // from the provider. Fail loudly instead of masking it with a
        // fallback that would just fail the same way for a different reason.
        throw err;
      }
    }

    throw new AiUnavailableError(context, tried);
  }
}

function buildCaseNarrativePrompt(params: {
  crimeType: string;
  sector: string;
  witnesses: { name: string; role: string }[];
}): string {
  return `You are a fictional case generator for an investigator training system.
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
}

function buildVeritasPrompt(question: string, contextChunks: string[]): string {
  return `You are VERITAS, an investigative analysis system. Answer the investigator's question using ONLY the evidence below. If you point out an inconsistency, cite which excerpts contradict each other.

Evidence:
${contextChunks.map((c, i) => `[${i + 1}] ${c}`).join('\n')}

Question: ${question}`;
}

function buildImageDescriptionPrompt(context: string): string {
  return `Write a short forensic report (3-4 sentences) describing a scene photo related to: ${context}. Focus on visible objective details (objects, positions, lighting).`;
}
