'use client';

import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { playWithPeakSync } from '@/lib/audioSync';
import type { CaseFile } from '@/lib/types';
import styles from './ResolutionPanel.module.css';

type Phase = 'idle' | 'transmitting' | 'interrogating' | 'result';

interface AccuseResult {
  correct: boolean;
  finalAttempt: boolean;
  narrative: string;
}

interface ResolutionPanelProps {
  caseFile: CaseFile;
  onResolved: () => void;
}

export function ResolutionPanel({ caseFile, onResolved }: ResolutionPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [result, setResult] = useState<AccuseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aiUnavailable, setAiUnavailable] = useState(false);

  const testimonies = caseFile.evidences.filter(
    (e) => (e.kind === 'TEXT' || e.kind === 'AUDIO') && e.sourceName,
  );
  const selectedName = testimonies.find((t) => t.id === selectedId)?.sourceName ?? '';
  const alreadyResolved = caseFile.status === 'SOLVED' || caseFile.status === 'FAILED';

  function reset() {
    setPhase('idle');
    setResult(null);
    setSelectedId(null);
    setError(null);
    setAiUnavailable(false);
  }

  async function handleAccuse() {
    if (!selectedId) return;
    setError(null);
    setAiUnavailable(false);
    setPhase('transmitting');

    playWithPeakSync('/sounds/select-travel.mp3', {
      onSettle: () => {
        setPhase('interrogating');
        playWithPeakSync('/sounds/select-arrive.mp3', {
          onSettle: async () => {
            try {
              const res = await api.accuse(caseFile.id, selectedId);
              setResult(res);
              setPhase('result');
              onResolved();
            } catch (err) {
              setPhase('idle');
              if (err instanceof ApiError && err.code === 'AI_UNAVAILABLE') {
                setAiUnavailable(true);
              } else {
                setError((err as Error).message);
              }
            }
          },
        });
      },
    });
  }

  if (alreadyResolved && !result) {
    return (
      <div className={`panel ${styles.panel}`}>
        <span className="terminal-label">MC8PD // CASE RESOLUTION</span>
        <p className={caseFile.status === 'SOLVED' ? styles.solved : styles.failed}>
          {caseFile.status === 'SOLVED' ? 'CASE SOLVED' : 'CASE FAILED — REASSIGNED'}
        </p>
      </div>
    );
  }

  return (
    <div className={`panel ${styles.panel}`}>
      <span className="terminal-label">MC8PD // ACCUSE A WITNESS</span>

      {phase === 'idle' && (
        <>
          <p className="mono-small">
            Pick the witness you believe is lying. You have {2 - caseFile.accusationAttempts}{' '}
            attempt{2 - caseFile.accusationAttempts === 1 ? '' : 's'} remaining.
          </p>

          <div className={styles.list}>
            {testimonies.map((t) => (
              <label key={t.id} className={styles.option}>
                <input
                  type="radio"
                  name="accuse"
                  checked={selectedId === t.id}
                  onChange={() => setSelectedId(t.id)}
                />
                {t.sourceName} — {t.sourceRole}
              </label>
            ))}
          </div>

          <button className="btn btn-primary" onClick={handleAccuse} disabled={!selectedId}>
            File Accusation
          </button>

          {aiUnavailable && (
            <p className={styles.notice}>
              MC8PD systems are overloaded right now — try filing again in a moment.
            </p>
          )}
          {error && <p className={styles.error}>ERROR // {error}</p>}
        </>
      )}

      {(phase === 'transmitting' || phase === 'interrogating') && (
        <div className={styles.loading}>
          <p className={styles.loadingLabel}>
            {phase === 'transmitting' ? 'TRANSMITTING TO MC8PD…' : `INTERROGATING ${selectedName}…`}
          </p>
          <div className={styles.bar}>
            <div className={styles.barFill} />
          </div>
        </div>
      )}

      {phase === 'result' && result && (
        <div className={styles.resultBlock}>
          <p className={result.correct ? styles.solved : result.finalAttempt ? styles.failed : styles.warning}>
            {result.correct
              ? 'VERDICT: CORRECT'
              : result.finalAttempt
                ? 'CASE FAILED'
                : 'VERDICT: INCORRECT'}
          </p>
          <p className={styles.narrative}>{result.narrative}</p>
          {!result.correct && !result.finalAttempt && (
            <button className="btn" onClick={reset}>
              Reconsider
            </button>
          )}
        </div>
      )}
    </div>
  );
}
