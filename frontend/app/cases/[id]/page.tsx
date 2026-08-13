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

interface ActionError {
  message: string;
  retry: () => void;
}

export default function CaseDetailPage() {
  const params = useParams<{ id: string }>();
  const caseId = params.id;

  const [caseFile, setCaseFile] = useState<CaseFile | null>(null);
  const [loadError, setLoadError] = useState<ActionError | null>(null);
  const [actionError, setActionError] = useState<ActionError | null>(null);
  const [pendingEcho, setPendingEcho] = useState<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    try {
      const data = await api.getCase(caseId);
      setCaseFile(data);
      setLoadError(null);
    } catch (err) {
      setLoadError({ message: (err as Error).message, retry: refresh });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useCaseSocket(caseId, (event) => {
    refresh();
    // Clear the pending flag once this evidence's ECHO actually finishes -
    // was previously only cleared on failure, leaking state on success.
    if (event.evidenceId && (event.stage === 'ECHO_DONE' || event.stage === 'FAILED')) {
      setPendingEcho((prev) => {
        if (!prev.has(event.evidenceId as string)) return prev;
        const next = new Set(prev);
        next.delete(event.evidenceId as string);
        return next;
      });
    }
  });

  async function handleRunEcho(evidenceId: string) {
    setActionError(null);
    setPendingEcho((prev) => new Set(prev).add(evidenceId));
    try {
      await api.runEcho(caseId, evidenceId);
    } catch (err) {
      // This id used to stay stuck in pendingEcho forever on failure too,
      // leaving the button permanently disabled with no way to retry.
      setPendingEcho((prev) => {
        const next = new Set(prev);
        next.delete(evidenceId);
        return next;
      });
      setActionError({
        message: (err as Error).message,
        retry: () => handleRunEcho(evidenceId),
      });
    }
  }

  if (loadError) {
    return (
      <main className={styles.main}>
        <p className={styles.error}>ERROR // {loadError.message}</p>
        <button className="btn" onClick={loadError.retry}>
          Retry
        </button>
        <br />
        <br />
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

      {actionError && (
        <div className={styles.actionError}>
          <p className={styles.error}>ERROR // {actionError.message}</p>
          <button className="btn" onClick={actionError.retry}>
            Retry
          </button>
        </div>
      )}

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
                caseId={caseId}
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
