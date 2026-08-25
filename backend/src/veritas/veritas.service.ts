import { Injectable } from '@nestjs/common';
import { AiRouterService } from '../ai-router/ai-router.service';
import { EvidenceService } from '../evidence/evidence.service';
import { PrismaService } from '../prisma/prisma.service';

const DEFAULT_QUESTION =
  'Summarize the case based on the evidence and point out any inconsistency between testimonies.';

@Injectable()
export class VeritasService {
  constructor(
    private readonly aiRouter: AiRouterService,
    private readonly evidence: EvidenceService,
    private readonly prisma: PrismaService,
  ) {}

  async ask(caseId: string, question?: string) {
    const finalQuestion = question?.trim() || DEFAULT_QUESTION;

    // 1. embed the question - caseId locks this to whichever provider
    // already embedded this case's evidence, so the vectors are comparable
    const queryEmbedding = await this.aiRouter.embedText(finalQuestion, caseId);

    // 2. semantic search (top-k) restricted to evidence already indexed for this case
    const matches = await this.evidence.semanticSearch(caseId, queryEmbedding, 6);

    if (matches.length === 0) {
      return {
        answer:
          'No evidence indexed for this case yet. Run ECHO on the audio evidence and wait for indexing.',
        usedEvidenceIds: [],
      };
    }

    // 3. RAG: send only the chunks returned by the search, not the whole case
    const contextChunks = matches.map((m) => `(${m.sourceName ?? 'evidence'}) ${m.content}`);
    const answer = await this.aiRouter.answerWithContext(finalQuestion, contextChunks);

    const usedEvidenceIds = matches.map((m) => m.id);

    await this.prisma.veritasQuery.create({
      data: { caseId, question: finalQuestion, answer, usedEvidenceIds },
    });

    return { answer, usedEvidenceIds };
  }
}
