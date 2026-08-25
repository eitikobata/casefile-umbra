import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OpenRouterService } from './openrouter.service';
import { ProviderUnavailableError } from './ai-unavailable.error';

function configWithDefaults(overrides: Record<string, string> = {}): ConfigService {
  return {
    get: (key: string, defaultValue?: string) => overrides[key] ?? defaultValue,
  } as unknown as ConfigService;
}

function mockFetchOnce(response: Partial<Response> & { json?: () => Promise<unknown>; text?: () => Promise<string> }) {
  const fullResponse = { ok: true, status: 200, ...response } as Response;
  (global.fetch as jest.Mock).mockResolvedValueOnce(fullResponse);
}

describe('OpenRouterService', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('generateText', () => {
    it('posts to the chat/completions endpoint with the configured model, prompt, and identifying headers', async () => {
      const service = new OpenRouterService(
        configWithDefaults({ OPENROUTER_API_KEY: 'test-key', OPENROUTER_TEXT_MODEL: 'my-model:free' }),
      );
      mockFetchOnce({ json: async () => ({ choices: [{ message: { content: 'hello' } }] }) });

      await service.generateText('a prompt');

      expect(global.fetch).toHaveBeenCalledWith('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-key',
          'HTTP-Referer': 'https://eitikobata.com',
          'X-Title': 'CASEFILE: UMBRA',
        },
        body: JSON.stringify({
          model: 'my-model:free',
          messages: [{ role: 'user', content: 'a prompt' }],
          temperature: 0.7,
        }),
      });
    });

    it('defaults to temperature 0.7 when none is given', async () => {
      const service = new OpenRouterService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [{ message: { content: 'x' } }] }) });

      await service.generateText('p');

      const call = (global.fetch as jest.Mock).mock.calls[0];
      const body = JSON.parse(call[1].body);
      expect(body.temperature).toBe(0.7);
    });

    it('uses the given temperature instead of the default when provided', async () => {
      const service = new OpenRouterService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [{ message: { content: 'x' } }] }) });

      await service.generateText('p', { temperature: 0.9 });

      const call = (global.fetch as jest.Mock).mock.calls[0];
      const body = JSON.parse(call[1].body);
      expect(body.temperature).toBe(0.9);
    });

    it('adds response_format json_object when opts.json is true', async () => {
      const service = new OpenRouterService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [{ message: { content: '{}' } }] }) });

      await service.generateText('p', { json: true });

      const call = (global.fetch as jest.Mock).mock.calls[0];
      const body = JSON.parse(call[1].body);
      expect(body.response_format).toEqual({ type: 'json_object' });
    });

    it('omits response_format when opts.json is false or absent', async () => {
      const service = new OpenRouterService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [{ message: { content: 'x' } }] }) });

      await service.generateText('p');

      const call = (global.fetch as jest.Mock).mock.calls[0];
      const body = JSON.parse(call[1].body);
      expect(body).not.toHaveProperty('response_format');
    });

    it('uses an empty string as the api key when OPENROUTER_API_KEY is not configured', async () => {
      const service = new OpenRouterService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [{ message: { content: 'x' } }] }) });

      await service.generateText('p');

      const call = (global.fetch as jest.Mock).mock.calls[0];
      expect(call[1].headers.Authorization).toBe('Bearer ');
    });

    it('defaults to the meta-llama free model when OPENROUTER_TEXT_MODEL is not configured', async () => {
      const service = new OpenRouterService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [{ message: { content: 'x' } }] }) });

      await service.generateText('p');

      const call = (global.fetch as jest.Mock).mock.calls[0];
      const body = JSON.parse(call[1].body);
      expect(body.model).toBe('meta-llama/llama-3.3-70b-instruct:free');
    });

    it('returns an empty string when the response has no choices key at all', async () => {
      const service = new OpenRouterService(configWithDefaults());
      mockFetchOnce({ json: async () => ({}) });

      const result = await service.generateText('p');

      expect(result).toBe('');
    });

    it('returns an empty string when the first choice has no message', async () => {
      const service = new OpenRouterService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [{}] }) });

      const result = await service.generateText('p');

      expect(result).toBe('');
    });

    it('returns the message content from the first choice', async () => {
      const service = new OpenRouterService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [{ message: { content: 'the answer' } }] }) });

      const result = await service.generateText('p');

      expect(result).toBe('the answer');
    });

    it('returns an empty string when the response has no choices', async () => {
      const service = new OpenRouterService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [] }) });

      const result = await service.generateText('p');

      expect(result).toBe('');
    });

    it('throws ProviderUnavailableError with provider "openrouter" on a 429', async () => {
      const service = new OpenRouterService(configWithDefaults());
      mockFetchOnce({ ok: false, status: 429, text: async () => 'rate limited' });

      await expect(service.generateText('p')).rejects.toThrow(ProviderUnavailableError);
      mockFetchOnce({ ok: false, status: 429, text: async () => 'rate limited' });
      await expect(service.generateText('p')).rejects.toMatchObject({ provider: 'openrouter' });
    });

    it('throws ProviderUnavailableError on a 503', async () => {
      const service = new OpenRouterService(configWithDefaults());
      mockFetchOnce({ ok: false, status: 503, text: async () => 'overloaded' });

      await expect(service.generateText('p')).rejects.toThrow(ProviderUnavailableError);
    });

    it('throws a plain Error with the status and body on other failures', async () => {
      const service = new OpenRouterService(configWithDefaults());
      mockFetchOnce({ ok: false, status: 400, text: async () => 'bad request' });

      await expect(service.generateText('p')).rejects.toThrow('openrouter generateText failed: 400 bad request');
      mockFetchOnce({ ok: false, status: 400, text: async () => 'bad request' });
      await expect(service.generateText('p')).rejects.not.toBeInstanceOf(ProviderUnavailableError);
    });
  });

  describe('constructor', () => {
    it('logs a warning when no API key is configured', () => {
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      new OpenRouterService(configWithDefaults({ OPENROUTER_API_KEY: '' }));
      expect(warnSpy).toHaveBeenCalledWith(
        'OPENROUTER_API_KEY not configured - calls to OpenRouter will fail immediately.',
      );
    });

    it('does not warn when an API key is configured', () => {
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      new OpenRouterService(configWithDefaults({ OPENROUTER_API_KEY: 'present' }));
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });
});
