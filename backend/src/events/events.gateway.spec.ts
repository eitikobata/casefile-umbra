import { EventsGateway } from './events.gateway';
import type { Server } from 'socket.io';

describe('EventsGateway', () => {
  let gateway: EventsGateway;
  let emit: jest.Mock;

  beforeEach(() => {
    gateway = new EventsGateway();
    emit = jest.fn();
    gateway.server = { emit } as unknown as Server;
    jest.useFakeTimers().setSystemTime(new Date('2026-08-24T12:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('emitCaseUpdate', () => {
    it('emits on the case:{caseId} channel with the stage, an ISO timestamp, and no evidenceId key', () => {
      gateway.emitCaseUpdate('case-1', 'CASE_READY');

      expect(emit).toHaveBeenCalledWith('case:case-1', {
        stage: 'CASE_READY',
        at: '2026-08-24T12:00:00.000Z',
      });
    });

    it('spreads the extra payload fields alongside stage and at', () => {
      gateway.emitCaseUpdate('case-1', 'FAILED', { error: 'boom', code: 'AI_UNAVAILABLE' });

      expect(emit).toHaveBeenCalledWith('case:case-1', {
        stage: 'FAILED',
        error: 'boom',
        code: 'AI_UNAVAILABLE',
        at: '2026-08-24T12:00:00.000Z',
      });
    });

    it('does not throw when server is not yet attached (no socket clients connected)', () => {
      gateway.server = undefined as unknown as Server;
      expect(() => gateway.emitCaseUpdate('case-1', 'CASE_READY')).not.toThrow();
    });

    it('logs a debug line with the exact case id and stage', () => {
      const debugSpy = jest.spyOn((gateway as unknown as { logger: { debug: jest.Mock } }).logger, 'debug');
      gateway.emitCaseUpdate('case-42', 'INDEXED');
      expect(debugSpy).toHaveBeenCalledWith('case:case-42 -> INDEXED');
    });
  });

  describe('emitEvidenceUpdate', () => {
    it('emits on the same case:{caseId} channel, including the evidenceId', () => {
      gateway.emitEvidenceUpdate('case-1', 'ev-1', 'ECHO_DONE', { transcript: 'hello' });

      expect(emit).toHaveBeenCalledWith('case:case-1', {
        stage: 'ECHO_DONE',
        evidenceId: 'ev-1',
        transcript: 'hello',
        at: '2026-08-24T12:00:00.000Z',
      });
    });

    it('does not throw when server is not yet attached', () => {
      gateway.server = undefined as unknown as Server;
      expect(() => gateway.emitEvidenceUpdate('case-1', 'ev-1', 'FAILED')).not.toThrow();
    });

    it('defaults the payload to an empty object when none is given', () => {
      gateway.emitEvidenceUpdate('case-1', 'ev-1', 'INDEXING');

      expect(emit).toHaveBeenCalledWith('case:case-1', {
        stage: 'INDEXING',
        evidenceId: 'ev-1',
        at: '2026-08-24T12:00:00.000Z',
      });
    });
  });
});
