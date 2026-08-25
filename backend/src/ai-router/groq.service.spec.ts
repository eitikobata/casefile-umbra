import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GroqService } from './groq.service';
import { ProviderUnavailableError } from './ai-unavailable.error';

function configWithDefaults(overrides: Record<string, string> = {}): ConfigService {
  return {
    get: (key: string, defaultValue?: string) => overrides[key] ?? defaultValue,
  } as unknown as ConfigService;
}

function mockFetchOnce(response: Partial<Response> & { json?: () => Promise<unknown>; text?: () => Promise<string> }) {
  const fullResponse = { ok: true, status: 200, ...response } as Response;
  (global.fetch as jest.Mock).mockResolvedValueOnce(fullResponse);
  return fullResponse;
}

describe('GroqService', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('generateText', () => {
    it('posts to the chat/completions endpoint with the configured model and the prompt as the user message', async () => {
      const service = new GroqService(configWithDefaults({ GROQ_API_KEY: 'test-key', GROQ_TEXT_MODEL: 'my-model' }));
      mockFetchOnce({ json: async () => ({ choices: [{ message: { content: 'hello' } }] }) });

      await service.generateText('a prompt');

      expect(global.fetch).toHaveBeenCalledWith('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-key' },
        body: JSON.stringify({
          model: 'my-model',
          messages: [{ role: 'user', content: 'a prompt' }],
          temperature: 0.7,
        }),
      });
    });

    it('defaults to temperature 0.7 when none is given', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [{ message: { content: 'x' } }] }) });

      await service.generateText('p');

      const call = (global.fetch as jest.Mock).mock.calls[0];
      const body = JSON.parse(call[1].body);
      expect(body.temperature).toBe(0.7);
    });

    it('uses the given temperature instead of the default when provided', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [{ message: { content: 'x' } }] }) });

      await service.generateText('p', { temperature: 0.3 });

      const call = (global.fetch as jest.Mock).mock.calls[0];
      const body = JSON.parse(call[1].body);
      expect(body.temperature).toBe(0.3);
    });

    it('adds response_format json_object when opts.json is true', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [{ message: { content: '{}' } }] }) });

      await service.generateText('p', { json: true });

      const call = (global.fetch as jest.Mock).mock.calls[0];
      const body = JSON.parse(call[1].body);
      expect(body.response_format).toEqual({ type: 'json_object' });
    });

    it('omits response_format entirely when opts.json is false or absent', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [{ message: { content: 'x' } }] }) });

      await service.generateText('p');

      const call = (global.fetch as jest.Mock).mock.calls[0];
      const body = JSON.parse(call[1].body);
      expect(body).not.toHaveProperty('response_format');
    });

    it('returns the message content from the first choice', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [{ message: { content: 'the answer' } }] }) });

      const result = await service.generateText('p');

      expect(result).toBe('the answer');
    });

    it('returns an empty string when the response has no choices', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [] }) });

      const result = await service.generateText('p');

      expect(result).toBe('');
    });

    it('returns an empty string when the response has no choices key at all', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({}) });

      const result = await service.generateText('p');

      expect(result).toBe('');
    });

    it('returns an empty string when the first choice has no message', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [{}] }) });

      const result = await service.generateText('p');

      expect(result).toBe('');
    });

    it('uses an empty string as the api key when GROQ_API_KEY is not configured', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [{ message: { content: 'x' } }] }) });

      await service.generateText('p');

      const call = (global.fetch as jest.Mock).mock.calls[0];
      expect(call[1].headers.Authorization).toBe('Bearer ');
    });

    it('defaults to openai/gpt-oss-120b when GROQ_TEXT_MODEL is not configured', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ choices: [{ message: { content: 'x' } }] }) });

      await service.generateText('p');

      const call = (global.fetch as jest.Mock).mock.calls[0];
      const body = JSON.parse(call[1].body);
      expect(body.model).toBe('openai/gpt-oss-120b');
    });

    it('throws ProviderUnavailableError with provider "groq" on a 429', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ ok: false, status: 429, text: async () => 'rate limited' });

      await expect(service.generateText('p')).rejects.toThrow(ProviderUnavailableError);
      mockFetchOnce({ ok: false, status: 429, text: async () => 'rate limited' });
      await expect(service.generateText('p')).rejects.toMatchObject({ provider: 'groq' });
    });

    it('throws ProviderUnavailableError on a 503', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ ok: false, status: 503, text: async () => 'overloaded' });

      await expect(service.generateText('p')).rejects.toThrow(ProviderUnavailableError);
    });

    it('throws a plain Error (not ProviderUnavailableError) with the status and body on other failures', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ ok: false, status: 404, text: async () => 'model_not_found' });

      await expect(service.generateText('p')).rejects.toThrow(
        'groq generateText failed: 404 model_not_found',
      );
      mockFetchOnce({ ok: false, status: 404, text: async () => 'model_not_found' });
      await expect(service.generateText('p')).rejects.not.toBeInstanceOf(ProviderUnavailableError);
    });
  });

  describe('transcribeAudio', () => {
    it('posts multipart form data with only the Authorization header (no Content-Type - fetch sets the multipart boundary itself)', async () => {
      const service = new GroqService(configWithDefaults({ GROQ_API_KEY: 'test-key' }));
      mockFetchOnce({ json: async () => ({ text: 'transcribed words' }) });

      await service.transcribeAudio(Buffer.from('fake wav bytes'));

      const call = (global.fetch as jest.Mock).mock.calls[0];
      expect(call[0]).toBe('https://api.groq.com/openai/v1/audio/transcriptions');
      expect(call[1].method).toBe('POST');
      expect(call[1].headers).toEqual({ Authorization: 'Bearer test-key' });
      expect(call[1].body).toBeInstanceOf(FormData);
    });

    it('attaches the actual audio bytes to the form, not an empty file', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ text: 'x' }) });
      const audioBytes = Buffer.from('some real fake audio bytes');

      await service.transcribeAudio(audioBytes);

      const call = (global.fetch as jest.Mock).mock.calls[0];
      const form = call[1].body as FormData;
      const file = form.get('file') as File;
      expect(file.size).toBe(audioBytes.length);
    });

    it('names the uploaded file audio.wav', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ text: 'x' }) });

      await service.transcribeAudio(Buffer.from('bytes'));

      const call = (global.fetch as jest.Mock).mock.calls[0];
      const form = call[1].body as FormData;
      const file = form.get('file') as File;
      expect(file.name).toBe('audio.wav');
    });

    it('sends the configured transcribe model in the form', async () => {
      const service = new GroqService(configWithDefaults({ GROQ_TRANSCRIBE_MODEL: 'whisper-large-v3-turbo' }));
      mockFetchOnce({ json: async () => ({ text: 'x' }) });

      await service.transcribeAudio(Buffer.from('bytes'));

      const call = (global.fetch as jest.Mock).mock.calls[0];
      const form = call[1].body as FormData;
      expect(form.get('model')).toBe('whisper-large-v3-turbo');
    });

    it('defaults the transcribe model to whisper-large-v3 when not configured', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ text: 'x' }) });

      await service.transcribeAudio(Buffer.from('bytes'));

      const call = (global.fetch as jest.Mock).mock.calls[0];
      const form = call[1].body as FormData;
      expect(form.get('model')).toBe('whisper-large-v3');
    });

    it('defaults the mime type to audio/wav when none is given', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ text: 'x' }) });

      await service.transcribeAudio(Buffer.from('bytes'));

      const call = (global.fetch as jest.Mock).mock.calls[0];
      const form = call[1].body as FormData;
      const file = form.get('file') as File;
      expect(file.type).toBe('audio/wav');
    });

    it('uses the given mime type when provided', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ text: 'x' }) });

      await service.transcribeAudio(Buffer.from('bytes'), 'audio/mpeg');

      const call = (global.fetch as jest.Mock).mock.calls[0];
      const form = call[1].body as FormData;
      const file = form.get('file') as File;
      expect(file.type).toBe('audio/mpeg');
    });

    it('returns the transcript text', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({ text: 'transcribed words' }) });

      const result = await service.transcribeAudio(Buffer.from('bytes'));

      expect(result).toBe('transcribed words');
    });

    it('returns an empty string when the response has no text field', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ json: async () => ({}) });

      const result = await service.transcribeAudio(Buffer.from('bytes'));

      expect(result).toBe('');
    });

    it('throws ProviderUnavailableError on a 429', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ ok: false, status: 429, text: async () => 'rate limited' });

      await expect(service.transcribeAudio(Buffer.from('bytes'))).rejects.toThrow(ProviderUnavailableError);
    });

    it('includes the "transcribeAudio" context in the error message on a non-quota failure', async () => {
      const service = new GroqService(configWithDefaults());
      mockFetchOnce({ ok: false, status: 500, text: async () => 'server exploded' });

      await expect(service.transcribeAudio(Buffer.from('bytes'))).rejects.toThrow(
        'groq transcribeAudio failed: 500 server exploded',
      );
    });
  });

  describe('constructor', () => {
    it('logs a warning when no API key is configured', () => {
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      new GroqService(configWithDefaults({ GROQ_API_KEY: '' }));
      expect(warnSpy).toHaveBeenCalledWith('GROQ_API_KEY not configured - calls to Groq will fail immediately.');
    });

    it('does not warn when an API key is configured', () => {
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      new GroqService(configWithDefaults({ GROQ_API_KEY: 'present' }));
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });
});
