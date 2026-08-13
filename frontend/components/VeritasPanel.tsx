'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import styles from './VeritasPanel.module.css';

interface VeritasPanelProps {
  caseId: string;
  disabled: boolean;
}

export function VeritasPanel({ caseId, disabled }: VeritasPanelProps) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAsk() {
    setLoading(true);
    setError(null);
    try {
      const result = await api.askVeritas(caseId, question.trim() || undefined);
      setAnswer(result.answer);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={`panel ${styles.panel}`}>
      <span className="terminal-label">VERITAS // ANALYSIS</span>

      <textarea
        className={styles.input}
        placeholder="Ask VERITAS about this case, or leave blank for a summary + inconsistency check…"
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        rows={2}
        disabled={disabled}
      />

      <button className="btn btn-primary" onClick={handleAsk} disabled={disabled || loading}>
        {loading ? 'Cross-referencing…' : error ? 'Retry Query' : 'Query VERITAS'}
      </button>

      {disabled && (
        <p className="mono-small">
          No evidence indexed yet. Run ECHO on audio evidence and wait for indexing to finish.
        </p>
      )}

      {error && <p className={styles.error}>ERROR // {error}</p>}

      {answer && <p className={styles.answer}>{answer}</p>}
    </div>
  );
}
