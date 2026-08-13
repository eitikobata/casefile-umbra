import { Processor, WorkerHost, InjectQueue } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { EvidenceStatus } from '@prisma/client';
import { GeminiService } from '../gemini/gemini.service';
import { EvidenceService } from '../evidence/evidence.service';
import { EventsGateway } from '../events/events.gateway';

interface EchoJobData {
  evidenceId: string;
}

@Processor('echo')
export class EchoProcessor extends WorkerHost {
  private readonly logger = new Logger(EchoProcessor.name);

  constructor(
    private readonly gemini: GeminiService,
    private readonly evidence: EvidenceService,
    private readonly events: EventsGateway,
    @InjectQueue('indexing') private readonly indexingQueue: Queue,
  ) {
    super();
  }

  async process(job: Job<EchoJobData>): Promise<void> {
    const { evidenceId } = job.data;
    const item = await this.evidence.findById(evidenceId);
    const pendingText = (item.metadata as Record<string, unknown> | null)?.pendingText as
      | string
      | undefined;

    if (!pendingText) {
      throw new Error(`Evidence ${evidenceId} has no pendingText to synthesize.`);
    }

    await this.evidence.updateStatus(evidenceId, EvidenceStatus.TRANSCRIBING);
    this.events.emitEvidenceUpdate(item.caseId, evidenceId, 'ECHO_PROCESSING');

    try {
      const audio = await this.gemini.synthesizeSpeech(pendingText);
      const transcript = await this.gemini.transcribeAudio(audio);

      await this.evidence.updateContent(evidenceId, transcript, EvidenceStatus.TRANSCRIBED);
      this.events.emitEvidenceUpdate(item.caseId, evidenceId, 'ECHO_DONE', { transcript });

      // Transcription ready -> index automatically, no manual action (no investigator decision here).
      await this.indexingQueue.add('index-evidence', { evidenceId });
    } catch (err) {
      this.logger.error(`ECHO failed for evidence ${evidenceId}`, err as Error);
      await this.evidence.updateStatus(evidenceId, EvidenceStatus.FAILED);
      this.events.emitEvidenceUpdate(item.caseId, evidenceId, 'FAILED', {
        error: (err as Error).message,
      });
      throw err;
    }
  }
}
