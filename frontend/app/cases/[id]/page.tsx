'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useCaseSocket } from '@/lib/useCaseSocket';
import type { CaseFile } from '@/lib/types';
import { StatusBadge } from '@/components/StatusBadge';
import { EvidenceCard } from '@/components/EvidenceCard';
import { VeritasPanel } from '@/components/VeritasPanel';
import { ResolutionPanel } from '@/components/ResolutionPanel';
import { BackButton } from '@/components/BackButton';
import styles from './page.module.css';

interface ActionError {
  message: string;
  retry: () => void;
}

const AI_UNAVAILABLE_MESSAGE =
  "The AI service is temporarily overloaded — this isn't an app error, try again shortly.";

const GENERATION_FAILED_MESSAGE =
  'Case generation failed. The error details from that attempt are gone (this page was reloaded after it happened), but retrying will start a clean attempt.';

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

    if (event.evidenceId && (event.stage === 'ECHO_DONE' || event.stage === 'FAILED')) {
      setPendingEcho((prev) => {
        if (!prev.has(event.evidenceId as string)) return prev;
        const next = new Set(prev);
        next.delete(event.evidenceId as string);
        return next;
      });
    }

    if (event.stage === 'FAILED') {
      const isAiUnavailable = event.code === 'AI_UNAVAILABLE';
      const evidenceId = event.evidenceId as string | undefined;
      setActionError({
        message: isAiUnavailable
          ? AI_UNAVAILABLE_MESSAGE
          : ((event.error as string) ?? 'Something went wrong.'),
        retry: evidenceId ? () => handleRunEcho(evidenceId) : () => handleRegenerate(),
      });
    }
  });

  async function handleRegenerate() {
    setActionError(null);
    try {
      await api.regenerateCase(caseId);
      // Backend resets the title to the placeholder before re-queuing, so
      // this refresh flips isGenerating back on right away - no separate
      // "retrying" state needed, it's the same screen as first generation.
      await refresh();
    } catch (err) {
      setActionError({ message: (err as Error).message, retry: () => handleRegenerate() });
    }
  }

  async function handleRunEcho(evidenceId: string) {
    setActionError(null);
    setPendingEcho((prev) => new Set(prev).add(evidenceId));
    try {
      await api.runEcho(caseId, evidenceId);
    } catch (err) {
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
        <BackButton href="/" />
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
  const generationFailed = caseFile.status === 'GENERATION_FAILED';
  const isGenerating = !generationFailed && caseFile.title === 'Case file in progress...';

  // actionError comes from a live socket event and only exists for the
  // duration of this page visit. generationFailed comes from the database,
  // so it's what shows up if you land here after a failure that happened
  // earlier (or in a different tab) - same banner, same retry button,
  // just a generic message since the specific error text wasn't persisted.
  const effectiveError =
    actionError ?? (generationFailed ? { message: GENERATION_FAILED_MESSAGE, retry: handleRegenerate } : null);

  return (
    <main className={styles.main}>
      <BackButton href="/" />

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

      {effectiveError && (
        <div className={styles.actionError}>
          <p className={styles.error}>ERROR // {effectiveError.message}</p>
          <button className="btn" onClick={effectiveError.retry}>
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

          {caseFile.origin === 'SIMULATION' && caseFile.plantedInconsistencyEvidenceId && (
            <ResolutionPanel caseFile={caseFile} onResolved={refresh} />
          )}
        </>
      )}
    </main>
  );
}
