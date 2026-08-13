import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { CleanupProcessor } from './cleanup.processor';
import { CleanupScheduler } from './cleanup.scheduler';
import { CleanupController } from './cleanup.controller';

@Module({
  imports: [BullModule.registerQueue({ name: 'cleanup' })],
  controllers: [CleanupController],
  providers: [CleanupProcessor, CleanupScheduler],
})
export class CleanupModule {}
