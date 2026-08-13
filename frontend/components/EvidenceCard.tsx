'use client';

import { useState } from 'react';
import type { Evidence } from '@/lib/types';
import { audioUrl } from '@/lib/api';
import { StatusBadge } from '@/components/StatusBadge';
import { RetinaViewer } from '@/components/RetinaViewer';
import styles from './EvidenceCard.module.css';

const KIND_LABEL: Record<Evidence['kind'], string> = {
  TEXT: 'TESTIMONY',
  AUDIO: 'AUDIO LOG',
  IMAGE: 'SCENE PHOTO',
};

interface EvidenceCardProps {
  caseId: string;
  evidence: Evidence;
  onRunEcho: (evidenceId: string) => void;
  echoPending: boolean;
}

export function EvidenceCard({ caseId, evidence, onRunEcho, echoPending }: EvidenceCardProps) {
  const [retinaOpen, setRetinaOpen] = useState(false);

  return (
    <div className={`panel ${styles.card}`}>
      <div className={styles.top}>
        <span className="terminal-label">{KIND_LABEL[evidence.kind]}</span>
        <StatusBadge status={evidence.status} />
      </div>

      {evidence.sourceName && (
        <p className="mono-small">
          {evidence.sourceName}
          {evidence.sourceRole ? ` — ${evidence.sourceRole}` : ''}
        </p>
      )}

      {evidence.kind === 'AUDIO' && (evidence.status === 'RAW' || evidence.status === 'FAILED') && (
        <button className="btn" onClick={() => onRunEcho(evidence.id)} disabled={echoPending}>
          {echoPending ? 'ECHO listening…' : evidence.status === 'FAILED' ? 'Retry ECHO' : 'Run ECHO'}
        </button>
      )}

      {evidence.kind === 'AUDIO' && evidence.status === 'TRANSCRIBING' && (
        <p className="mono-small">ECHO is transcribing this log…</p>
      )}

      {evidence.kind === 'AUDIO' && evidence.hasAudio && (
        <audio className={styles.player} controls src={audioUrl(caseId, evidence.id)} />
      )}

      {evidence.kind === 'IMAGE' && (
        <>
          <button className="btn" onClick={() => setRetinaOpen(true)}>
            Analyze with RETINA
          </button>
          {retinaOpen && evidence.content && (
            <RetinaViewer report={evidence.content} onClose={() => setRetinaOpen(false)} />
          )}
        </>
      )}

      {evidence.kind !== 'IMAGE' && evidence.content && (
        <p className={styles.content}>{evidence.content}</p>
      )}
    </div>
  );
}
