import { Processor, WorkerHost, InjectQueue } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { EvidenceKind, EvidenceStatus } from '@prisma/client';
import { AiRouterService } from '../ai-router/ai-router.service';
import { CasesService } from '../cases/cases.service';
import { EvidenceService } from '../evidence/evidence.service';
import { EventsGateway } from '../events/events.gateway';
import { generateCaseSkeleton } from './case-templates';
import { pickVoiceForGender } from '../gemini/voices';

interface GenerateCaseJobData {
  caseId: string;
}

@Processor('generation')
export class GenerationProcessor extends WorkerHost {
  private readonly logger = new Logger(GenerationProcessor.name);

  constructor(
    private readonly aiRouter: AiRouterService,
    private readonly cases: CasesService,
    private readonly evidence: EvidenceService,
    private readonly events: EventsGateway,
    @InjectQueue('indexing') private readonly indexingQueue: Queue,
  ) {
    super();
  }

  async process(job: Job<GenerateCaseJobData>): Promise<void> {
    const { caseId } = job.data;
    this.events.emitCaseUpdate(caseId, 'CASE_GENERATING');

    try {
      const skeleton = generateCaseSkeleton();

      const narrative = await this.aiRouter.generateCaseNarrative({
        crimeType: skeleton.crimeType,
        sector: skeleton.sector,
        witnesses: skeleton.witnesses,
      });

      await this.cases.updateSkeleton(caseId, {
        title: narrative.title,
        sector: skeleton.sector,
        crimeType: skeleton.crimeType,
      });

      let inconsistencyEvidenceId: string | null = null;

      // Witnesses alternate TEXT/AUDIO to populate both evidence types with testimony
      for (let i = 0; i < narrative.testimonies.length; i++) {
        const t = narrative.testimonies[i];
        const kind = i % 2 === 0 ? EvidenceKind.TEXT : EvidenceKind.AUDIO;
        const witness = skeleton.witnesses[i];
        const voiceName = kind === EvidenceKind.AUDIO ? pickVoiceForGender(witness.gender) : undefined;

        const created = await this.evidence.create({
          caseId,
          kind,
          sourceName: t.sourceName,
          sourceRole: t.sourceRole,
          content: kind === EvidenceKind.TEXT ? t.testimony : null,
          status: kind === EvidenceKind.TEXT ? EvidenceStatus.TRANSCRIBED : EvidenceStatus.RAW,
          metadata:
            kind === EvidenceKind.AUDIO ? { pendingText: t.testimony, voiceName } : undefined,
          hasPlantedInconsistency: t.hasPlantedInconsistency,
        });

        if (t.hasPlantedInconsistency) inconsistencyEvidenceId = created.id;

        // TEXT can be indexed right away; AUDIO only after the user manually runs ECHO.
        if (kind === EvidenceKind.TEXT) {
          await this.indexingQueue.add('index-evidence', { evidenceId: created.id });
        }
      }

      // Image evidence: report generated directly, no manual step (RETINA is just visual flavor on the front).
      const imageDescription = await this.aiRouter.generateImageDescription(
        `${skeleton.crimeType} in ${skeleton.sector}`,
      );
      const imageEvidence = await this.evidence.create({
        caseId,
        kind: EvidenceKind.IMAGE,
        content: imageDescription,
        status: EvidenceStatus.TRANSCRIBED,
      });
      await this.indexingQueue.add('index-evidence', { evidenceId: imageEvidence.id });

      if (inconsistencyEvidenceId) {
        await this.cases.setPlantedInconsistency(caseId, inconsistencyEvidenceId);
      }

      this.events.emitCaseUpdate(caseId, 'CASE_READY', { title: narrative.title });
    } catch (err) {
      this.logger.error(`Failed generating case ${caseId}`, err as Error);
      await this.cases.markGenerationFailed(caseId);
      this.events.emitCaseUpdate(caseId, 'FAILED', {
        error: (err as Error).message,
        code: (err as { code?: string })?.code === 'AI_UNAVAILABLE' ? 'AI_UNAVAILABLE' : undefined,
      });
      throw err;
    }
  }
}
