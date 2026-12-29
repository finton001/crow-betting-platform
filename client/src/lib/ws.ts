import type { WsFrame } from '@shared/types';

// Minimal reconnecting WebSocket with channel subscriptions.
type Listener = (frame: WsFrame) => void;
export type WsStatus = 'connecting' | 'open' | 'closed';
type StatusListener = (status: WsStatus) => void;

const listeners = new Map<string, Set<Listener>>();
const statusListeners = new Set<StatusListener>();
let socket: WebSocket | null = null;
const subscribed = new Set<string>();
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let wsStatus: WsStatus = 'closed';

function setStatus(next: WsStatus): void {
  wsStatus = next;
  statusListeners.forEach((fn) => fn(wsStatus));
}

export function getWsStatus(): WsStatus {
  return wsStatus;
}

export function onWsStatus(fn: StatusListener): () => void {
  statusListeners.add(fn);
  fn(wsStatus);
  return () => {
    statusListeners.delete(fn);
  };
}

function connect(): void {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  setStatus('connecting');
  socket = new WebSocket(`${proto}://${location.host}/ws`);

  socket.onopen = () => {
    setStatus('open');
    subscribed.forEach((ch) => socket?.send(JSON.stringify({ type: 'subscribe', channel: ch })));
  };
  socket.onmessage = (e: MessageEvent) => {
    let frame: WsFrame;
    try {
      frame = JSON.parse(e.data);
    } catch {
      return;
    }
    const subs = listeners.get(frame.channel);
    if (subs) subs.forEach((fn) => fn(frame));
  };
  socket.onclose = () => {
    setStatus('closed');
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, 1500);
  };
  socket.onerror = () => socket?.close();
}

export function subscribe(channel: string, fn: Listener): () => void {
  if (!socket) connect();
  if (!listeners.has(channel)) listeners.set(channel, new Set());
  listeners.get(channel)!.add(fn);

  if (!subscribed.has(channel)) {
    subscribed.add(channel);
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'subscribe', channel }));
    }
  }
  return () => {
    listeners.get(channel)?.delete(fn);
  };
}
