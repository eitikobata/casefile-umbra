import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { EvidenceStatus } from '@prisma/client';
import { GeminiService } from '../gemini/gemini.service';
import { EvidenceService } from '../evidence/evidence.service';
import { EventsGateway } from '../events/events.gateway';

interface IndexingJobData {
  evidenceId: string;
}

@Processor('indexing')
export class IndexingProcessor extends WorkerHost {
  private readonly logger = new Logger(IndexingProcessor.name);

  constructor(
    private readonly gemini: GeminiService,
    private readonly evidence: EvidenceService,
    private readonly events: EventsGateway,
  ) {
    super();
  }

  async process(job: Job<IndexingJobData>): Promise<void> {
    const { evidenceId } = job.data;
    const item = await this.evidence.findById(evidenceId);

    if (!item.content) {
      throw new Error(`Evidencia ${evidenceId} nao tem content pra indexar.`);
    }

    await this.evidence.updateStatus(evidenceId, EvidenceStatus.INDEXING);
    this.events.emitEvidenceUpdate(item.caseId, evidenceId, 'INDEXING');

    try {
      const embedding = await this.gemini.embedText(item.content);
      await this.evidence.saveEmbedding(evidenceId, embedding);
      this.events.emitEvidenceUpdate(item.caseId, evidenceId, 'INDEXED');
    } catch (err) {
      this.logger.error(`Indexacao falhou pra evidencia ${evidenceId}`, err as Error);
      await this.evidence.updateStatus(evidenceId, EvidenceStatus.FAILED);
      this.events.emitEvidenceUpdate(item.caseId, evidenceId, 'FAILED', {
        error: (err as Error).message,
      });
      throw err;
    }
  }
}
