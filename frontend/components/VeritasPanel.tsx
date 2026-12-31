'use client';

import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api, ApiError } from '@/lib/api';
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
  const [aiUnavailable, setAiUnavailable] = useState(false);

  async function handleAsk() {
    setLoading(true);
    setError(null);
    setAiUnavailable(false);
    try {
      const result = await api.askVeritas(caseId, question.trim() || undefined);
      setAnswer(result.answer);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'AI_UNAVAILABLE') {
        setAiUnavailable(true);
      } else {
        setError((err as Error).message);
      }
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
        {loading ? 'Cross-referencing…' : error || aiUnavailable ? 'Retry Query' : 'Query VERITAS'}
      </button>

      {disabled && (
        <p className="mono-small">
          No evidence indexed yet. Run ECHO on audio evidence and wait for indexing to finish.
        </p>
      )}

      {aiUnavailable && (
        <p className={styles.notice}>
          VERITAS network is overloaded right now — this isn't an app error, the AI service itself
          is temporarily unavailable. Try again in a moment.
        </p>
      )}

      {error && <p className={styles.error}>ERROR // {error}</p>}

      {answer && (
        // VERITAS answers in markdown (headings, lists, tables); render it instead of showing the raw syntax.
        <div className={styles.answer}>
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{answer}</ReactMarkdown>
        </div>
      )}
    </div>
  );
}
