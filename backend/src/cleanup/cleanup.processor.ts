import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { CaseOrigin, EvidenceKind } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AudioStorageService } from '../audio-storage/audio-storage.service';

@Processor('cleanup')
export class CleanupProcessor extends WorkerHost {
  private readonly logger = new Logger(CleanupProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audioStorage: AudioStorageService,
  ) {
    super();
  }

  async process(_job: Job): Promise<void> {
    const maxAgeHours = Number(process.env.CLEANUP_MAX_AGE_HOURS ?? 24);
    const cutoff = new Date(Date.now() - maxAgeHours * 60 * 60 * 1000);

    const staleCases = await this.prisma.case.findMany({
      where: { origin: CaseOrigin.SIMULATION, createdAt: { lt: cutoff } },
      select: {
        id: true,
        evidences: { where: { kind: EvidenceKind.AUDIO, hasAudio: true }, select: { id: true } },
      },
    });

    if (staleCases.length === 0) {
      this.logger.log('Cleanup sweep: nothing to remove.');
      return;
    }

    // Delete audio files from disk first - they're not tracked by Prisma's
    // cascade delete, only the DB rows are. An orphan file left behind is a
    // minor disk leak, not a correctness problem, but worth doing in order.
    for (const c of staleCases) {
      for (const e of c.evidences) {
        await this.audioStorage.delete(e.id);
      }
    }

    const ids = staleCases.map((c) => c.id);
    const { count } = await this.prisma.case.deleteMany({ where: { id: { in: ids } } });

    this.logger.log(`Cleanup sweep: removed ${count} synthetic case(s) older than ${maxAgeHours}h.`);
  }
}
