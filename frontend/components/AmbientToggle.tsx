'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './AmbientToggle.module.css';

export function AmbientToggle() {
  const [on, setOn] = useState(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    audioRef.current = new Audio('/sounds/ambient-hum.mp3');
    audioRef.current.loop = true;
    audioRef.current.volume = 0.16;

    // Browsers block audio-with-sound autoplay before any user gesture on
    // the page - this fails silently there and stays paused until the
    // first click anywhere, same as every other autoplay-with-sound site.
    // Nothing to do about that from here; `on` still reflects the intended
    // default (true), not whether playback actually started.
    audioRef.current.play().catch(() => {});

    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggle() {
    if (!audioRef.current) return;

    if (on) {
      audioRef.current.pause();
    } else {
      audioRef.current.play().catch(() => {});
    }
    setOn((prev) => !prev);
  }

  return (
    <button
      className={styles.toggle}
      onClick={toggle}
      aria-pressed={on}
      aria-label={on ? 'Mute ambient sound' : 'Enable ambient sound'}
    >
      SYS AUDIO: {on ? 'ON' : 'OFF'}
    </button>
  );
}
