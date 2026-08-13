import { Body, Controller, Param, Post } from '@nestjs/common';
import { VeritasService } from './veritas.service';
import { AskVeritasDto } from './dto/ask-veritas.dto';
import { EventsGateway } from '../events/events.gateway';

@Controller('cases/:caseId/veritas')
export class VeritasController {
  constructor(
    private readonly veritas: VeritasService,
    private readonly events: EventsGateway,
  ) {}

  @Post()
  async ask(@Param('caseId') caseId: string, @Body() dto: AskVeritasDto) {
    const result = await this.veritas.ask(caseId, dto.question);
    this.events.emitCaseUpdate(caseId, 'VERITAS_ANSWERED', result);
    return result;
  }
}
