import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { IndexingProcessor } from './indexing.processor';
import { EvidenceModule } from '../evidence/evidence.module';

@Module({
  imports: [BullModule.registerQueue({ name: 'indexing' }), EvidenceModule],
  providers: [IndexingProcessor],
})
export class IndexingModule {}
