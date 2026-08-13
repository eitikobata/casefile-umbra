import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { EchoProcessor } from './echo.processor';
import { EvidenceModule } from '../evidence/evidence.module';

@Module({
  imports: [BullModule.registerQueue({ name: 'echo' }, { name: 'indexing' }), EvidenceModule],
  providers: [EchoProcessor],
})
export class EchoModule {}
