import type { CaseFile, VeritasAnswer } from './types';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

export function audioUrl(caseId: string, evidenceId: string): string {
  return `${API_URL}/cases/${caseId}/evidence/${evidenceId}/audio`;
}

/**
 * Error carrying a machine-readable `code` when the backend provides one
 * (e.g. 'AI_UNAVAILABLE' when Gemini itself is overloaded, not our app).
 * Callers can branch on `.code` to show a friendlier message than the raw
 * error text.
 */
export class ApiError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    cache: 'no-store',
  });

  if (!res.ok) {
    let code: string | undefined;
    let message = `${init?.method ?? 'GET'} ${path} failed: ${res.status}`;
    try {
      const body = await res.json();
      if (body?.code) code = body.code;
      if (typeof body?.message === 'string') message = body.message;
    } catch {
      // body wasn't JSON - keep the generic message above
    }
    throw new ApiError(message, code);
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  listCases: () => request<CaseFile[]>('/cases'),
  getCase: (id: string) => request<CaseFile>(`/cases/${id}`),
  simulateCase: () => request<{ caseId: string; queued: boolean }>('/cases/simulate', { method: 'POST' }),
  regenerateCase: (id: string) =>
    request<{ caseId: string; queued: boolean }>(`/cases/${id}/regenerate`, { method: 'POST' }),
  runEcho: (caseId: string, evidenceId: string) =>
    request<{ queued: boolean; evidenceId: string }>(
      `/cases/${caseId}/evidence/${evidenceId}/echo`,
      { method: 'POST' },
    ),
  askVeritas: (caseId: string, question?: string) =>
    request<VeritasAnswer>(`/cases/${caseId}/veritas`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),
  accuse: (caseId: string, evidenceId: string) =>
    request<{ correct: boolean; finalAttempt: boolean; narrative: string }>(
      `/cases/${caseId}/accuse`,
      { method: 'POST', body: JSON.stringify({ evidenceId }) },
    ),
};
