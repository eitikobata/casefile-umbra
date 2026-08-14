import { Body, Controller, HttpException, HttpStatus, Param, Post } from '@nestjs/common';
import { VeritasService } from './veritas.service';
import { AskVeritasDto } from './dto/ask-veritas.dto';
import { EventsGateway } from '../events/events.gateway';
import { GeminiUnavailableError } from '../gemini/gemini.service';

@Controller('cases/:caseId/veritas')
export class VeritasController {
  constructor(
    private readonly veritas: VeritasService,
    private readonly events: EventsGateway,
  ) {}

  @Post()
  async ask(@Param('caseId') caseId: string, @Body() dto: AskVeritasDto) {
    try {
      const result = await this.veritas.ask(caseId, dto.question);
      this.events.emitCaseUpdate(caseId, 'VERITAS_ANSWERED', result);
      return result;
    } catch (err) {
      if (err instanceof GeminiUnavailableError) {
        throw new HttpException(
          { code: 'AI_UNAVAILABLE', message: 'The AI service is temporarily overloaded. Try again shortly.' },
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      throw err;
    }
  }
}
