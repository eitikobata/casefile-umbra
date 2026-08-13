'use client';

import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { CaseSocketEvent } from './types';

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:3000';

/**
 * Subscribes to `case:${caseId}` on the backend socket and returns the latest
 * events received. The caller decides what to do with each event (refetch the
 * case, update a specific evidence card, etc).
 */
export function useCaseSocket(caseId: string | null, onEvent: (event: CaseSocketEvent) => void) {
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!caseId) return;

    const socket = io(SOCKET_URL, { transports: ['websocket'] });
    socketRef.current = socket;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on(`case:${caseId}`, (event: CaseSocketEvent) => onEventRef.current(event));

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [caseId]);

  return { connected };
}
