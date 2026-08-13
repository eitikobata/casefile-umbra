import type { CaseFile, VeritasAnswer } from './types';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

export function audioUrl(caseId: string, evidenceId: string): string {
  return `${API_URL}/cases/${caseId}/evidence/${evidenceId}/audio`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    cache: 'no-store',
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`${init?.method ?? 'GET'} ${path} failed: ${res.status} ${body}`);
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  listCases: () => request<CaseFile[]>('/cases'),
  getCase: (id: string) => request<CaseFile>(`/cases/${id}`),
  simulateCase: () => request<{ caseId: string; queued: boolean }>('/cases/simulate', { method: 'POST' }),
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
};
