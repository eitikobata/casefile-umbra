import { Injectable, Logger } from '@nestjs/common';
import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';

// Events emitted to the front as the case advances through the pipeline.
// Event name is always `case:${caseId}` so the front can subscribe per case.
export type PipelineStage =
  | 'CASE_GENERATING'
  | 'CASE_READY'
  | 'ECHO_PROCESSING'
  | 'ECHO_DONE'
  | 'INDEXING'
  | 'INDEXED'
  | 'VERITAS_ANSWERED'
  | 'FAILED';

@Injectable()
@WebSocketGateway({ cors: { origin: '*' } })
export class EventsGateway {
  private readonly logger = new Logger(EventsGateway.name);

  @WebSocketServer()
  server: Server;

  emitCaseUpdate(caseId: string, stage: PipelineStage, payload: Record<string, unknown> = {}) {
    this.logger.debug(`case:${caseId} -> ${stage}`);
    this.server?.emit(`case:${caseId}`, { stage, ...payload, at: new Date().toISOString() });
  }

  emitEvidenceUpdate(
    caseId: string,
    evidenceId: string,
    stage: PipelineStage,
    payload: Record<string, unknown> = {},
  ) {
    this.server?.emit(`case:${caseId}`, {
      stage,
      evidenceId,
      ...payload,
      at: new Date().toISOString(),
    });
  }
}
