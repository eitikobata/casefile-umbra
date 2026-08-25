import { Module } from '@nestjs/common';
import { VeritasService } from './veritas.service';
import { VeritasController } from './veritas.controller';
import { EvidenceModule } from '../evidence/evidence.module';

@Module({
  imports: [EvidenceModule],
  controllers: [VeritasController],
  providers: [VeritasService],
  exports: [VeritasService],
})
export class VeritasModule {}
