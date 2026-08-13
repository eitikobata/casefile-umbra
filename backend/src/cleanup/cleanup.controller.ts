import { Controller, ForbiddenException, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ConfigService } from '@nestjs/config';

@Controller('admin/cleanup')
export class CleanupController {
  constructor(
    @InjectQueue('cleanup') private readonly cleanupQueue: Queue,
    private readonly config: ConfigService,
  ) {}

  // Manual trigger for testing the sweep without waiting for the 4am cron.
  // Guarded by a shared-secret token so a stranger can't hit this and wipe
  // synthetic cases mid-demo - set ADMIN_CLEANUP_TOKEN in your .env.
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async trigger(@Query('token') token: string) {
    const expected = this.config.get<string>('ADMIN_CLEANUP_TOKEN');
    if (!expected || token !== expected) {
      throw new ForbiddenException('Invalid or missing cleanup token.');
    }
    await this.cleanupQueue.add('sweep', {});
    return { queued: true };
  }
}
