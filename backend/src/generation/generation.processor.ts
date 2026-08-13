import { Processor, WorkerHost, InjectQueue } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { EvidenceKind, EvidenceStatus } from '@prisma/client';
import { GeminiService } from '../gemini/gemini.service';
import { CasesService } from '../cases/cases.service';
import { EvidenceService } from '../evidence/evidence.service';
import { EventsGateway } from '../events/events.gateway';
import { generateCaseSkeleton } from './case-templates';

interface GenerateCaseJobData {
  caseId: string;
}

@Processor('generation')
export class GenerationProcessor extends WorkerHost {
  private readonly logger = new Logger(GenerationProcessor.name);

  constructor(
    private readonly gemini: GeminiService,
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

      const narrative = await this.gemini.generateCaseNarrative({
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

      // Testemunhas alternam TEXT/AUDIO pra popular os dois tipos de evidencia com depoimento
      for (let i = 0; i < narrative.testimonies.length; i++) {
        const t = narrative.testimonies[i];
        const kind = i % 2 === 0 ? EvidenceKind.TEXT : EvidenceKind.AUDIO;

        const created = await this.evidence.create({
          caseId,
          kind,
          sourceName: t.sourceName,
          sourceRole: t.sourceRole,
          content: kind === EvidenceKind.TEXT ? t.testimony : null,
          status: kind === EvidenceKind.TEXT ? EvidenceStatus.TRANSCRIBED : EvidenceStatus.RAW,
          metadata: kind === EvidenceKind.AUDIO ? { pendingText: t.testimony } : undefined,
          hasPlantedInconsistency: t.hasPlantedInconsistency,
        });

        if (t.hasPlantedInconsistency) inconsistencyEvidenceId = created.id;

        // TEXT ja pode indexar direto; AUDIO so quando o usuario rodar o ECHO manualmente.
        if (kind === EvidenceKind.TEXT) {
          await this.indexingQueue.add('index-evidence', { evidenceId: created.id });
        }
      }

      // Evidencia de imagem: laudo gerado direto, sem etapa manual (RETINA e so flavor visual no front).
      const imageDescription = await this.gemini.generateImageDescription(
        `${skeleton.crimeType} em ${skeleton.sector}`,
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
      this.logger.error(`Falha gerando caso ${caseId}`, err as Error);
      this.events.emitCaseUpdate(caseId, 'FAILED', { error: (err as Error).message });
      throw err;
    }
  }
}
