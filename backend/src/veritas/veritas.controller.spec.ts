import { HttpException, HttpStatus } from '@nestjs/common';
import { VeritasController } from './veritas.controller';
import type { VeritasService } from './veritas.service';
import type { EventsGateway } from '../events/events.gateway';

describe('VeritasController', () => {
  let veritas: jest.Mocked<Pick<VeritasService, 'ask'>>;
  let events: jest.Mocked<Pick<EventsGateway, 'emitCaseUpdate'>>;
  let controller: VeritasController;

  beforeEach(() => {
    veritas = { ask: jest.fn() };
    events = { emitCaseUpdate: jest.fn() };
    controller = new VeritasController(veritas as unknown as VeritasService, events as unknown as EventsGateway);
  });

  it('returns the answer from VeritasService and emits VERITAS_ANSWERED with the exact result', async () => {
    const result = { answer: 'Aiko is lying.', usedEvidenceIds: ['e1', 'e2'] };
    veritas.ask.mockResolvedValue(result);

    const response = await controller.ask('case-1', { question: 'who lied?' });

    expect(veritas.ask).toHaveBeenCalledWith('case-1', 'who lied?');
    expect(events.emitCaseUpdate).toHaveBeenCalledWith('case-1', 'VERITAS_ANSWERED', result);
    expect(response).toBe(result);
  });

  it('converts an error with code AI_UNAVAILABLE into a 503 with a friendly message, and does not emit any event', async () => {
    veritas.ask.mockRejectedValue(Object.assign(new Error('all providers down'), { code: 'AI_UNAVAILABLE' }));

    await expect(controller.ask('case-1', { question: 'q' })).rejects.toMatchObject({
      status: HttpStatus.SERVICE_UNAVAILABLE,
      response: {
        code: 'AI_UNAVAILABLE',
        message: 'The AI service is temporarily overloaded. Try again shortly.',
      },
    });
    expect(events.emitCaseUpdate).not.toHaveBeenCalled();
  });

  it('wraps the AI_UNAVAILABLE case in an actual HttpException instance', async () => {
    veritas.ask.mockRejectedValue(Object.assign(new Error('busy'), { code: 'AI_UNAVAILABLE' }));

    await expect(controller.ask('case-1', {})).rejects.toBeInstanceOf(HttpException);
  });

  it('rethrows any other error unchanged (e.g. a NotFoundException for a bad caseId)', async () => {
    const notFound = new Error('Case not found');
    veritas.ask.mockRejectedValue(notFound);

    await expect(controller.ask('missing-case', {})).rejects.toBe(notFound);
    expect(events.emitCaseUpdate).not.toHaveBeenCalled();
  });

  it('rethrows an error that merely happens to have some other code unchanged', async () => {
    const other = Object.assign(new Error('validation failed'), { code: 'BAD_INPUT' });
    veritas.ask.mockRejectedValue(other);

    await expect(controller.ask('case-1', {})).rejects.toBe(other);
  });

  it('rethrows a null/undefined rejection as-is instead of crashing while checking for a .code property', async () => {
    veritas.ask.mockRejectedValue(null);

    await expect(controller.ask('case-1', {})).rejects.toBeNull();
    expect(events.emitCaseUpdate).not.toHaveBeenCalled();
  });
});
