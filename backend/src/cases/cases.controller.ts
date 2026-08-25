import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { v4 as uuid } from 'uuid';
import { IsString, MinLength } from 'class-validator';
import { CaseOrigin } from '@prisma/client';
import { CasesService } from './cases.service';
import { CreateCaseDto } from './dto/create-case.dto';

class AccuseDto {
  @IsString()
  @MinLength(1)
  evidenceId: string;
}

@Controller('cases')
export class CasesController {
  constructor(
    private readonly cases: CasesService,
    @InjectQueue('generation') private readonly generationQueue: Queue,
  ) {}

  @Get()
  list() {
    return this.cases.list();
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.cases.findById(id);
  }

  @Post()
  create(@Body() dto: CreateCaseDto) {
    return this.cases.createManual(dto);
  }

  // "Generate Case" button: creates the shell right away and returns the id, narrative runs in the background.
  // Front should subscribe to `case:${id}` on the socket to follow CASE_GENERATING -> CASE_READY.
  @Post('simulate')
  @HttpCode(HttpStatus.ACCEPTED)
  async simulate() {
    const shell = await this.cases.createShell({
      title: 'Case file in progress...',
      sector: '',
      crimeType: '',
      origin: CaseOrigin.SIMULATION,
    });

    await this.generationQueue.add('generate-case', { caseId: shell.id, jobKey: uuid() });

    return { caseId: shell.id, queued: true };
  }

  // "Retry" after a failed generation: wipes partial evidence and re-queues
  // the same case id, instead of the frontend having to abandon it and
  // create a brand new case (which orphans the failed one in the list).
  @Post(':id/regenerate')
  @HttpCode(HttpStatus.ACCEPTED)
  async regenerate(@Param('id') id: string) {
    await this.cases.resetForRegeneration(id);
    await this.generationQueue.add('generate-case', { caseId: id, jobKey: uuid() });
    return { caseId: id, queued: true };
  }

  // The resolution game: accuse a witness's evidence of being the lie.
  @Post(':id/accuse')
  accuse(@Param('id') id: string, @Body() dto: AccuseDto) {
    return this.cases.accuse(id, dto.evidenceId);
  }
}
