import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  StreamableFile,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { EvidenceKind, EvidenceStatus } from '@prisma/client';
import { EvidenceService } from './evidence.service';
import { CreateEvidenceDto } from './dto/create-evidence.dto';
import { AudioStorageService } from '../audio-storage/audio-storage.service';
import { pickRandomVoice } from '../gemini/voices';

@Controller('cases/:caseId/evidence')
export class EvidenceController {
  constructor(
    private readonly evidence: EvidenceService,
    private readonly audioStorage: AudioStorageService,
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
      // No gender info for manually-entered witnesses, so just pick any voice.
      metadata: isAudio ? { pendingText: dto.content, voiceName: pickRandomVoice() } : undefined,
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

  // Streams the generated WAV for an audio evidence, once ECHO has produced one.
  @Get(':evidenceId/audio')
  @Header('Content-Type', 'audio/wav')
  async getAudio(@Param('evidenceId') evidenceId: string): Promise<StreamableFile> {
    const exists = await this.audioStorage.exists(evidenceId);
    if (!exists) {
      throw new NotFoundException(`No audio saved for evidence ${evidenceId} yet.`);
    }
    const buffer = await this.audioStorage.read(evidenceId);
    return new StreamableFile(buffer);
  }
}
