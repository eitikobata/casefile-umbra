import { Processor, WorkerHost, InjectQueue } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { EvidenceStatus } from '@prisma/client';
import { GeminiService } from '../gemini/gemini.service';
import { AiRouterService } from '../ai-router/ai-router.service';
import { EvidenceService } from '../evidence/evidence.service';
import { EventsGateway } from '../events/events.gateway';
import { AudioStorageService } from '../audio-storage/audio-storage.service';

interface EchoJobData {
  evidenceId: string;
}

@Processor('echo')
export class EchoProcessor extends WorkerHost {
  private readonly logger = new Logger(EchoProcessor.name);

  constructor(
    // TTS has no free alternative among our providers, so this step stays
    // on GeminiService directly - no router, no fallback chain, same as before.
    private readonly gemini: GeminiService,
    // Transcription (audio -> text) does have a free alternative (Groq Whisper),
    // so it goes through the router to free up more of Gemini's daily quota for TTS.
    private readonly aiRouter: AiRouterService,
    private readonly evidence: EvidenceService,
    private readonly events: EventsGateway,
    private readonly audioStorage: AudioStorageService,
    @InjectQueue('indexing') private readonly indexingQueue: Queue,
  ) {
    super();
  }

  async process(job: Job<EchoJobData>): Promise<void> {
    const { evidenceId } = job.data;
    const item = await this.evidence.findById(evidenceId);
    const metadata = item.metadata as Record<string, unknown> | null;
    const pendingText = metadata?.pendingText as string | undefined;
    const voiceName = (metadata?.voiceName as string | undefined) ?? 'Kore';

    if (!pendingText) {
      throw new Error(`Evidence ${evidenceId} has no pendingText to synthesize.`);
    }

    await this.evidence.updateStatus(evidenceId, EvidenceStatus.TRANSCRIBING);
    this.events.emitEvidenceUpdate(item.caseId, evidenceId, 'ECHO_PROCESSING');

    try {
      const wav = await this.gemini.synthesizeSpeech(pendingText, voiceName);

      // Persist the WAV before transcribing - if transcription fails after
      // this point, the audio is still saved and won't need regenerating on
      // a retry (avoids paying for TTS twice on a transient error).
      await this.audioStorage.save(evidenceId, wav);
      await this.evidence.markAudioSaved(evidenceId);

      const transcript = await this.aiRouter.transcribeAudio(wav);

      await this.evidence.updateContent(evidenceId, transcript, EvidenceStatus.TRANSCRIBED);
      this.events.emitEvidenceUpdate(item.caseId, evidenceId, 'ECHO_DONE', { transcript });

      // Transcription ready -> index automatically, no manual action (no investigator decision here).
      await this.indexingQueue.add('index-evidence', { evidenceId });
    } catch (err) {
      this.logger.error(`ECHO failed for evidence ${evidenceId}`, err as Error);
      await this.evidence.updateStatus(evidenceId, EvidenceStatus.FAILED);
      this.events.emitEvidenceUpdate(item.caseId, evidenceId, 'FAILED', {
        error: (err as Error).message,
        // Works for both GeminiUnavailableError (thrown directly by the TTS
        // call) and AiUnavailableError (thrown by the router's transcription
        // fallback chain) - both use the same `code`, checked by shape
        // rather than by class so the frontend's "AI is busy" branch doesn't
        // care which one actually failed.
        code: (err as { code?: string })?.code === 'AI_UNAVAILABLE' ? 'AI_UNAVAILABLE' : undefined,
      });
      throw err;
    }
  }
}
