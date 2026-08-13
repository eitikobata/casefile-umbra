import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { GenerationProcessor } from './generation.processor';
import { CasesModule } from '../cases/cases.module';
import { EvidenceModule } from '../evidence/evidence.module';

@Module({
  imports: [
    BullModule.registerQueue({ name: 'generation' }, { name: 'indexing' }),
    CasesModule,
    EvidenceModule,
  ],
  providers: [GenerationProcessor],
})
export class GenerationModule {}
