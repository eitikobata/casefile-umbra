import { AiRouterService } from './ai-router.service';
import { AiUnavailableError, ProviderUnavailableError } from './ai-unavailable.error';
import type { GeminiService } from '../gemini/gemini.service';
import type { GroqService } from './groq.service';
import type { OpenRouterService } from './openrouter.service';
import type { ProviderStateService } from './provider-state.service';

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

describe('AiRouterService', () => {
  let gemini: jest.Mocked<Pick<GeminiService, 'generateCaseNarrative' | 'answerWithContext' | 'generateImageDescription' | 'transcribeAudio' | 'embedText'>>;
  let groq: jest.Mocked<Pick<GroqService, 'generateText' | 'transcribeAudio'>>;
  let openrouter: jest.Mocked<Pick<OpenRouterService, 'generateText'>>;
  let providerState: jest.Mocked<ProviderStateService>;
  let router: AiRouterService;

  beforeEach(() => {
    gemini = {
      generateCaseNarrative: jest.fn(),
      answerWithContext: jest.fn(),
      generateImageDescription: jest.fn(),
      transcribeAudio: jest.fn(),
      embedText: jest.fn(),
    };
    groq = { generateText: jest.fn(), transcribeAudio: jest.fn() };
    openrouter = { generateText: jest.fn() };
    providerState = {
      isAvailable: jest.fn().mockReturnValue(true),
      markUnavailable: jest.fn(),
    } as unknown as jest.Mocked<ProviderStateService>;

    router = new AiRouterService(
      gemini as unknown as GeminiService,
      groq as unknown as GroqService,
      openrouter as unknown as OpenRouterService,
      providerState as unknown as ProviderStateService,
    );
  });

  const narrativeParams = {
    crimeType: 'warehouse fire',
    sector: 'Dock 7',
    witnesses: [
      { name: 'Aiko', role: 'guard' },
      { name: 'Ben', role: 'dockhand' },
    ],
  };

  describe('generateCaseNarrative', () => {
    const geminiResult = {
      title: 'The Dock 7 Incident',
      testimonies: [
        { sourceName: 'Aiko', sourceRole: 'guard', testimony: 'x', hasPlantedInconsistency: false },
      ],
    };

    it('calls Groq first with the exact prompt, json mode, and temperature 0.9', async () => {
      groq.generateText.mockResolvedValue(JSON.stringify(geminiResult));

      const result = await router.generateCaseNarrative(narrativeParams);

      expect(groq.generateText).toHaveBeenCalledWith(buildCaseNarrativePrompt(narrativeParams), {
        json: true,
        temperature: 0.9,
      });
      expect(result).toEqual(geminiResult);
      expect(openrouter.generateText).not.toHaveBeenCalled();
      expect(gemini.generateCaseNarrative).not.toHaveBeenCalled();
    });

    it('falls back to OpenRouter when Groq is rate-limited, and marks Groq unavailable for 60s', async () => {
      groq.generateText.mockRejectedValue(new ProviderUnavailableError('groq', 'generateCaseNarrative'));
      openrouter.generateText.mockResolvedValue(JSON.stringify(geminiResult));

      const result = await router.generateCaseNarrative(narrativeParams);

      expect(openrouter.generateText).toHaveBeenCalledWith(buildCaseNarrativePrompt(narrativeParams), {
        json: true,
        temperature: 0.9,
      });
      expect(providerState.markUnavailable).toHaveBeenCalledWith('groq', 60_000, 'generateCaseNarrative');
      expect(result).toEqual(geminiResult);
    });

    it('falls back to Gemini when both Groq and OpenRouter are rate-limited, calling GeminiService with the original params object (not the built prompt)', async () => {
      groq.generateText.mockRejectedValue(new ProviderUnavailableError('groq', 'generateCaseNarrative'));
      openrouter.generateText.mockRejectedValue(new ProviderUnavailableError('openrouter', 'generateCaseNarrative'));
      gemini.generateCaseNarrative.mockResolvedValue(geminiResult);

      const result = await router.generateCaseNarrative(narrativeParams);

      expect(gemini.generateCaseNarrative).toHaveBeenCalledWith(narrativeParams);
      expect(result).toEqual(geminiResult);
    });

    it('throws AiUnavailableError listing all three providers when every provider is rate-limited', async () => {
      groq.generateText.mockRejectedValue(new ProviderUnavailableError('groq', 'generateCaseNarrative'));
      openrouter.generateText.mockRejectedValue(new ProviderUnavailableError('openrouter', 'generateCaseNarrative'));
      gemini.generateCaseNarrative.mockRejectedValue(
        Object.assign(new Error('gemini overloaded'), { code: 'AI_UNAVAILABLE' }),
      );

      await expect(router.generateCaseNarrative(narrativeParams)).rejects.toThrow(AiUnavailableError);
      try {
        await router.generateCaseNarrative(narrativeParams);
        fail('expected rejection');
      } catch (err) {
        expect((err as AiUnavailableError).triedProviders).toEqual(['groq', 'openrouter', 'gemini']);
      }
    });

    it('treats an error with code AI_UNAVAILABLE (not a ProviderUnavailableError instance) as a quota error too', async () => {
      groq.generateText.mockRejectedValue(Object.assign(new Error('busy'), { code: 'AI_UNAVAILABLE' }));
      openrouter.generateText.mockResolvedValue(JSON.stringify(geminiResult));

      await router.generateCaseNarrative(narrativeParams);

      expect(providerState.markUnavailable).toHaveBeenCalledWith('groq', 60_000, 'generateCaseNarrative');
      expect(openrouter.generateText).toHaveBeenCalled();
    });

    it('does not fall back and rethrows immediately on a non-quota error', async () => {
      groq.generateText.mockRejectedValue(new Error('totally unrelated bug'));

      await expect(router.generateCaseNarrative(narrativeParams)).rejects.toThrow('totally unrelated bug');
      expect(openrouter.generateText).not.toHaveBeenCalled();
      expect(gemini.generateCaseNarrative).not.toHaveBeenCalled();
      expect(providerState.markUnavailable).not.toHaveBeenCalled();
    });

    it('rethrows a null/undefined rejection as-is instead of crashing while checking for a .code property', async () => {
      groq.generateText.mockRejectedValue(null);

      await expect(router.generateCaseNarrative(narrativeParams)).rejects.toBeNull();
      expect(openrouter.generateText).not.toHaveBeenCalled();
    });

    it('skips a provider that is currently cooling down without calling it, and records it as such', async () => {
      providerState.isAvailable.mockImplementation((provider: string) => provider !== 'groq');
      openrouter.generateText.mockResolvedValue(JSON.stringify(geminiResult));

      await router.generateCaseNarrative(narrativeParams);

      expect(groq.generateText).not.toHaveBeenCalled();
      expect(openrouter.generateText).toHaveBeenCalled();
    });

    it('reports every provider as cooling down (none called at all) when all are unavailable', async () => {
      providerState.isAvailable.mockReturnValue(false);

      try {
        await router.generateCaseNarrative(narrativeParams);
        fail('expected rejection');
      } catch (err) {
        expect((err as AiUnavailableError).triedProviders).toEqual([
          'groq (cooling down)',
          'openrouter (cooling down)',
          'gemini (cooling down)',
        ]);
      }
      expect(groq.generateText).not.toHaveBeenCalled();
      expect(openrouter.generateText).not.toHaveBeenCalled();
      expect(gemini.generateCaseNarrative).not.toHaveBeenCalled();
    });
  });

  describe('answerWithContext', () => {
    const question = 'Who was lying?';
    const chunks = ['(Aiko) I saw nothing.', '(Ben) The lights were on.'];

    it('calls Groq first with the exact numbered-evidence prompt and temperature 0.3', async () => {
      groq.generateText.mockResolvedValue('Aiko is lying.');

      const result = await router.answerWithContext(question, chunks);

      expect(groq.generateText).toHaveBeenCalledWith(buildVeritasPrompt(question, chunks), { temperature: 0.3 });
      expect(result).toBe('Aiko is lying.');
    });

    it('falls back through OpenRouter to Gemini in order, calling Gemini with the original question and chunks', async () => {
      groq.generateText.mockRejectedValue(new ProviderUnavailableError('groq', 'answerWithContext'));
      openrouter.generateText.mockRejectedValue(new ProviderUnavailableError('openrouter', 'answerWithContext'));
      gemini.answerWithContext.mockResolvedValue('Ben is lying.');

      const result = await router.answerWithContext(question, chunks);

      expect(openrouter.generateText).toHaveBeenCalledWith(buildVeritasPrompt(question, chunks), {
        temperature: 0.3,
      });
      expect(gemini.answerWithContext).toHaveBeenCalledWith(question, chunks);
      expect(result).toBe('Ben is lying.');
    });

    it('marks Groq unavailable with the "answerWithContext" context specifically when it fails', async () => {
      groq.generateText.mockRejectedValue(new ProviderUnavailableError('groq', 'answerWithContext'));
      openrouter.generateText.mockResolvedValue('answer');

      await router.answerWithContext(question, chunks);

      expect(providerState.markUnavailable).toHaveBeenCalledWith('groq', 60_000, 'answerWithContext');
    });

    it('throws AiUnavailableError naming all three providers, in order, when every one fails', async () => {
      groq.generateText.mockRejectedValue(new ProviderUnavailableError('groq', 'answerWithContext'));
      openrouter.generateText.mockRejectedValue(new ProviderUnavailableError('openrouter', 'answerWithContext'));
      gemini.answerWithContext.mockRejectedValue(new ProviderUnavailableError('gemini', 'answerWithContext'));

      try {
        await router.answerWithContext(question, chunks);
        fail('expected rejection');
      } catch (err) {
        expect(err).toBeInstanceOf(AiUnavailableError);
        expect((err as AiUnavailableError).message).toContain('answerWithContext');
        expect((err as AiUnavailableError).triedProviders).toEqual(['groq', 'openrouter', 'gemini']);
      }
    });
  });

  describe('generateImageDescription', () => {
    it('calls Groq first with the exact report prompt and no special opts (plain default temperature)', async () => {
      groq.generateText.mockResolvedValue('A dim warehouse, boxes overturned.');

      const result = await router.generateImageDescription('warehouse fire in Dock 7');

      expect(groq.generateText).toHaveBeenCalledWith(buildImageDescriptionPrompt('warehouse fire in Dock 7'));
      expect(result).toBe('A dim warehouse, boxes overturned.');
    });

    it('falls back to Gemini with the original context string, not the built prompt', async () => {
      groq.generateText.mockRejectedValue(new ProviderUnavailableError('groq', 'generateImageDescription'));
      openrouter.generateText.mockRejectedValue(new ProviderUnavailableError('openrouter', 'generateImageDescription'));
      gemini.generateImageDescription.mockResolvedValue('desc');

      await router.generateImageDescription('warehouse fire in Dock 7');

      expect(openrouter.generateText).toHaveBeenCalledWith(buildImageDescriptionPrompt('warehouse fire in Dock 7'));
      expect(gemini.generateImageDescription).toHaveBeenCalledWith('warehouse fire in Dock 7');
    });

    it('marks Groq unavailable with the "generateImageDescription" context specifically when it fails', async () => {
      groq.generateText.mockRejectedValue(new ProviderUnavailableError('groq', 'generateImageDescription'));
      openrouter.generateText.mockResolvedValue('desc');

      await router.generateImageDescription('ctx');

      expect(providerState.markUnavailable).toHaveBeenCalledWith('groq', 60_000, 'generateImageDescription');
    });

    it('throws AiUnavailableError naming all three providers, in order, when every one fails', async () => {
      groq.generateText.mockRejectedValue(new ProviderUnavailableError('groq', 'generateImageDescription'));
      openrouter.generateText.mockRejectedValue(new ProviderUnavailableError('openrouter', 'generateImageDescription'));
      gemini.generateImageDescription.mockRejectedValue(
        new ProviderUnavailableError('gemini', 'generateImageDescription'),
      );

      try {
        await router.generateImageDescription('ctx');
        fail('expected rejection');
      } catch (err) {
        expect((err as AiUnavailableError).message).toContain('generateImageDescription');
        expect((err as AiUnavailableError).triedProviders).toEqual(['groq', 'openrouter', 'gemini']);
      }
    });
  });

  describe('transcribeAudio', () => {
    const audio = Buffer.from('fake audio bytes');

    it('calls Groq Whisper first with the buffer and mime type', async () => {
      groq.transcribeAudio.mockResolvedValue('hello there');

      const result = await router.transcribeAudio(audio, 'audio/wav');

      expect(groq.transcribeAudio).toHaveBeenCalledWith(audio, 'audio/wav');
      expect(result).toBe('hello there');
    });

    it('defaults the mime type to audio/wav when not given', async () => {
      groq.transcribeAudio.mockResolvedValue('x');

      await router.transcribeAudio(audio);

      expect(groq.transcribeAudio).toHaveBeenCalledWith(audio, 'audio/wav');
    });

    it('falls back to Gemini when Groq is rate-limited - only two providers in this chain, no OpenRouter', async () => {
      groq.transcribeAudio.mockRejectedValue(new ProviderUnavailableError('groq', 'transcribeAudio'));
      gemini.transcribeAudio.mockResolvedValue('transcribed by gemini');

      const result = await router.transcribeAudio(audio, 'audio/wav');

      expect(gemini.transcribeAudio).toHaveBeenCalledWith(audio, 'audio/wav');
      expect(result).toBe('transcribed by gemini');
    });

    it('marks Groq unavailable with the "transcribeAudio" context specifically when it fails', async () => {
      groq.transcribeAudio.mockRejectedValue(new ProviderUnavailableError('groq', 'transcribeAudio'));
      gemini.transcribeAudio.mockResolvedValue('x');

      await router.transcribeAudio(audio);

      expect(providerState.markUnavailable).toHaveBeenCalledWith('groq', 60_000, 'transcribeAudio');
    });

    it('throws AiUnavailableError listing exactly [groq, gemini] when both fail - OpenRouter is never part of this chain', async () => {
      groq.transcribeAudio.mockRejectedValue(new ProviderUnavailableError('groq', 'transcribeAudio'));
      gemini.transcribeAudio.mockRejectedValue(
        Object.assign(new Error('gemini busy'), { code: 'AI_UNAVAILABLE' }),
      );

      try {
        await router.transcribeAudio(audio);
        fail('expected rejection');
      } catch (err) {
        expect((err as AiUnavailableError).triedProviders).toEqual(['groq', 'gemini']);
      }
      expect(openrouter.generateText).not.toHaveBeenCalled();
    });
  });

  describe('embedText', () => {
    it('always calls Gemini directly with just the text, regardless of caseId', async () => {
      gemini.embedText.mockResolvedValue([0.1, 0.2, 0.3]);

      const result = await router.embedText('some evidence text', 'case-123');

      expect(gemini.embedText).toHaveBeenCalledWith('some evidence text');
      expect(result).toEqual([0.1, 0.2, 0.3]);
    });

    it('works the same with no caseId at all', async () => {
      gemini.embedText.mockResolvedValue([0.4, 0.5]);

      const result = await router.embedText('other text');

      expect(gemini.embedText).toHaveBeenCalledWith('other text');
      expect(result).toEqual([0.4, 0.5]);
    });

    it('never touches Groq or OpenRouter or the provider cooldown state', async () => {
      gemini.embedText.mockResolvedValue([]);

      await router.embedText('text', 'case-1');

      expect(groq.generateText).not.toHaveBeenCalled();
      expect(openrouter.generateText).not.toHaveBeenCalled();
      expect(providerState.isAvailable).not.toHaveBeenCalled();
    });
  });
});
