'use client';

import { useRef, useState } from 'react';
import styles from './AmbientToggle.module.css';

export function AmbientToggle() {
  const [on, setOn] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  function toggle() {
    if (!audioRef.current) {
      audioRef.current = new Audio('/sounds/ambient-hum.mp3');
      audioRef.current.loop = true;
      audioRef.current.volume = 0.16;
    }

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
