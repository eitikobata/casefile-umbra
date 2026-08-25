import { AiUnavailableError, ProviderUnavailableError } from './ai-unavailable.error';

describe('ProviderUnavailableError', () => {
  it('carries the provider name and includes it and the context in the message', () => {
    const err = new ProviderUnavailableError('groq', 'generateText');
    expect(err.provider).toBe('groq');
    expect(err.message).toBe('groq unavailable (generateText)');
  });

  it('is a real Error instance', () => {
    const err = new ProviderUnavailableError('openrouter', 'embedText');
    expect(err).toBeInstanceOf(Error);
  });
});

describe('AiUnavailableError', () => {
  it('has the AI_UNAVAILABLE code', () => {
    const err = new AiUnavailableError('answerWithContext', ['groq', 'openrouter']);
    expect(err.code).toBe('AI_UNAVAILABLE');
  });

  it('lists every tried provider in the message', () => {
    const err = new AiUnavailableError('answerWithContext', ['groq', 'openrouter', 'gemini']);
    expect(err.message).toBe(
      'AI_UNAVAILABLE: every provider exhausted for answerWithContext (tried: groq, openrouter, gemini).',
    );
  });

  it('exposes the tried providers array as-is', () => {
    const tried = ['groq'];
    const err = new AiUnavailableError('transcribeAudio', tried);
    expect(err.triedProviders).toBe(tried);
  });

  it('falls back to "none available" when nothing was even attempted', () => {
    const err = new AiUnavailableError('embedText', []);
    expect(err.message).toBe('AI_UNAVAILABLE: every provider exhausted for embedText (tried: none available).');
  });
});
