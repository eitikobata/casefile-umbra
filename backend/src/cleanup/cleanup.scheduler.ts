import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class CleanupScheduler implements OnModuleInit {
  private readonly logger = new Logger(CleanupScheduler.name);

  constructor(
    @InjectQueue('cleanup') private readonly cleanupQueue: Queue,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit() {
    // Stryker disable next-line StringLiteral: the default value here is only
    // ever compared via `!== 'false'` below, so any string other than the
    // literal 'false' is behaviorally identical to 'true' - mutating this
    // default is a true equivalent mutant, not a gap in test coverage.
    const enabled = this.config.get<string>('CLEANUP_ENABLED', 'true') !== 'false';
    if (!enabled) {
      this.logger.warn('Cleanup sweep disabled via CLEANUP_ENABLED=false.');
      return;
    }

    // BullMQ dedupes repeatable jobs by pattern+jobId, so this is safe to
    // call on every boot/restart without stacking duplicate schedules.
    await this.cleanupQueue.add(
      'sweep',
      {},
      { repeat: { pattern: '0 4 * * *' }, jobId: 'daily-cleanup-sweep' },
    );
    this.logger.log('Cleanup sweep scheduled: daily at 04:00 server time.');
  }
}
