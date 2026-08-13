import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { CasesService } from './cases.service';
import { CasesController } from './cases.controller';

@Module({
  imports: [BullModule.registerQueue({ name: 'generation' })],
  controllers: [CasesController],
  providers: [CasesService],
  exports: [CasesService],
})
export class CasesModule {}
