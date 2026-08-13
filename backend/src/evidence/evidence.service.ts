import { Injectable, NotFoundException } from '@nestjs/common';
import { EvidenceKind, EvidenceStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class EvidenceService {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string) {
    return this.prisma.evidence.findUniqueOrThrow({ where: { id } }).catch(() => {
      throw new NotFoundException(`Evidence ${id} not found`);
    });
  }

  findByCase(caseId: string) {
    return this.prisma.evidence.findMany({ where: { caseId }, orderBy: { createdAt: 'asc' } });
  }

  create(data: {
    caseId: string;
    kind: EvidenceKind;
    sourceName?: string;
    sourceRole?: string;
    content?: string | null;
    status?: EvidenceStatus;
    metadata?: Prisma.InputJsonValue;
    hasPlantedInconsistency?: boolean;
  }) {
    return this.prisma.evidence.create({ data });
  }

  updateStatus(id: string, status: EvidenceStatus) {
    return this.prisma.evidence.update({ where: { id }, data: { status } });
  }

  updateContent(id: string, content: string, status: EvidenceStatus) {
    return this.prisma.evidence.update({ where: { id }, data: { content, status } });
  }

  markAudioSaved(id: string) {
    return this.prisma.evidence.update({ where: { id }, data: { hasAudio: true } });
  }

  /**
   * Writes the embedding via raw SQL because the field is Unsupported("vector(768)") in Prisma
   * (Prisma Client cannot (de)serialize pgvector natively).
   */
  async saveEmbedding(id: string, embedding: number[]) {
    const vectorLiteral = `[${embedding.join(',')}]`;
    await this.prisma.$executeRaw`
      UPDATE "Evidence"
      SET embedding = ${vectorLiteral}::vector,
          status = 'INDEXED'
      WHERE id = ${id}
    `;
  }

  /**
   * Semantic search: top-k evidence closest to the question embedding,
   * restricted to evidence already indexed for a case.
   */
  async semanticSearch(caseId: string, queryEmbedding: number[], topK = 5) {
    const vectorLiteral = `[${queryEmbedding.join(',')}]`;
    return this.prisma.$queryRaw<
      { id: string; content: string; sourceName: string | null; distance: number }[]
    >`
      SELECT id, content, "sourceName",
             embedding <=> ${vectorLiteral}::vector AS distance
      FROM "Evidence"
      WHERE "caseId" = ${caseId} AND status = 'INDEXED' AND embedding IS NOT NULL
      ORDER BY distance ASC
      LIMIT ${topK}
    `;
  }
}
