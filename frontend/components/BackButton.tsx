'use client';

import Link from 'next/link';
import { playOnce } from '@/lib/audioSync';
import styles from './BackButton.module.css';

export function BackButton({ href, label = 'CASE INDEX' }: { href: string; label?: string }) {
  return (
    <Link href={href} className={styles.back} onClick={() => playOnce('/sounds/select-confirm.mp3', 0.5)}>
      <span aria-hidden>◂</span> {label}
    </Link>
  );
}
