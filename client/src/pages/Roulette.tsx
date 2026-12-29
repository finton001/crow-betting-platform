import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { subscribe } from '../lib/ws';
import { api } from '../lib/api';
import { useStore } from '../store/useStore';
import { Icon } from '../components/Icons';
import type { RouletteSnapshot, RouletteSlot } from '@shared/types';
import RouletteWheel from '../components/roulette/RouletteWheel';
import BetZone from '../components/roulette/BetZone';
import { COLOR_META, SLOT_HEX } from '../components/roulette/constants';
import { clamp, formatAmount, shortId } from '../components/roulette/utils';

const CHIPS = [10, 25, 50, 100, 500] as const;

const FALLBACK_SLOTS: RouletteSlot[] = [
  { n: 0, color: 'green', payout: 14 },
  { n: 1, color: 'red', payout: 2 },
  { n: 2, color: 'black', payout: 2 },
  { n: 3, color: 'red', payout: 2 },
  { n: 4, color: 'black', payout: 2 },
  { n: 5, color: 'red', payout: 2 },
  { n: 6, color: 'black', payout: 2 },
  { n: 7, color: 'red', payout: 2 },
  { n: 8, color: 'black', payout: 2 },
  { n: 9, color: 'red', payout: 2 },
  { n: 10, color: 'black', payout: 2 },
  { n: 11, color: 'red', payout: 2 },
  { n: 12, color: 'black', payout: 2 },
  { n: 13, color: 'red', payout: 2 },
  { n: 14, color: 'black', payout: 2 },
];

const EMPTY: RouletteSnapshot = {
  state: 'betting',
  roundId: '',
  hash: '',
  slots: FALLBACK_SLOTS,
  bets: [],
  result: null,
  history: [],
  endsAt: null,
};

function useCountdown(endsAt: number | null, active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active || !endsAt) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [active, endsAt]);
  return active && endsAt ? Math.max(0, endsAt - now) : 0;
}

function formatCountdown(ms: number): string {
  const total = ms / 1000;
  if (total >= 10) return `${Math.ceil(total)}s`;
  return `${total.toFixed(1)}s`;
}

function normalizeSnap(data: RouletteSnapshot): RouletteSnapshot {
  return {
    ...data,
    slots: data.slots && data.slots.length ? data.slots : FALLBACK_SLOTS,
    bets: Array.isArray(data.bets) ? data.bets : [],
    history: Array.isArray(data.history) ? data.history : [],
    result: data.result ?? null,
    endsAt: data.endsAt ?? null,
  };
}

