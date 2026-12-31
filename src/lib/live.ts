import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { API_URL } from './api';

/**
 * Keeps order screens live: listens to the API's order stream for the branch and refreshes order lists,
 * today's numbers and the overview when anything changes. The browser sends the session cookie itself
 * (withCredentials) and reconnects on its own if the connection drops.
 */
export function useLiveOrders(branchId: string) {
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!branchId || typeof EventSource === 'undefined') return;
    const es = new EventSource(`${API_URL}/v1/branches/${branchId}/orders/stream`, { withCredentials: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      // Several changes in a burst cause one refresh.
      clearTimeout(timer);
      timer = setTimeout(() => {
        void qc.invalidateQueries({ queryKey: ['orders', branchId] });
        void qc.invalidateQueries({ queryKey: ['history', branchId] });
        void qc.invalidateQueries({ queryKey: ['today', branchId] });
        void qc.invalidateQueries({ queryKey: ['overview'] });
        void qc.invalidateQueries({ queryKey: ['dispatch', branchId] });
      }, 300);
    };
    es.addEventListener('order', refresh);
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    return () => {
      clearTimeout(timer);
      es.close();
      setConnected(false);
    };
  }, [branchId, qc]);
  return connected;
}

/** Codes scanned with this person's phone (Caffido app, same account) while Point of sale is open here. */
export function usePhoneScans(branchId: string, onCode: (code: string) => void) {
  const latest = useRef(onCode);
  useEffect(() => {
    latest.current = onCode;
  });
  useEffect(() => {
    if (!branchId || typeof EventSource === 'undefined') return;
    const es = new EventSource(`${API_URL}/v1/pos/scans/stream?branchId=${branchId}`, { withCredentials: true });
    es.addEventListener('scan', (e: MessageEvent<string>) => {
      try {
        const { code } = JSON.parse(e.data) as { code?: unknown };
        if (typeof code === 'string') latest.current(code);
      } catch {
        /* not a scan */
      }
    });
    return () => es.close();
  }, [branchId]);
}
