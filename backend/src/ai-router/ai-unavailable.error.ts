/**
 * Thrown by an individual provider adapter (Groq, OpenRouter) on 429/503.
 * Internal to ai-router - caught by AiRouterService.withFallback() and
 * translated into a cooldown, never meant to reach a processor directly.
 */
export class ProviderUnavailableError extends Error {
  constructor(
    public readonly provider: string,
    context: string,
  ) {
    super(`${provider} unavailable (${context})`);
  }
}

/**
 * Thrown when every provider in a fallback chain is exhausted - the
 * caller-facing equivalent of GeminiService's GeminiUnavailableError, same
 * `code` on purpose. Processors that already check `err.code === 'AI_UNAVAILABLE'`
 * (to show "the AI is busy" instead of a generic error) work unchanged
 * regardless of whether Gemini alone failed or the whole chain did.
 */
export class AiUnavailableError extends Error {
  readonly code = 'AI_UNAVAILABLE';

  constructor(
    context: string,
    public readonly triedProviders: string[],
  ) {
    super(`AI_UNAVAILABLE: every provider exhausted for ${context} (tried: ${triedProviders.join(', ') || 'none available'}).`);
  }
}
