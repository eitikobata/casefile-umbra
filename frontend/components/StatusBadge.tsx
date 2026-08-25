import styles from './StatusBadge.module.css';
import type { EvidenceStatus, CaseStatus } from '@/lib/types';

type Status = EvidenceStatus | CaseStatus;

const LABELS: Partial<Record<Status, string>> = {
  RAW: 'RAW',
  TRANSCRIBING: 'ECHO RUNNING',
  TRANSCRIBED: 'TRANSCRIBED',
  INDEXING: 'INDEXING',
  INDEXED: 'INDEXED',
  FAILED: 'FAILED',
  OPEN: 'OPEN',
  UNDER_REVIEW: 'UNDER REVIEW',
  CLOSED: 'CLOSED',
  SOLVED: 'SOLVED',
  GENERATION_FAILED: 'GENERATION FAILED',
};

const TONES: Partial<Record<Status, 'idle' | 'active' | 'done' | 'failed'>> = {
  RAW: 'idle',
  TRANSCRIBING: 'active',
  TRANSCRIBED: 'idle',
  INDEXING: 'active',
  INDEXED: 'done',
  FAILED: 'failed',
  OPEN: 'active',
  UNDER_REVIEW: 'done',
  CLOSED: 'idle',
  SOLVED: 'done',
  GENERATION_FAILED: 'failed',
};

export function StatusBadge({ status }: { status: Status }) {
  const tone = TONES[status] ?? 'idle';
  return (
    <span className={`${styles.badge} ${styles[tone]}`}>
      {LABELS[status] ?? status}
    </span>
  );
}
