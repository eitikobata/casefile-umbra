'use client';

import { useEffect, useRef } from 'react';
import styles from './GridSpotlight.module.css';

export function GridSpotlight() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    function handleMove(e: PointerEvent) {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        ref.current?.style.setProperty('--mx', `${e.clientX}px`);
        ref.current?.style.setProperty('--my', `${e.clientY}px`);
        raf = 0;
      });
    }
    window.addEventListener('pointermove', handleMove);
    return () => window.removeEventListener('pointermove', handleMove);
  }, []);

  return (
    <div ref={ref} className={styles.wrap} aria-hidden>
      <div className={styles.gridBase} />
      <div className={styles.gridHot} />
    </div>
  );
}
