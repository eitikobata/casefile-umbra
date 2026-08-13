import styles from './ScanlineFrame.module.css';
import { AmbientToggle } from './AmbientToggle';

export function ScanlineFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.crt}>
      <div className={styles.vignette} />
      <div className={styles.scanlines} />
      <div className={styles.flicker} />
      <div className={styles.content}>{children}</div>
      <AmbientToggle />
    </div>
  );
}