export default function Roulette() {
  const { user, refreshUser, notify } = useStore();
  const [snap, setSnap] = useState<RouletteSnapshot>(EMPTY);
  const [amount, setAmount] = useState<number>(25);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const lastWinKey = useRef<string>('');

  useEffect(() => {
    let mounted = true;
    api
      .rouletteState()
      .then((data) => {
        if (mounted) setSnap(normalizeSnap(data));
      })
      .catch(() => {
        /* WS will hydrate */
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const off = subscribe('roulette', (frame) => {
      if (frame.type === 'state') {
        setSnap(normalizeSnap(frame.data as RouletteSnapshot));
      } else if (frame.type === 'win') {
        const data = frame.data as { username?: string; color?: string; payout?: number; roundId?: string };
        const key = `${data.roundId ?? ''}:${data.username ?? ''}:${data.color ?? ''}:${data.payout ?? ''}`;
        if (data.username && data.username === user?.username && key !== lastWinKey.current) {
          lastWinKey.current = key;
          const payout = Number(data.payout || 0);
          notify(`Roulette win on ${data.color} — +${formatAmount(payout)}`, 'success');
          void refreshUser();
        }
      }
    });
    return off;
  }, [user?.username, notify, refreshUser]);

  const betting = snap.state === 'betting';
  const spinning = snap.state === 'spinning';
  const ended = snap.state === 'ended';
  const msLeft = useCountdown(snap.endsAt, betting);

  const balance = Number(user?.balance ?? 0);

  const totals = useMemo(() => {
    const byColor: Record<RouletteSlot['color'], { total: number; players: number; mine: number }> = {
      red: { total: 0, players: 0, mine: 0 },
      green: { total: 0, players: 0, mine: 0 },
      black: { total: 0, players: 0, mine: 0 },
    };
    for (const b of snap.bets) {
      const c = b.color as RouletteSlot['color'];
      if (!byColor[c]) continue;
      byColor[c].total += Number(b.amount) || 0;
      byColor[c].players += 1;
      if (user?.username && b.username === user.username) byColor[c].mine += Number(b.amount) || 0;
    }
    return byColor;
  }, [snap.bets, user?.username]);

  const sortedBets = useMemo(() => {
    return [...snap.bets].sort((a, b) => Number(b.amount) - Number(a.amount) || a.username.localeCompare(b.username));
  }, [snap.bets]);

  const history = useMemo(() => {
    return [...(snap.history || [])].slice().reverse().slice(0, 24);
  }, [snap.history]);

  const distribution = useMemo(() => {
    const counts = { red: 0, black: 0, green: 0 };
    for (const h of snap.history || []) {
      if (h.color === 'red' || h.color === 'black' || h.color === 'green') counts[h.color] += 1;
    }
    const total = counts.red + counts.black + counts.green;
    return { ...counts, total };
  }, [snap.history]);

  const setAmountSafe = (next: number) => {
    if (!Number.isFinite(next)) return;
    setAmount(clamp(Math.floor(next * 100) / 100, 0, 1_000_000));
  };

  const placeBet = async (color: RouletteSlot['color']) => {
    const wager = Number(amount);
    if (!betting) return;
    if (!Number.isFinite(wager) || wager <= 0) {
      notify('Enter a valid bet amount.', 'error');
      return;
    }
    if (wager > balance) {
      notify('Insufficient balance for that bet.', 'error');
      return;
    }
    setSubmitting(color);
    try {
      const next = await api.rouletteBet(color, wager);
      setSnap(normalizeSnap(next));
      await refreshUser();
      notify(`Bet ${formatAmount(wager)} on ${COLOR_META[color].label}`, 'info');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Bet failed', 'error');
    } finally {
      setSubmitting(null);
    }
  };

  const copyHash = async () => {
    const hash = snap.hash;
    if (!hash) return;
    try {
      await navigator.clipboard.writeText(hash);
      setCopied('hash');
      setTimeout(() => setCopied((c) => (c === 'hash' ? null : c)), 1200);
    } catch {
      notify('Could not copy hash.', 'error');
    }
  };

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1200);
    } catch {
      /* ignore */
    }
  };

  const result = snap.result;
  const stateLabel = betting ? 'Betting' : spinning ? 'Spinning' : 'Ended';
  const stateTone = betting
    ? 'bg-neon-green/15 text-neon-green ring-1 ring-neon-green/30'
    : spinning
      ? 'bg-neon-gold/15 text-neon-gold ring-1 ring-neon-gold/30'
      : 'bg-neon-cyan/15 text-neon-cyan ring-1 ring-neon-cyan/30';

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="flex items-center gap-2 text-2xl font-extrabold text-white">
              <Icon.Roulette className="h-6 w-6 text-neon-green" /> X-Roulette
            </h1>
            <span className={clsx('chip', stateTone)}>
              <span className={clsx('inline-block h-1.5 w-1.5 rounded-full', betting ? 'bg-neon-green animate-pulse' : spinning ? 'bg-neon-gold animate-pulse' : 'bg-neon-cyan')} />
              {stateLabel}
            </span>
            <span className="chip bg-ink-800 text-slate-400">15 slots</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
            <span>
              Round <span className="font-mono text-slate-200">{shortId(snap.roundId)}</span>
            </span>
            <span className="hidden text-white/10 sm:inline">|</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-slate-500">Countdown</span>
              <span className={clsx('font-mono font-semibold', betting ? 'text-white' : 'text-slate-500')}>
                {betting ? (snap.endsAt ? formatCountdown(msLeft) : '—') : stateLabel === 'Spinning' ? 'Locked' : 'Round over'}
              </span>
            </span>
          </div>
        </div>

        <div className="panel flex items-center gap-4 px-4 py-3">
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Bets</div>
            <div className="font-mono text-lg font-bold text-white">{snap.bets.length}</div>
          </div>
          <div className="h-8 w-px bg-white/10" />
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Total wagered</div>
            <div className="font-mono text-lg font-bold text-neon-gold">{formatAmount(totals.red.total + totals.green.total + totals.black.total)}</div>
          </div>
          <div className="h-8 w-px bg-white/10" />
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Balance</div>
            <div className="font-mono text-lg font-bold text-neon-green">{formatAmount(balance)}</div>
          </div>
        </div>
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <div className="space-y-6">
          <div className="panel p-5 sm:p-6">
            <div className="grid gap-6 lg:grid-cols-[auto_1fr] lg:items-start">
              <RouletteWheel slots={snap.slots} result={result} state={snap.state} />

              <div className="space-y-4">
                <div className="rounded-2xl border border-white/5 bg-ink-800/50 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[11px] uppercase tracking-wide text-slate-500">Current result</div>
                      {result ? (
                        <div className="mt-2 flex items-center gap-3">
                          <div className={clsx('grid h-14 w-14 place-items-center rounded-2xl border text-2xl font-black text-white shadow-lg', COLOR_META[result.color].soft)} style={{ boxShadow: `0 0 0 1px rgba(255,255,255,0.04), 0 10px 30px ${SLOT_HEX[result.color]}33` }}>
                            {result.n}
                          </div>
                          <div>
                            <div className={clsx('text-lg font-extrabold', COLOR_META[result.color].text)}>{COLOR_META[result.color].label}</div>
                            <div className="text-xs text-slate-400">Pays {COLOR_META[result.color].payout} on {COLOR_META[result.color].label.toLowerCase()} bets</div>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-2">
                          <div className="text-lg font-bold text-white">{spinning ? 'Wheel is spinning…' : 'Waiting for bets'}</div>
                          <div className="text-xs text-slate-500">{betting ? 'Place a bet before the countdown ends.' : 'The next result will land here.'}</div>
                        </div>
                      )}
                    </div>
                    <div className="rounded-xl bg-black/20 px-3 py-2 text-right">
                      <div className="text-[11px] uppercase tracking-wide text-slate-500">Round state</div>
                      <div className={clsx('mt-0.5 font-semibold', betting ? 'text-neon-green' : spinning ? 'text-neon-gold' : 'text-neon-cyan')}>{stateLabel}</div>
                    </div>
                  </div>

                  {betting && (
                    <div className="mt-4">
                      <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-500">
                        <span>Betting window</span>
                        <span className="font-mono text-slate-300">{snap.endsAt ? formatCountdown(msLeft) : '—'}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-neon-green to-neon-gold transition-[width] duration-100 linear"
                          style={{ width: `${snap.endsAt ? clamp((msLeft / 12000) * 100, 0, 100) : 0}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  {(['red', 'green', 'black'] as const).map((c) => (
                    <div key={c} className="rounded-2xl border border-white/5 bg-ink-800/40 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`inline-flex items-center gap-2 text-sm font-bold ${COLOR_META[c].text}`}>
                          <span className={`h-2 w-2 rounded-full ${COLOR_META[c].bg}`} />
                          {COLOR_META[c].label}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">{COLOR_META[c].payout}</span>
                      </div>
                      <div className="mt-2 font-mono text-lg font-bold text-white">{formatAmount(totals[c].total)}</div>
                      <div className="mt-1 text-[11px] text-slate-500">{totals[c].players} bet{totals[c].players === 1 ? '' : 's'}{totals[c].mine > 0 ? ` • you ${formatAmount(totals[c].mine)}` : ''}</div>
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl border border-white/5 bg-ink-800/30 p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-white">Recent results</div>
                      <div className="text-xs text-slate-500">Last {history.length || 0} rounds</div>
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="rounded-md bg-neon-red/10 px-2 py-1 font-semibold text-neon-red">R {distribution.red}</span>
                      <span className="rounded-md bg-neon-green/10 px-2 py-1 font-semibold text-neon-green">G {distribution.green}</span>
                      <span className="rounded-md bg-white/5 px-2 py-1 font-semibold text-slate-300">B {distribution.black}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {history.length ? (
                      history.map((h, i) => (
                        <div
                          key={`${h.roundId}-${i}`}
                          className={clsx(
                            'grid h-9 w-9 place-items-center rounded-lg border font-mono text-xs font-extrabold text-white',
                            COLOR_META[h.color].soft,
                            i === 0 && 'ring-2 ring-neon-gold/40'
                          )}
                          title={`Round ${h.roundId} • ${h.color} ${h.n}`}
                        >
                          {h.n}
                        </div>
                      ))
                    ) : (
                      <div className="text-sm text-slate-500">No completed rounds yet.</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="panel p-5">
            <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-base font-bold text-white">Place a bet</h2>
                <p className="text-xs text-slate-500">Pick a chip or enter an amount, then choose a color.</p>
              </div>
              <div className="text-right">
                <div className="text-[11px] uppercase tracking-wide text-slate-500">Selected amount</div>
                <div className="font-mono text-lg font-bold text-white">{formatAmount(Number(amount) || 0)}</div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {CHIPS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setAmountSafe(v)}
                    className={clsx(
                      'rounded-xl border px-3 py-2 font-mono text-sm font-semibold transition-colors',
                      Number(amount) === v
                        ? 'border-neon-gold/40 bg-neon-gold/10 text-neon-gold'
                        : 'border-white/5 bg-ink-800 text-slate-300 hover:bg-ink-750 hover:text-white'
                    )}
                  >
                    {v}
                  </button>
                ))}
                <div className="ml-auto flex items-center gap-2">
                  <button type="button" onClick={() => setAmountSafe(Math.floor((Number(amount) || 0) / 2))} className="btn-ghost px-3 py-2 text-xs">½</button>
                  <button type="button" onClick={() => setAmountSafe((Number(amount) || 0) * 2)} className="btn-ghost px-3 py-2 text-xs">2×</button>
                  <button type="button" onClick={() => setAmountSafe(Math.floor(balance * 100) / 100)} className="btn-ghost px-3 py-2 text-xs">Max</button>
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <label className="text-xs font-medium text-slate-400 sm:w-28">Bet amount</label>
                <div className="relative flex-1">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={amount}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAmountSafe(Number(e.target.value))}
                    disabled={!betting || submitting !== null}
                    className="w-full rounded-xl border border-white/5 bg-ink-800 px-3 py-3 pr-16 font-mono text-white outline-none transition-colors focus:border-neon-gold/50 disabled:cursor-not-allowed disabled:opacity-60"
                    placeholder="Amount"
                    inputMode="decimal"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">CR</span>
                </div>
                <div className="text-xs text-slate-500">
                  {betting ? <span className="text-neon-green">Betting is open</span> : <span className="text-neon-gold">Betting locked during {snap.state}</span>}
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <BetZone color="red" total={totals.red.total} myAmount={totals.red.mine} players={totals.red.players} disabled={!betting || submitting !== null} onBet={() => void placeBet('red')} />
                <BetZone color="green" total={totals.green.total} myAmount={totals.green.mine} players={totals.green.players} disabled={!betting || submitting !== null} onBet={() => void placeBet('green')} />
                <BetZone color="black" total={totals.black.total} myAmount={totals.black.mine} players={totals.black.players} disabled={!betting || submitting !== null} onBet={() => void placeBet('black')} />
              </div>

              {submitting && <div className="text-xs text-slate-400">Placing bet on {COLOR_META[submitting as RouletteSlot['color']]?.label ?? submitting}…</div>}
            </div>
          </div>
        </div>
        <div className="space-y-6">
          <div className="panel p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">Players</h2>
                <p className="text-xs text-slate-500">Current round bets, sorted by amount.</p>
              </div>
              <span className="chip bg-ink-800 text-slate-300">{sortedBets.length} bet{sortedBets.length === 1 ? '' : 's'}</span>
            </div>

            <div className="overflow-hidden rounded-xl border border-white/5">
              <div className="grid grid-cols-[minmax(0,1fr)_92px_100px_90px] gap-3 bg-white/[0.03] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <div>Player</div>
                <div>Color</div>
                <div className="text-right">Amount</div>
                <div className="text-right">Payout</div>
              </div>
              <div className="max-h-[420px] overflow-y-auto">
                {sortedBets.length > 0 ? (
                  sortedBets.map((b, i) => {
                    const color = (b.color as RouletteSlot['color']) in COLOR_META ? (b.color as RouletteSlot['color']) : 'black';
                    const meta = COLOR_META[color];
                    const isMe = !!user?.username && b.username === user.username;
                    const isWinner = ended && result?.color === color;
                    const isLoser = ended && !!result && result.color !== color;
                    const payout = Number(b.amount) * meta.multiplier;
                    return (
                      <div
                        key={`${b.username}-${color}-${i}-${b.amount}`}
                        className={clsx(
                          'grid grid-cols-[minmax(0,1fr)_92px_100px_90px] items-center gap-3 px-4 py-3 text-sm',
                          i !== sortedBets.length - 1 && 'border-b border-white/5',
                          isMe ? 'bg-neon-gold/[0.07]' : 'bg-transparent',
                          isWinner && 'bg-neon-green/[0.06]'
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className={clsx('truncate', isMe ? 'font-semibold text-neon-gold' : 'text-slate-200')}>{b.username}</span>
                          {isMe && <span className="rounded bg-neon-gold/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-neon-gold">You</span>}
                          {isWinner && <span className="rounded bg-neon-green/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-neon-green">Won</span>}
                          {isLoser && isMe && <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">Lost</span>}
                        </div>
                        <div>
                          <span className={clsx('inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-bold', meta.chip)}>
                            <span className={clsx('h-1.5 w-1.5 rounded-full', meta.bg)} />
                            {meta.label}
                          </span>
                        </div>
                        <div className="text-right font-mono text-slate-200">{formatAmount(Number(b.amount))}</div>
                        <div className={clsx('text-right font-mono text-xs', isWinner ? 'font-semibold text-neon-green' : 'text-slate-400')}>
                          {isWinner ? `+${formatAmount(payout)}` : formatAmount(payout)}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="px-4 py-10 text-center">
                    <div className="text-sm font-medium text-slate-300">No bets yet</div>
                    <div className="mt-1 text-xs text-slate-500">Bets for the current round will appear here in real time.</div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="panel p-5">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Icon.Shield className="h-4 w-4 text-neon-green" />
                  <h2 className="text-base font-bold text-white">Provably fair</h2>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  The server commits to a hashed server seed before the round. After the round ends, the server seed is revealed so you can verify the hash matches the commitment. This panel shows the round commitment and revealed history; no fake verifier is included.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-xl border border-white/5 bg-ink-800/60 p-3">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-[11px] uppercase tracking-wide text-slate-500">Current round hash (commitment)</span>
                  <button
                    type="button"
                    onClick={() => void copyHash()}
                    disabled={!snap.hash}
                    className="text-[11px] font-semibold text-neon-gold hover:text-neon-violet disabled:opacity-40"
                  >
                    {copied === 'hash' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="break-all font-mono text-[11px] leading-relaxed text-slate-300">{snap.hash || '—'}</div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                  <span>Round: <span className="font-mono text-slate-400">{snap.roundId || '—'}</span></span>
                  <span>State: <span className="text-slate-400">{snap.state}</span></span>
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-white">Round history</div>
                  <span className="text-[11px] text-slate-500">Result + revealed server seed</span>
                </div>
                <div className="overflow-hidden rounded-xl border border-white/5">
                  <div className="grid grid-cols-[minmax(0,1fr)_72px_minmax(0,1.2fr)_52px] gap-3 bg-white/[0.03] px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    <div>Round</div>
                    <div>Result</div>
                    <div>Server seed</div>
                    <div className="text-right">Copy</div>
                  </div>
                  <div className="max-h-[320px] overflow-y-auto">
                    {snap.history.length > 0 ? (
                      [...snap.history].slice().reverse().map((h, i) => {
                        const key = `${h.roundId}-${i}`;
                        return (
                          <div key={key} className={clsx('grid grid-cols-[minmax(0,1fr)_72px_minmax(0,1.2fr)_52px] items-center gap-3 px-3 py-2.5 text-xs', i !== snap.history.length - 1 && 'border-b border-white/5')}>
                            <div className="truncate font-mono text-[11px] text-slate-300" title={h.roundId}>{shortId(h.roundId)}</div>
                            <div>
                              <span className={clsx('inline-flex min-w-[44px] items-center justify-center gap-1 rounded-md px-2 py-1 font-mono text-[11px] font-bold', COLOR_META[h.color].chip)}>
                                {h.n}
                              </span>
                            </div>
                            <div className="truncate font-mono text-[11px] text-slate-400" title={h.serverSeed}>{h.serverSeed || '—'}</div>
                            <div className="text-right">
                              <button
                                type="button"
                                onClick={() => void copyText(`seed-${key}`, h.serverSeed || '')}
                                disabled={!h.serverSeed}
                                className="text-[11px] font-semibold text-slate-400 hover:text-neon-gold disabled:opacity-40"
                              >
                                {copied === `seed-${key}` ? 'Done' : 'Seed'}
                              </button>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="px-4 py-8 text-center text-xs text-slate-500">No completed rounds yet. Revealed seeds will appear here.</div>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-white/[0.03] px-3 py-3 text-[11px] leading-relaxed text-slate-400">
                <span className="font-semibold text-slate-300">How to read this:</span> before betting closes, the round hash is published as a commitment.
                When the round settles, the revealed server seed should hash to that commitment (verification is performed server-side; this UI displays the values for transparency).
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
