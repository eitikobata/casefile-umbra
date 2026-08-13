'use client';

import { useEffect, useState } from 'react';
import { playWithPeakSync } from '@/lib/audioSync';
import styles from './RetinaViewer.module.css';

interface RetinaViewerProps {
  report: string;
  onClose: () => void;
}

const ZOOM_AUDIO = '/sounds/zoom-in.mp3';

export function RetinaViewer({ report, onClose }: RetinaViewerProps) {
  const [frame, setFrame] = useState(0);
  const [totalFrames, setTotalFrames] = useState(1);
  const [settled, setSettled] = useState(false);
  const [revealedChars, setRevealedChars] = useState(0);

  useEffect(() => {
    const handle = playWithPeakSync(ZOOM_AUDIO, {
      onPeak: (index, total) => {
        setTotalFrames(total);
        setFrame(index + 1);
      },
      onSettle: () => setSettled(true),
    });
    return () => handle.cancel();
  }, []);

  useEffect(() => {
    if (!settled) return;
    if (revealedChars >= report.length) return;
    const t = setTimeout(() => setRevealedChars((c) => c + 3), 12);
    return () => clearTimeout(t);
  }, [settled, revealedChars, report.length]);

  return (
    <div className={styles.overlay} role="dialog" aria-label="RETINA analysis">
      <div className={styles.frameShell}>
        <div className={styles.hud}>
          <span className="terminal-label">RETINA // FORENSIC SCAN</span>
          <button className={styles.close} onClick={onClose} aria-label="Close RETINA">
            ×
          </button>
        </div>

        {!settled ? (
          <div className={styles.projector}>
            <div className={styles.grid} style={{ opacity: 0.3 + (frame / totalFrames) * 0.5 }} />
            <span className={styles.frameCounter}>
              FRAME {frame}/{totalFrames}
            </span>
          </div>
        ) : (
          <div className={styles.report}>
            <p className="mono-small">ANALYSIS COMPLETE</p>
            <p className={styles.reportText}>
              {report.slice(0, revealedChars)}
              {revealedChars < report.length && <span className={styles.cursor}>▮</span>}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
