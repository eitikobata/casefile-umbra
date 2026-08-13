'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useCaseSocket } from '@/lib/useCaseSocket';
import type { CaseFile } from '@/lib/types';
import { StatusBadge } from '@/components/StatusBadge';
import { EvidenceCard } from '@/components/EvidenceCard';
import { VeritasPanel } from '@/components/VeritasPanel';
import styles from './page.module.css';

export default function CaseDetailPage() {
  const params = useParams<{ id: string }>();
  const caseId = params.id;

  const [caseFile, setCaseFile] = useState<CaseFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingEcho, setPendingEcho] = useState<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    try {
      const data = await api.getCase(caseId);
      setCaseFile(data);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [caseId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Any pipeline event for this case is a cue to just refetch - the payloads
  // are informative but the source of truth is always GET /cases/:id.
  useCaseSocket(caseId, () => {
    refresh();
  });

  async function handleRunEcho(evidenceId: string) {
    setPendingEcho((prev) => new Set(prev).add(evidenceId));
    try {
      await api.runEcho(caseId, evidenceId);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (error) {
    return (
      <main className={styles.main}>
        <p className={styles.error}>ERROR // {error}</p>
        <Link href="/" className="mono-small">
          ← back to case index
        </Link>
      </main>
    );
  }

  if (!caseFile) {
    return (
      <main className={styles.main}>
        <p className="mono-small">Loading case file…</p>
      </main>
    );
  }

  const hasIndexedEvidence = caseFile.evidences.some((e) => e.status === 'INDEXED');
  const isGenerating = caseFile.title === 'Case file in progress...';

  return (
    <main className={styles.main}>
      <Link href="/" className="mono-small">
        ← case index
      </Link>

      <header className={styles.header}>
        <div>
          <p className="terminal-label">
            {caseFile.sector || 'sector pending'} · {caseFile.crimeType || 'classification pending'}
          </p>
          <h1 className="terminal-heading">
            {isGenerating ? 'Compiling dossier…' : caseFile.title}
          </h1>
        </div>
        <StatusBadge status={caseFile.status} />
      </header>

      <hr className="hairline-divider" />

      {isGenerating ? (
        <p className={styles.generating}>
          VERITAS network compiling case skeleton, testimonies, and forensic report… this updates
          live.
        </p>
      ) : (
        <>
          <section className={styles.evidenceGrid}>
            {caseFile.evidences.map((e) => (
              <EvidenceCard
                key={e.id}
                evidence={e}
                onRunEcho={handleRunEcho}
                echoPending={pendingEcho.has(e.id)}
              />
            ))}
          </section>

          <VeritasPanel caseId={caseId} disabled={!hasIndexedEvidence} />
        </>
      )}
    </main>
  );
}
