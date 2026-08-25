import { VeritasService } from './veritas.service';
import type { AiRouterService } from '../ai-router/ai-router.service';
import type { EvidenceService } from '../evidence/evidence.service';
import type { PrismaService } from '../prisma/prisma.service';

const DEFAULT_QUESTION =
  'Summarize the case based on the evidence and point out any inconsistency between testimonies.';

describe('VeritasService', () => {
  let aiRouter: jest.Mocked<Pick<AiRouterService, 'embedText' | 'answerWithContext'>>;
  let evidence: jest.Mocked<Pick<EvidenceService, 'semanticSearch'>>;
  let prisma: { veritasQuery: { create: jest.Mock } };
  let service: VeritasService;

  beforeEach(() => {
    aiRouter = { embedText: jest.fn(), answerWithContext: jest.fn() };
    evidence = { semanticSearch: jest.fn() };
    prisma = { veritasQuery: { create: jest.fn().mockResolvedValue(undefined) } };

    service = new VeritasService(
      aiRouter as unknown as AiRouterService,
      evidence as unknown as EvidenceService,
      prisma as unknown as PrismaService,
    );
  });

  const someMatches = [
    { id: 'ev-1', sourceName: 'Aiko', content: 'I saw nothing.', distance: 0.12 },
    { id: 'ev-2', sourceName: null, content: 'Lights were off.', distance: 0.34 },
  ];

  it('uses the default question, trimmed exactly, when none is given', async () => {
    aiRouter.embedText.mockResolvedValue([0.1]);
    evidence.semanticSearch.mockResolvedValue(someMatches);
    aiRouter.answerWithContext.mockResolvedValue('answer');

    await service.ask('case-1');

    expect(aiRouter.embedText).toHaveBeenCalledWith(DEFAULT_QUESTION, 'case-1');
  });

  it('uses the default question when the given question is only whitespace', async () => {
    aiRouter.embedText.mockResolvedValue([0.1]);
    evidence.semanticSearch.mockResolvedValue(someMatches);
    aiRouter.answerWithContext.mockResolvedValue('answer');

    await service.ask('case-1', '   ');

    expect(aiRouter.embedText).toHaveBeenCalledWith(DEFAULT_QUESTION, 'case-1');
  });

  it('trims a real question and uses it, not the default', async () => {
    aiRouter.embedText.mockResolvedValue([0.1]);
    evidence.semanticSearch.mockResolvedValue(someMatches);
    aiRouter.answerWithContext.mockResolvedValue('answer');

    await service.ask('case-1', '  who lied?  ');

    expect(aiRouter.embedText).toHaveBeenCalledWith('who lied?', 'case-1');
  });

  it('runs semantic search with the case id, the embedding, and exactly a top-6 limit', async () => {
    const embedding = [0.1, 0.2, 0.3];
    aiRouter.embedText.mockResolvedValue(embedding);
    evidence.semanticSearch.mockResolvedValue(someMatches);
    aiRouter.answerWithContext.mockResolvedValue('answer');

    await service.ask('case-1', 'q');

    expect(evidence.semanticSearch).toHaveBeenCalledWith('case-1', embedding, 6);
  });

  it('returns the "no evidence indexed" message and skips generation entirely when nothing matches', async () => {
    aiRouter.embedText.mockResolvedValue([0.1]);
    evidence.semanticSearch.mockResolvedValue([]);

    const result = await service.ask('case-1', 'q');

    expect(result).toEqual({
      answer: 'No evidence indexed for this case yet. Run ECHO on the audio evidence and wait for indexing.',
      usedEvidenceIds: [],
    });
    expect(aiRouter.answerWithContext).not.toHaveBeenCalled();
    expect(prisma.veritasQuery.create).not.toHaveBeenCalled();
  });

  it('builds context chunks as "(sourceName) content", falling back to "evidence" when sourceName is null', async () => {
    aiRouter.embedText.mockResolvedValue([0.1]);
    evidence.semanticSearch.mockResolvedValue(someMatches);
    aiRouter.answerWithContext.mockResolvedValue('answer');

    await service.ask('case-1', 'q');

    expect(aiRouter.answerWithContext).toHaveBeenCalledWith('q', [
      '(Aiko) I saw nothing.',
      '(evidence) Lights were off.',
    ]);
  });

  it('persists the query with the exact question, answer, and used evidence ids', async () => {
    aiRouter.embedText.mockResolvedValue([0.1]);
    evidence.semanticSearch.mockResolvedValue(someMatches);
    aiRouter.answerWithContext.mockResolvedValue('Aiko is lying.');

    await service.ask('case-1', 'who lied?');

    expect(prisma.veritasQuery.create).toHaveBeenCalledWith({
      data: {
        caseId: 'case-1',
        question: 'who lied?',
        answer: 'Aiko is lying.',
        usedEvidenceIds: ['ev-1', 'ev-2'],
      },
    });
  });

  it('returns the answer and used evidence ids from the matches, in order', async () => {
    aiRouter.embedText.mockResolvedValue([0.1]);
    evidence.semanticSearch.mockResolvedValue(someMatches);
    aiRouter.answerWithContext.mockResolvedValue('Aiko is lying.');

    const result = await service.ask('case-1', 'q');

    expect(result).toEqual({ answer: 'Aiko is lying.', usedEvidenceIds: ['ev-1', 'ev-2'] });
  });
});
