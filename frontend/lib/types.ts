export type CaseOrigin = 'MANUAL' | 'SIMULATION';
export type CaseStatus = 'OPEN' | 'UNDER_REVIEW' | 'CLOSED' | 'SOLVED' | 'FAILED' | 'GENERATION_FAILED';
export type EvidenceKind = 'TEXT' | 'AUDIO' | 'IMAGE';
export type EvidenceStatus =
  | 'RAW'
  | 'TRANSCRIBING'
  | 'TRANSCRIBED'
  | 'INDEXING'
  | 'INDEXED'
  | 'FAILED';

export interface Evidence {
  id: string;
  caseId: string;
  kind: EvidenceKind;
  status: EvidenceStatus;
  sourceName: string | null;
  sourceRole: string | null;
  content: string | null;
  metadata: Record<string, unknown> | null;
  hasPlantedInconsistency: boolean;
  hasAudio: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CaseFile {
  id: string;
  title: string;
  summary: string | null;
  sector: string;
  crimeType: string;
  origin: CaseOrigin;
  status: CaseStatus;
  plantedInconsistencyEvidenceId: string | null;
  accusationAttempts: number;
  createdAt: string;
  updatedAt: string;
  evidences: Evidence[];
}

export interface VeritasAnswer {
  answer: string;
  usedEvidenceIds: string[];
}

export type PipelineStage =
  | 'CASE_GENERATING'
  | 'CASE_READY'
  | 'ECHO_PROCESSING'
  | 'ECHO_DONE'
  | 'INDEXING'
  | 'INDEXED'
  | 'VERITAS_ANSWERED'
  | 'FAILED';

export interface CaseSocketEvent {
  stage: PipelineStage;
  evidenceId?: string;
  at: string;
  [key: string]: unknown;
}
