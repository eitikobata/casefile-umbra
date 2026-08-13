'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { CaseFile } from '@/lib/types';
import { StatusBadge } from '@/components/StatusBadge';
import { playOnce, playWithPeakSync } from '@/lib/audioSync';
import styles from './CaseRow.module.css';

type Phase = 'idle' | 'traveling' | 'arriving' | 'confirming';

const PHASE_LABEL: Record<Exclude<Phase, 'idle'>, string> = {
  traveling: 'TARGETING…',
  arriving: 'LOCKING…',
  confirming: 'CONFIRMED',
};

interface CaseRowProps {
  caseFile: CaseFile;
  locked: boolean;
  onSelectStart: () => void;
  onSelectCancel: () => void;
}

export function CaseRow({ caseFile, locked, onSelectStart, onSelectCancel }: CaseRowProps) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>('idle');
  const [flickerOn, setFlickerOn] = useState(false);
  const hoveredRef = useRef(false);
  const activeHandle = useRef<{ cancel: () => void } | null>(null);

  function handleMouseEnter() {
    if (hoveredRef.current || locked) return;
    hoveredRef.current = true;
    playOnce('/sounds/select-lines.mp3', 0.5);
  }

  function handleMouseLeave() {
    hoveredRef.current = false;
  }

  function handleSelect() {
    if (locked || phase !== 'idle') return;
    onSelectStart();
    setPhase('traveling');

    activeHandle.current = playWithPeakSync('/sounds/select-travel.mp3', {
      onSettle: () => {
        setPhase('arriving');
        activeHandle.current = playWithPeakSync('/sounds/select-arrive.mp3', {
          onSettle: () => {
            setPhase('confirming');
            activeHandle.current = playWithPeakSync('/sounds/select-confirm.mp3', {
              onPeak: () => setFlickerOn((f) => !f),
              onSettle: () => router.push(`/cases/${caseFile.id}`),
            });
          },
        });
      },
    });
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleSelect();
    }
    if (e.key === 'Escape' && phase !== 'idle') {
      activeHandle.current?.cancel();
      setPhase('idle');
      setFlickerOn(false);
      onSelectCancel();
    }
  }

  const active = phase !== 'idle';

  return (
    <div
      className={`panel ${styles.row} ${active ? styles.active : ''} ${
        flickerOn ? styles.flicker : ''
      }`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={handleSelect}
      onKeyDown={handleKeyDown}
      role="button"
      tabIndex={0}
      aria-label={`Open case: ${caseFile.title}`}
    >
      <div className={styles.rowMain}>
        <p className={styles.rowTitle}>{caseFile.title}</p>
        <p className="mono-small">
          {caseFile.sector || 'sector unresolved'} · {caseFile.crimeType || 'classification pending'}
        </p>
      </div>

      <div className={styles.rowMeta}>
        {active ? (
          <span className={styles.phaseLabel}>{PHASE_LABEL[phase as Exclude<Phase, 'idle'>]}</span>
        ) : (
          <>
            <span className="mono-small">
              {caseFile.origin === 'SIMULATION' ? 'SYNTHETIC' : 'MANUAL'}
            </span>
            <StatusBadge status={caseFile.status} />
          </>
        )}
      </div>

      {active && <div className={styles.reticle} aria-hidden />}
    </div>
  );
}
