'use client';

import { useEffect, useRef, useState } from 'react';
import { playWithPeakSync } from '@/lib/audioSync';
import styles from './RetinaViewer.module.css';

interface RetinaViewerProps {
  report: string;
  onClose: () => void;
}

const ZOOM_AUDIO = '/sounds/zoom-in.mp3';
const SCENE_IMAGES = [
  '/images/retina/scene-1.webp',
  '/images/retina/scene-2.webp',
  '/images/retina/scene-3.webp',
  '/images/retina/scene-4.webp',
  '/images/retina/scene-5.webp',
  '/images/retina/scene-6.webp',
];

function shuffled<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function RetinaViewer({ report, onClose }: RetinaViewerProps) {
  const [frame, setFrame] = useState(0);
  const [totalFrames, setTotalFrames] = useState(1);
  const [settled, setSettled] = useState(false);
  const [revealedChars, setRevealedChars] = useState(0);

  // Shuffled once per open, and a final image picked independently at random
  // so the scanner always lands on a genuinely random shot, not just
  // "whatever the cycle count happened to land on."
  const orderRef = useRef(shuffled(SCENE_IMAGES));
  const finalImageRef = useRef(SCENE_IMAGES[Math.floor(Math.random() * SCENE_IMAGES.length)]);

  const currentImage = settled
    ? finalImageRef.current
    : orderRef.current[frame % orderRef.current.length];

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

        <div className={styles.projector}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={currentImage}
            src={currentImage}
            alt=""
            className={`${styles.sceneImage} ${settled ? styles.sceneSettled : styles.sceneScanning}`}
          />
          <div className={styles.grid} />
          {!settled && (
            <span className={styles.frameCounter}>
              FRAME {frame}/{totalFrames}
            </span>
          )}
        </div>

        {settled && (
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
