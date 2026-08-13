import { Injectable } from '@nestjs/common';
import { GeminiService } from '../gemini/gemini.service';
import { EvidenceService } from '../evidence/evidence.service';
import { PrismaService } from '../prisma/prisma.service';

const DEFAULT_QUESTION =
  'Resuma o caso com base nas evidencias e aponte qualquer inconsistencia entre os depoimentos.';

@Injectable()
export class VeritasService {
  constructor(
    private readonly gemini: GeminiService,
    private readonly evidence: EvidenceService,
    private readonly prisma: PrismaService,
  ) {}

  async ask(caseId: string, question?: string) {
    const finalQuestion = question?.trim() || DEFAULT_QUESTION;

    // 1. embed da pergunta
    const queryEmbedding = await this.gemini.embedText(finalQuestion);

    // 2. busca semantica (top-k) restrita as evidencias ja indexadas desse caso
    const matches = await this.evidence.semanticSearch(caseId, queryEmbedding, 6);

    if (matches.length === 0) {
      return {
        answer:
          'Nenhuma evidencia indexada ainda pra esse dossie. Rode o ECHO nas evidencias de audio e aguarde a indexacao.',
        usedEvidenceIds: [],
      };
    }

    // 3. RAG: manda so os chunks retornados pela busca, nao o caso inteiro
    const contextChunks = matches.map((m) => `(${m.sourceName ?? 'evidencia'}) ${m.content}`);
    const answer = await this.gemini.answerWithContext(finalQuestion, contextChunks);

    const usedEvidenceIds = matches.map((m) => m.id);

    await this.prisma.veritasQuery.create({
      data: { caseId, question: finalQuestion, answer, usedEvidenceIds },
    });

    return { answer, usedEvidenceIds };
  }
}
