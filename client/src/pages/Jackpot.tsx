import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { subscribe, onWsStatus, type WsStatus } from '../lib/ws';
import { api } from '../lib/api';
import { useStore } from '../store/useStore';
import { Icon } from '../components/Icons';
import type { JackpotSnapshot } from '@shared/types';

const FALLBACK_COLORS = ['#e8b923', '#19c964', '#3aa0ff', '#f0a52e', '#ff4d6a', '#4ade80', '#f4d168', '#a78bfa', '#22d3ee', '#fb7185'];

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) h = (h * 31 + input.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function colorFor(entry: { username: string; color?: string }, index: number): string {
  if (entry.color) return entry.color;
  return FALLBACK_COLORS[hashString(entry.username) % FALLBACK_COLORS.length] ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length];
}

function shortId(id: string): string {
  if (!id) return '—';
  return id.length > 10 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

function formatTimeLeft(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m > 0) return `${m}:${String(s).padStart(2, '0')}`;
  return `${s}s`;
}

function formatAmount(n: number): string {
  return Number(n).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function pct(value: number): string {
  return `${Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
}

type EntryView = { username: string; amount: number; chance: number; color: string };

type Phase = 'waiting' | 'counting' | 'drawing' | 'winner';

function derivePhase(snap: JackpotSnapshot): Phase {
  if (snap.state === 'drawing' && snap.winner) return 'winner';
  if (snap.state === 'drawing') return 'drawing';
  if (snap.state === 'counting') return 'counting';
  return 'waiting';
}

function useCountdown(endsAt: number | null, active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active || !endsAt) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [endsAt, active]);
  const ms = active && endsAt ? Math.max(0, endsAt - now) : 0;
  return ms;
}

const EMPTY: JackpotSnapshot = {
  roundId: '',
  state: 'open',
  hash: '',
  entries: [],
  pot: 0,
  history: [],
  endsAt: null,
  winner: null,
};

export default function Jackpot() {
  const { user, refreshUser, notify } = useStore();
  const [snap, setSnap] = useState<JackpotSnapshot>(EMPTY);
  const [amount, setAmount] = useState('100');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<WsStatus>('connecting');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState<string | null>(null);
  const prevRoundRef = useRef<string>('');
  const prevWinnerRef = useRef<string | null>(null);
  const countdownWindowRef = useRef<{ roundId: string; totalMs: number } | null>(null);

  useEffect(() => {
    let mounted = true;
    api.jackpotState().then((data) => {
      if (mounted) setSnap(data);
    }).catch(() => {
      /* WS hydration will follow */
    });
    const off = subscribe('jackpot', (frame) => {
      if (frame.type === 'state') {
        const data = frame.data as JackpotSnapshot;
        setSnap((prev) => {
          // Personal win detection: winner appears for a round we hadn't credited.
          const nextWinner = data.winner?.username ?? null;
          const isNewWin = !!data.winner && (prev.roundId !== data.roundId || prevWinnerRef.current !== nextWinner);
          if (isNewWin && data.winner && data.winner.username === user?.username) {
            notify(`You won the jackpot — ${formatAmount(data.winner.prize)} credits!`, 'success');
            void refreshUser();
          }
          prevRoundRef.current = data.roundId;
          prevWinnerRef.current = nextWinner;
          return data;
        });
      }
    });
    const offStatus = onWsStatus(setWsStatus);
    return () => {
      mounted = false;
      off();
      offStatus();
    };
  }, [user?.username, notify, refreshUser]);

  const phase = derivePhase(snap);
  const countdownActive = (phase === 'counting' || (phase === 'waiting' && !!snap.endsAt && snap.entries.length > 0)) && !!snap.endsAt;
  const msLeft = useCountdown(snap.endsAt, countdownActive);

  // Track a stable window for the progress bar (resets per round / when endsAt appears).
  useEffect(() => {
    if (!snap.endsAt || !snap.roundId) return;
    const current = countdownWindowRef.current;
    const remaining = Math.max(0, snap.endsAt - Date.now());
    if (!current || current.roundId !== snap.roundId || remaining > current.totalMs) {
      countdownWindowRef.current = { roundId: snap.roundId, totalMs: Math.max(remaining, 1) };
    }
  }, [snap.endsAt, snap.roundId]);

  const progress = useMemo(() => {
    if (!countdownActive || !snap.endsAt) return 0;
    const win = countdownWindowRef.current;
    const total = win && win.roundId === snap.roundId ? win.totalMs : 30000;
    return Math.max(0, Math.min(1, msLeft / total));
  }, [countdownActive, msLeft, snap.endsAt, snap.roundId]);

  const entries: EntryView[] = useMemo(() => {
    const pot = snap.pot || snap.entries.reduce((s, e) => s + e.amount, 0);
    return snap.entries.map((e, i) => {
      const raw = e as { username: string; amount: number; chance?: number; color?: string };
      const chance = typeof raw.chance === 'number' ? raw.chance : pot > 0 ? (raw.amount / pot) * 100 : 0;
      return { username: raw.username, amount: raw.amount, chance, color: colorFor(raw, i) };
    });
  }, [snap.entries, snap.pot]);

  const totalPot = snap.pot || entries.reduce((s, e) => s + e.amount, 0);
  const playerCount = entries.length;
  const totalEntries = entries.length;

  const myEntries = useMemo(() => entries.filter((e) => e.username === user?.username), [entries, user?.username]);
  const myAmount = myEntries.reduce((s, e) => s + e.amount, 0);
  const myChance = totalPot > 0 ? (myAmount / totalPot) * 100 : 0;

  const pie = useMemo(() => {
    if (!entries.length || totalPot <= 0) return 'conic-gradient(#1b2c52 0% 100%)';
    let acc = 0;
    const stops = entries.map((e) => {
      const start = (acc / totalPot) * 100;
      acc += e.amount;
      const end = (acc / totalPot) * 100;
      return `${e.color} ${start}% ${end}%`;
    });
    return `conic-gradient(${stops.join(', ')})`;
  }, [entries, totalPot]);

  const parsedAmount = Number(amount);
  const balance = Number(user?.balance ?? 0);
  const amountValid = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const insufficient = amountValid && parsedAmount > balance;
  const canJoin = phase !== 'drawing' && phase !== 'winner' && !submitting && amountValid && !insufficient;

  const validationMessage = !amountValid && amount !== ''
    ? 'Enter an amount greater than 0.'
    : insufficient
      ? 'Insufficient balance for this entry.'
      : null;

  const setAmountClamped = (value: number) => {
    setAmount(String(Math.max(0, Math.floor(value * 100) / 100)));
  };

  const onJoin = async () => {
    setError(null);
    if (!canJoin) return;
    setSubmitting(true);
    try {
      const next = await api.jackpotEnter(parsedAmount);
      setSnap(next);
      await refreshUser();
      notify(`Entered jackpot with ${formatAmount(parsedAmount)} credits`, 'info');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to enter jackpot';
      setError(msg);
      notify(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const copyText = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied((c) => (c === label ? null : c)), 1200);
    } catch {
      setCopied(null);
    }
  };

  const statusBadge = () => {
    if (phase === 'winner') {
      return <span className="chip bg-neon-gold/15 text-neon-gold ring-1 ring-neon-gold/30">Winner selected</span>;
    }
    if (phase === 'drawing') {
      return <span className="chip bg-neon-cyan/15 text-neon-cyan ring-1 ring-neon-cyan/30"><span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-neon-cyan" />Drawing</span>;
    }
    if (phase === 'counting') {
      return <span className="chip bg-neon-green/15 text-neon-green ring-1 ring-neon-green/30"><span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-neon-green" />Waiting for players</span>;
    }
    return <span className="chip bg-white/5 text-slate-300 ring-1 ring-white/10">Waiting for players</span>;
  };

  const centerContent = () => {
    if (phase === 'drawing') {
      return (
        <>
          <div className="text-xs uppercase tracking-[0.2em] text-slate-500">Status</div>
          <div className="mt-1 text-2xl font-black text-neon-cyan">Drawing…</div>
          <div className="mt-2 text-xs text-slate-400">Picking a provably fair winner</div>
        </>
      );
    }
    if (phase === 'winner' && snap.winner) {
      return (
        <>
          <div className="text-xs uppercase tracking-[0.2em] text-slate-500">Winner</div>
          <div className="mt-1 max-w-[140px] truncate text-lg font-extrabold text-neon-gold">{snap.winner.username}</div>
          <div className="mt-1 font-mono text-sm text-neon-green">+{formatAmount(snap.winner.prize)}</div>
        </>
      );
    }
    return (
      <>
        <div className="text-xs uppercase tracking-[0.2em] text-slate-500">Total Pot</div>
        <div className="mt-1 font-mono text-3xl font-black text-neon-gold">{formatAmount(totalPot)}</div>
        <div className="mt-2 text-xs text-slate-400">
          {countdownActive && snap.endsAt ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="text-slate-500">Drawing in</span>
              <span className="font-mono font-semibold text-white">{formatTimeLeft(msLeft)}</span>
            </span>
          ) : entries.length > 0 ? (
            <span className="text-neon-green">Waiting for more players</span>
          ) : (
            <span>Waiting for players</span>
          )}
        </div>
      </>
    );
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="flex items-center gap-2 text-2xl font-extrabold text-white">
              <Icon.Jackpot className="h-6 w-6 text-neon-gold" /> Jackpot
            </h1>
            {statusBadge()}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
            <span>Round <span className="font-mono text-slate-200">{shortId(snap.roundId)}</span></span>
            <span className="hidden text-white/10 sm:inline">|</span>
            <span className="inline-flex items-center gap-1.5">
              <span className={clsx('h-1.5 w-1.5 rounded-full', wsStatus === 'open' ? 'bg-neon-green' : wsStatus === 'connecting' ? 'bg-neon-gold animate-pulse' : 'bg-neon-red')} />
              {wsStatus === 'open' ? 'Live' : wsStatus === 'connecting' ? 'Connecting…' : 'Reconnecting…'}
            </span>
          </div>
        </div>

        <div className="panel flex items-center gap-4 px-4 py-3">
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Players</div>
            <div className="font-mono text-lg font-bold text-white">{playerCount}</div>
          </div>
          <div className="h-8 w-px bg-white/10" />
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Entries</div>
            <div className="font-mono text-lg font-bold text-white">{totalEntries}</div>
          </div>
          <div className="h-8 w-px bg-white/10" />
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Pot</div>
            <div className="font-mono text-lg font-bold text-neon-gold">{formatAmount(totalPot)}</div>
          </div>
        </div>
      </div>
      {snap.winner && (
        <div className={clsx(
          'panel gradient-border relative overflow-hidden p-4 sm:p-5',
          snap.winner.username === user?.username ? 'ring-1 ring-neon-gold/40' : ''
        )}>
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(600px_180px_at_10%_0%,rgba(232,185,35,0.18),transparent)]" />
          <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-neon-gold/15 text-neon-gold ring-1 ring-neon-gold/30">
                <Icon.Trophy className="h-6 w-6" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-neon-gold/80">Round winner</div>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className={clsx('text-xl font-extrabold', snap.winner.username === user?.username ? 'text-neon-gold' : 'text-white')}>
                    {snap.winner.username}
                    {snap.winner.username === user?.username && <span className="ml-2 rounded-md bg-neon-gold/20 px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-neon-gold">You</span>}
                  </span>
                  <span className="text-sm text-slate-400">won</span>
                  <span className="font-mono text-xl font-black text-neon-gold">{formatAmount(snap.winner.prize)}</span>
                  <span className="text-sm text-slate-400">credits</span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-3 text-xs">
              <div className="rounded-xl bg-black/20 px-3 py-2">
                <div className="text-slate-500">Winning chance</div>
                <div className="mt-0.5 font-mono font-semibold text-white">{pct(snap.winner.chance)}</div>
              </div>
              <div className="rounded-xl bg-black/20 px-3 py-2">
                <div className="text-slate-500">Round</div>
                <div className="mt-0.5 font-mono font-semibold text-white">{shortId(snap.roundId)}</div>
              </div>
              <div className="rounded-xl bg-black/20 px-3 py-2">
                <div className="text-slate-500">Pot</div>
                <div className="mt-0.5 font-mono font-semibold text-neon-gold">{formatAmount(totalPot)}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="space-y-6">
          <div className="panel p-5 sm:p-6">
            <div className="grid gap-6 lg:grid-cols-[auto_1fr] lg:items-center">
              <div className="mx-auto flex flex-col items-center">
                <div className="relative grid h-64 w-64 place-items-center rounded-full p-3 sm:h-72 sm:w-72" style={{ background: pie }}>
                  <div className="absolute inset-0 rounded-full ring-1 ring-white/10" />
                  <div className="relative grid h-full w-full place-items-center rounded-full bg-ink-900/95 text-center shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]">
                    <div className="px-6">
                      {centerContent()}
                    </div>
                  </div>
                  {countdownActive && (
                    <svg className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 100 100" aria-hidden>
                      <circle cx="50" cy="50" r="48.5" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1.5" />
                      <circle
                        cx="50" cy="50" r="48.5" fill="none"
                        stroke="url(#jackpot-progress)"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeDasharray={`${2 * Math.PI * 48.5}`}
                        strokeDashoffset={`${2 * Math.PI * 48.5 * (1 - progress)}`}
                        style={{ transition: 'stroke-dashoffset 200ms linear' }}
                      />
                      <defs>
                        <linearGradient id="jackpot-progress" x1="0%" y1="0%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#e8b923" />
                          <stop offset="100%" stopColor="#19c964" />
                        </linearGradient>
                      </defs>
                    </svg>
                  )}
                </div>
                <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-neon-gold" />Pot value</span>
                  <span className="text-white/10">•</span>
                  <span>{entries.length ? 'Slices sized by entry amount' : 'No entries yet'}</span>
                </div>
              </div>

              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl border border-white/5 bg-ink-800/60 p-4">
                    <div className="text-[11px] uppercase tracking-wide text-slate-500">Current pot</div>
                    <div className="mt-1 font-mono text-2xl font-black text-neon-gold">{formatAmount(totalPot)}</div>
                    <div className="mt-1 text-xs text-slate-500">credits in the round</div>
                  </div>
                  <div className="rounded-2xl border border-white/5 bg-ink-800/60 p-4">
                    <div className="text-[11px] uppercase tracking-wide text-slate-500">Players</div>
                    <div className="mt-1 font-mono text-2xl font-black text-white">{playerCount}</div>
                    <div className="mt-1 text-xs text-slate-500">unique entrants</div>
                  </div>
                  <div className="rounded-2xl border border-white/5 bg-ink-800/60 p-4">
                    <div className="text-[11px] uppercase tracking-wide text-slate-500">Your chance</div>
                    <div className="mt-1 font-mono text-2xl font-black text-neon-green">{myAmount > 0 ? pct(myChance) : '0%'}</div>
                    <div className="mt-1 text-xs text-slate-500">{myAmount > 0 ? `${formatAmount(myAmount)} credits entered` : 'No entry yet'}</div>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/5 bg-ink-800/40 p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-white">Pot distribution</div>
                      <div className="text-xs text-slate-500">Each slice is proportional to a player's total entry.</div>
                    </div>
                    {countdownActive && snap.endsAt && (
                      <div className="text-right">
                        <div className="text-[11px] uppercase tracking-wide text-slate-500">Countdown</div>
                        <div className="font-mono text-lg font-bold text-white">{formatTimeLeft(msLeft)}</div>
                      </div>
                    )}
                  </div>

                  {entries.length > 0 ? (
                    <div className="space-y-2">
                      {entries.slice(0, 5).map((e) => (
                        <div key={e.username} className="flex items-center gap-3 text-xs">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: e.color }} />
                          <span className={clsx('w-28 truncate', e.username === user?.username ? 'font-semibold text-neon-gold' : 'text-slate-300')}>
                            {e.username}{e.username === user?.username ? ' (you)' : ''}
                          </span>
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/5">
                            <div className="h-full rounded-full" style={{ width: `${Math.max(1.5, e.chance)}%`, background: e.color }} />
                          </div>
                          <span className="w-14 text-right font-mono text-slate-400">{pct(e.chance)}</span>
                        </div>
                      ))}
                      {entries.length > 5 && (
                        <div className="pt-1 text-[11px] text-slate-500">+{entries.length - 5} more players in the full entries list</div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 rounded-xl border border-dashed border-white/10 bg-ink-900/40 px-4 py-5 text-sm text-slate-400">
                      <div className="grid h-10 w-10 place-items-center rounded-full bg-white/5 text-slate-500">
                        <Icon.Jackpot className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="font-medium text-slate-300">The pot is empty</div>
                        <div className="text-xs text-slate-500">Be the first to enter. The round countdown starts when the first entry lands.</div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
          <div className="panel p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">Entries</h2>
                <p className="text-xs text-slate-500">Live round participants and their win chance.</p>
              </div>
              <span className="chip bg-ink-800 text-slate-300">{totalEntries} total</span>
            </div>

            <div className="overflow-hidden rounded-xl border border-white/5">
              <div className="grid grid-cols-[minmax(0,1fr)_100px_90px] gap-3 bg-white/[0.03] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:grid-cols-[minmax(0,1fr)_120px_100px]">
                <div>Player</div>
                <div className="text-right">Amount</div>
                <div className="text-right">Chance</div>
              </div>
              <div className="max-h-[340px] overflow-y-auto">
                {entries.length > 0 ? (
                  entries.map((e, i) => {
                    const isMe = e.username === user?.username;
                    return (
                      <div
                        key={`${e.username}-${i}`}
                        className={clsx(
                          'grid grid-cols-[minmax(0,1fr)_100px_90px] items-center gap-3 px-4 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_120px_100px]',
                          i !== entries.length - 1 && 'border-b border-white/5',
                          isMe ? 'bg-neon-gold/[0.07]' : 'bg-transparent'
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: e.color }} />
                          <span className={clsx('truncate', isMe ? 'font-semibold text-neon-gold' : 'text-slate-200')}>
                            {e.username}
                          </span>
                          {isMe && <span className="rounded bg-neon-gold/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-neon-gold">You</span>}
                        </div>
                        <div className="text-right font-mono text-slate-200">{formatAmount(e.amount)}</div>
                        <div className="text-right font-mono text-xs text-slate-400">{pct(e.chance)}</div>
                      </div>
                    );
                  })
                ) : (
                  <div className="px-4 py-10 text-center">
                    <div className="text-sm font-medium text-slate-300">No entries yet</div>
                    <div className="mt-1 text-xs text-slate-500">Entries appear here in real time as players join the round.</div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="panel p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">Join the round</h2>
                <p className="text-xs text-slate-500">Your win chance is proportional to your entry.</p>
              </div>
              <div className="text-right">
                <div className="text-[11px] uppercase tracking-wide text-slate-500">Balance</div>
                <div className="font-mono text-sm font-semibold text-neon-green">{formatAmount(balance)}</div>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-400">Entry amount</label>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={amount}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => { setAmount(e.target.value); setError(null); }}
                    className={clsx(
                      'w-full rounded-xl border bg-ink-800 px-3 py-3 pr-16 font-mono text-white outline-none transition-colors',
                      validationMessage || error ? 'border-neon-red/50 focus:border-neon-red/70' : 'border-white/5 focus:border-neon-gold/50'
                    )}
                    placeholder="0.00"
                    inputMode="decimal"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">CR</span>
                </div>
                {(validationMessage || error) && (
                  <p className="mt-2 text-xs text-neon-red">{error || validationMessage}</p>
                )}
              </div>

              <div className="grid grid-cols-4 gap-2">
                {[10, 50, 100, 500].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => { setAmount(String(v)); setError(null); }}
                    className={clsx(
                      'rounded-xl border px-2 py-2 text-xs font-semibold transition-colors',
                      Number(amount) === v ? 'border-neon-gold/40 bg-neon-gold/10 text-neon-gold' : 'border-white/5 bg-ink-800 text-slate-300 hover:bg-ink-750 hover:text-white'
                    )}
                  >
                    {v}
                  </button>
                ))}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setAmountClamped((Number(amount) || 0) / 2); setError(null); }}
                  className="btn-ghost flex-1 py-2 text-xs"
                >
                  ½ Half
                </button>
                <button
                  type="button"
                  onClick={() => { setAmountClamped((Number(amount) || 0) * 2); setError(null); }}
                  className="btn-ghost flex-1 py-2 text-xs"
                >
                  2× Double
                </button>
                <button
                  type="button"
                  onClick={() => { setAmount(String(Math.floor(balance * 100) / 100)); setError(null); }}
                  className="btn-ghost flex-1 py-2 text-xs"
                >
                  Max
                </button>
              </div>

              <button
                type="button"
                onClick={onJoin}
                disabled={!canJoin}
                className={clsx('btn-primary w-full py-3.5 text-base', !canJoin && 'cursor-not-allowed')}
              >
                {submitting ? 'Joining…' : phase === 'drawing' || phase === 'winner' ? 'Drawing in progress…' : 'Join Jackpot'}
              </button>

              <div className="flex items-start gap-2 rounded-xl bg-ink-800/70 px-3 py-2.5 text-[11px] leading-relaxed text-slate-400">
                <Icon.Shield className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neon-green" />
                <p>
                  <span className="font-semibold text-slate-300">5% house rake</span> is applied to the pot at draw. Winner is selected
                  proportionally to entry size using a provably fair server-seed hash.
                </p>
              </div>
            </div>
          </div>
          <div className="panel p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">Your position</h2>
                <p className="text-xs text-slate-500">Your total stake in the current round.</p>
              </div>
              {myAmount > 0 && <span className="chip bg-neon-green/10 text-neon-green ring-1 ring-neon-green/20">Entered</span>}
            </div>

            {myAmount > 0 ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-white/5 bg-ink-800/60 p-3">
                    <div className="text-[11px] uppercase tracking-wide text-slate-500">Your entry</div>
                    <div className="mt-1 font-mono text-xl font-bold text-white">{formatAmount(myAmount)}</div>
                  </div>
                  <div className="rounded-xl border border-white/5 bg-ink-800/60 p-3">
                    <div className="text-[11px] uppercase tracking-wide text-slate-500">Win chance</div>
                    <div className="mt-1 font-mono text-xl font-bold text-neon-green">{pct(myChance)}</div>
                  </div>
                </div>
                <div className="rounded-xl bg-white/[0.03] px-3 py-2.5 text-xs text-slate-400">
                  Potential payout if you win now: <span className="font-mono font-semibold text-neon-gold">{formatAmount(totalPot * 0.95)}</span>
                  <span className="text-slate-500"> (after 5% rake)</span>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-white/10 bg-ink-800/30 px-4 py-6 text-center">
                <div className="text-sm font-medium text-slate-300">You haven't entered this round</div>
                <div className="mt-1 text-xs text-slate-500">Join above to claim a share of the pot.</div>
              </div>
            )}
          </div>

          <div className="panel p-5">
            <div className="mb-4">
              <h2 className="text-base font-bold text-white">Round fairness</h2>
              <p className="text-xs text-slate-500">The server commits to a hash before entries close.</p>
            </div>
            <div className="space-y-3">
              <div className="rounded-xl border border-white/5 bg-ink-800/60 p-3">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-[11px] uppercase tracking-wide text-slate-500">Current round hash</span>
                  <button
                    type="button"
                    onClick={() => snap.hash && copyText('round-hash', snap.hash)}
                    disabled={!snap.hash}
                    className="text-[11px] font-semibold text-neon-gold hover:text-neon-violet disabled:opacity-40"
                  >
                    {copied === 'round-hash' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="break-all font-mono text-[11px] leading-relaxed text-slate-300">
                  {snap.hash || '—'}
                </div>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2 text-xs">
                <span className="text-slate-500">Round ID</span>
                <span className="font-mono text-slate-300">{snap.roundId || '—'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="panel p-5">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-white">Recent winners</h2>
            <p className="text-xs text-slate-500">Completed rounds with provably fair reveal data.</p>
          </div>
          <span className="text-xs text-slate-500">{snap.history?.length ?? 0} recent rounds</span>
        </div>

        {snap.history && snap.history.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-semibold">Round</th>
                  <th className="px-3 py-2 font-semibold">Winner</th>
                  <th className="px-3 py-2 font-semibold text-right">Prize</th>
                  <th className="px-3 py-2 font-semibold text-right">Chance</th>
                  <th className="px-3 py-2 font-semibold">Fairness</th>
                </tr>
              </thead>
              <tbody>
                {snap.history.map((h, i) => {
                  const row = h as { roundId: string; winner: string; prize: number; chance?: number; pot?: number; serverSeed?: string; hash?: string };
                  const key = `${row.roundId}-${i}`;
                  const isOpen = !!expanded[key];
                  const isMe = row.winner === user?.username;
                  return (
                    <tr key={key} className="border-b border-white/5 align-top last:border-0">
                      <td className="px-3 py-3 font-mono text-xs text-slate-300">{shortId(row.roundId)}</td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <span className={clsx('font-medium', isMe ? 'text-neon-gold' : 'text-slate-200')}>{row.winner}</span>
                          {isMe && <span className="rounded bg-neon-gold/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-neon-gold">You</span>}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-semibold text-neon-gold">{formatAmount(row.prize)}</td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-slate-300">
                        {typeof row.chance === 'number' ? pct(row.chance) : '—'}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setExpanded((prev) => ({ ...prev, [key]: !prev[key] }))}
                            className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-white/[0.06] hover:text-white"
                          >
                            {isOpen ? 'Hide' : 'Reveal seed & hash'}
                          </button>
                          {row.serverSeed && (
                            <button
                              type="button"
                              onClick={() => copyText(`${key}-seed`, row.serverSeed!)}
                              className="text-[11px] font-semibold text-slate-400 hover:text-neon-gold"
                            >
                              {copied === `${key}-seed` ? 'Seed copied' : 'Copy seed'}
                            </button>
                          )}
                          {row.hash && (
                            <button
                              type="button"
                              onClick={() => copyText(`${key}-hash`, row.hash!)}
                              className="text-[11px] font-semibold text-slate-400 hover:text-neon-gold"
                            >
                              {copied === `${key}-hash` ? 'Hash copied' : 'Copy hash'}
                            </button>
                          )}
                        </div>
                        {isOpen && (
                          <div className="mt-2 space-y-2 rounded-xl bg-ink-800/70 p-3 text-[11px]">
                            <div>
                              <div className="mb-0.5 text-slate-500">Server seed</div>
                              <div className="break-all font-mono text-slate-300">{row.serverSeed || 'Not provided by server'}</div>
                            </div>
                            <div>
                              <div className="mb-0.5 text-slate-500">Hash</div>
                              <div className="break-all font-mono text-slate-300">{row.hash || 'Not provided by server'}</div>
                            </div>
                            {typeof row.pot === 'number' && (
                              <div>
                                <div className="mb-0.5 text-slate-500">Total pot</div>
                                <div className="font-mono text-slate-300">{formatAmount(row.pot)} credits</div>
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-white/10 bg-ink-800/30 px-4 py-10 text-center">
            <div className="text-sm font-medium text-slate-300">No draws yet</div>
            <div className="mt-1 text-xs text-slate-500">Completed jackpot rounds and their fairness data will appear here.</div>
          </div>
        )}
      </div>
    </div>
  );
}
