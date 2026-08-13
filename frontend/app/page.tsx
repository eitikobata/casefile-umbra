'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { CaseFile } from '@/lib/types';
import { CaseRow } from '@/components/CaseRow';
import styles from './page.module.css';

export default function HomePage() {
  const [cases, setCases] = useState<CaseFile[] | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectingId, setSelectingId] = useState<string | null>(null);

  async function refresh() {
    try {
      const list = await api.listCases();
      setCases(list);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function handleGenerate() {
    setGenerating(true);
    setError(null);
    try {
      const { caseId } = await api.simulateCase();
      window.location.href = `/cases/${caseId}`;
    } catch (err) {
      setError((err as Error).message);
      setGenerating(false);
    }
  }

  return (
    <main className={styles.main}>
      <header className={styles.header}>
        <div>
          <p className="terminal-label">Umbra Division // Case Index</p>
          <h1 className="terminal-heading">CASEFILE: UMBRA</h1>
        </div>
        <button className="btn btn-primary" onClick={handleGenerate} disabled={generating}>
          {generating ? 'Generating…' : '+ Generate Case'}
        </button>
      </header>

      <hr className="hairline-divider" />

      {error && <p className={styles.error}>ERROR // {error}</p>}

      {cases === null && !error && <p className="mono-small">Loading case index…</p>}

      {cases?.length === 0 && (
        <div className={styles.empty}>
          <p className="terminal-label">No case files on record.</p>
          <p className="mono-small">
            Open a manual case, or generate a synthetic dossier to see the pipeline run end to
            end.
          </p>
        </div>
      )}

      <ul className={styles.list}>
        {cases?.map((c) => (
          <li key={c.id}>
            <CaseRow
              caseFile={c}
              locked={selectingId !== null && selectingId !== c.id}
              onSelectStart={() => setSelectingId(c.id)}
              onSelectCancel={() => setSelectingId(null)}
            />
          </li>
        ))}
      </ul>
    </main>
  );
}
