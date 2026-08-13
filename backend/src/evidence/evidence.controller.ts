import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { EvidenceKind, EvidenceStatus } from '@prisma/client';
import { EvidenceService } from './evidence.service';
import { CreateEvidenceDto } from './dto/create-evidence.dto';

@Controller('cases/:caseId/evidence')
export class EvidenceController {
  constructor(
    private readonly evidence: EvidenceService,
    @InjectQueue('echo') private readonly echoQueue: Queue,
    @InjectQueue('indexing') private readonly indexingQueue: Queue,
  ) {}

  @Get()
  list(@Param('caseId') caseId: string) {
    return this.evidence.findByCase(caseId);
  }

  // Manual evidence upload ("real case" flow, outside the simulator).
  // TEXT/IMAGE are ready to index right away; AUDIO stays RAW until the user runs ECHO.
  @Post()
  async create(@Param('caseId') caseId: string, @Body() dto: CreateEvidenceDto) {
    const isAudio = dto.kind === EvidenceKind.AUDIO;

    const created = await this.evidence.create({
      caseId,
      kind: dto.kind,
      sourceName: dto.sourceName,
      sourceRole: dto.sourceRole,
      content: isAudio ? null : dto.content,
      status: isAudio ? EvidenceStatus.RAW : EvidenceStatus.TRANSCRIBED,
      metadata: isAudio ? { pendingText: dto.content } : undefined,
    });

    if (!isAudio) {
      await this.indexingQueue.add('index-evidence', { evidenceId: created.id });
    }

    return created;
  }

  // Manually triggers ECHO for a specific audio evidence ("feel like a detective").
  @Post(':evidenceId/echo')
  @HttpCode(HttpStatus.ACCEPTED)
  async runEcho(@Param('evidenceId') evidenceId: string) {
    await this.echoQueue.add('transcribe', { evidenceId });
    return { queued: true, evidenceId };
  }
}
