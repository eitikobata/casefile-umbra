import { Body, Controller, HttpException, HttpStatus, Param, Post } from '@nestjs/common';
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
    try {
      const result = await this.veritas.ask(caseId, dto.question);
      this.events.emitCaseUpdate(caseId, 'VERITAS_ANSWERED', result);
      return result;
    } catch (err) {
      // Checked by shape (.code), not by class - answerWithContext and
      // embedText now go through AiRouterService, which throws its own
      // AiUnavailableError when every provider is exhausted. That's a
      // different class than GeminiService's GeminiUnavailableError (thrown
      // only by the TTS/embedding calls that still hit Gemini directly),
      // but both carry the same code, so this catches either.
      if ((err as { code?: string })?.code === 'AI_UNAVAILABLE') {
        throw new HttpException(
          { code: 'AI_UNAVAILABLE', message: 'The AI service is temporarily overloaded. Try again shortly.' },
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      throw err;
    }
  }
}
