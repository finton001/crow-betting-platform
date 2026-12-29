import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { api } from '../lib/api';
import { useStore } from '../store/useStore';
import { Icon } from '../components/Icons';
import type { DiceResult } from '@shared/types';

type Direction = 'over' | 'under';

interface HistoryEntry {
  id: string;
  at: number;
  result: DiceResult;
  wager: number;
}

const MIN_TARGET = 2;
const MAX_TARGET = 98;
const MIN_WAGER = 1;
const HISTORY_LIMIT = 20;
const HOUSE_EDGE = 1;

function clampTarget(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.min(MAX_TARGET, Math.max(MIN_TARGET, Math.round(value)));
}

function clampWager(value: number): number {
  if (!Number.isFinite(value)) return MIN_WAGER;
  return Math.max(0, Math.floor(value * 100) / 100);
}

function formatMoney(value: number): string {
  return value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatRoll(value: number): string {
  return value.toFixed(2);
}

function winChanceFor(target: number, direction: Direction): number {
  return direction === 'over' ? 100 - target : target;
}

function multiplierFor(target: number, direction: Direction): number {
  const chance = winChanceFor(target, direction);
  return Math.round((99 / chance) * 100) / 100;
}

function isWinRoll(roll: number, target: number, direction: Direction): boolean {
  return direction === 'over' ? roll > target : roll < target;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export default function Dice() {
  const { user, refreshUser, notify } = useStore();
  const [wagerInput, setWagerInput] = useState('50');
  const [targetInput, setTargetInput] = useState('50');
  const [target, setTarget] = useState(50);
  const [direction, setDirection] = useState<Direction>('over');
  const [rolling, setRolling] = useState(false);
  const [displayRoll, setDisplayRoll] = useState<number | null>(null);
  const [last, setLast] = useState<DiceResult | null>(null);
  const [lastWager, setLastWager] = useState<number | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [revealKey, setRevealKey] = useState(0);
  const animFrame = useRef<number | null>(null);
  const animStart = useRef<number>(0);

  const balance = Number(user?.balance ?? 0);
  const wager = clampWager(Number(wagerInput));
  const winChance = winChanceFor(target, direction);
  const multiplier = multiplierFor(target, direction);
  const payoutOnWin = Math.round(wager * multiplier * 100) / 100;
  const profitOnWin = Math.max(0, Math.round((payoutOnWin - wager) * 100) / 100);

  const wagerError = useMemo(() => {
    if (!Number.isFinite(Number(wagerInput)) || Number(wagerInput) <= 0) return 'Enter a wager above 0';
    if (wager < MIN_WAGER) return `Minimum wager is ${MIN_WAGER}`;
    if (wager > balance) return 'Insufficient balance';
    return null;
  }, [wagerInput, wager, balance]);

  const canRoll = !rolling && !wagerError && target >= MIN_TARGET && target <= MAX_TARGET;

  const selectedEntry = useMemo(() => {
    if (!selectedId) return null;
    return history.find((entry) => entry.id === selectedId) ?? null;
  }, [history, selectedId]);

  const fairnessSource = selectedEntry?.result ?? last;

  useEffect(() => {
    return () => {
      if (animFrame.current !== null) cancelAnimationFrame(animFrame.current);
    };
  }, []);

  const animateRoll = (finalRoll: number) => {
    if (animFrame.current !== null) cancelAnimationFrame(animFrame.current);
    animStart.current = performance.now();
    const duration = 520;
    const tick = (now: number) => {
      const t = Math.min(1, (now - animStart.current) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const jitter = (1 - eased) * 18;
      const value = Math.max(0, Math.min(100, finalRoll + (Math.random() - 0.5) * jitter));
      setDisplayRoll(t >= 1 ? finalRoll : Math.round(value * 100) / 100);
      if (t < 1) {
        animFrame.current = requestAnimationFrame(tick);
      } else {
        animFrame.current = null;
      }
    };
    animFrame.current = requestAnimationFrame(tick);
  };

  const commitTarget = (raw: string) => {
    setTargetInput(raw);
    if (raw.trim() === '' || raw === '-') return;
    const next = Number(raw);
    if (Number.isFinite(next)) setTarget(clampTarget(next));
  };

  const blurTarget = () => {
    const next = clampTarget(Number(targetInput));
    setTarget(next);
    setTargetInput(String(next));
  };

  const setDirectionAndNormalize = (next: Direction) => {
    setDirection(next);
  };

  const applyWager = (next: number) => {
    const normalized = Math.max(0, Math.floor(next * 100) / 100);
    setWagerInput(String(normalized));
  };

  const roll = async () => {
    const wagerValue = clampWager(Number(wagerInput));
    const targetValue = clampTarget(target);
    if (rolling) return;
    if (!Number.isFinite(wagerValue) || wagerValue < MIN_WAGER) {
      notify(`Minimum wager is ${MIN_WAGER}`, 'error');
      return;
    }
    if (wagerValue > balance) {
      notify('Insufficient balance', 'error');
      return;
    }

    setRolling(true);
    setRevealKey((v) => v + 1);
    try {
      const { result } = await api.dice(wagerValue, targetValue, direction);
      const entry: HistoryEntry = {
        id: `${result.hash}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        at: Date.now(),
        result,
        wager: wagerValue,
      };
      setLast(result);
      setLastWager(wagerValue);
      setHistory((prev) => [entry, ...prev].slice(0, HISTORY_LIMIT));
      setSelectedId(entry.id);
      animateRoll(result.roll);
      await refreshUser();
      const delta = result.won ? result.payout - wagerValue : -wagerValue;
      notify(
        result.won
          ? `Win! Rolled ${formatRoll(result.roll)} for +${formatMoney(delta)}`
          : `Loss. Rolled ${formatRoll(result.roll)} for -${formatMoney(wagerValue)}`,
        result.won ? 'success' : 'error',
      );
    } catch (e) {
      notify((e as Error).message || 'Dice roll failed', 'error');
    } finally {
      setRolling(false);
    }
  };

  const copyField = async (label: string, value: string) => {
    const ok = await copyText(value);
    notify(ok ? `${label} copied` : `Could not copy ${label.toLowerCase()}`, ok ? 'success' : 'error');
  };

  const lastDelta = last && lastWager !== null ? (last.won ? last.payout - lastWager : -lastWager) : null;
  const selectedDelta = selectedEntry
    ? selectedEntry.result.won
      ? selectedEntry.result.payout - selectedEntry.wager
      : -selectedEntry.wager
    : null;
  const displayDelta = selectedEntry ? selectedDelta : lastDelta;
  const displayResult = selectedEntry?.result ?? last;
  const displayWager = selectedEntry?.wager ?? lastWager;

  const shownRoll = selectedEntry ? selectedEntry.result.roll : displayRoll;
  const rollMarker = shownRoll ?? last?.roll ?? null;
  const winRegionLeft = direction === 'under' ? 0 : target;
  const winRegionWidth = direction === 'under' ? target : 100 - target;

  return (
    <div className="mx-auto grid max-w-6xl gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-extrabold text-white">
              <Icon.Dice className="h-6 w-6 text-neon-pink" /> Dice
            </h1>
            <p className="mt-1 text-sm text-slate-400">Pick a target, choose a direction, and roll on-chain style randomness.</p>
          </div>
          <div className="chip border border-white/10 bg-ink-800 text-slate-300">
            House edge <span className="font-mono text-neon-gold">{HOUSE_EDGE}%</span>
          </div>
        </div>

        <div className="panel overflow-hidden p-5 sm:p-7">
          <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-start">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Roll result</div>
              <div className="mt-2 flex items-end gap-4">
                <div
                  key={revealKey}
                  className={clsx(
                    'font-mono text-6xl font-black tracking-tight sm:text-7xl',
                    displayResult ? (displayResult.won ? 'text-neon-green' : 'text-neon-red') : 'text-white',
                    displayResult && 'animate-popIn',
                  )}
                >
                  {displayRoll !== null ? formatRoll(displayRoll) : 'ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â'}
                </div>
                <div className="pb-2">
                  <div className={clsx('text-sm font-bold uppercase tracking-wide',
                    displayResult ? (displayResult.won ? 'text-neon-green' : 'text-neon-red') : 'text-slate-400')}>
                    {displayResult ? (displayResult.won ? 'Win' : 'Loss') : 'Ready'}
                  </div>
                  <div className="text-xs text-slate-500">
                    {displayResult ? `Target ${displayResult.direction} ${displayResult.target}` : 'Set your bet and roll'}
                  </div>
                </div>
              </div>
            </div>

            <div className="min-w-[180px] rounded-2xl border border-white/5 bg-ink-800/80 p-4">
              <div className="text-xs uppercase tracking-wide text-slate-500">Profit / delta</div>
              <div className={clsx(
                'mt-1 font-mono text-2xl font-bold',
                displayDelta === null ? 'text-slate-300' : displayDelta >= 0 ? 'text-neon-green' : 'text-neon-red',
              )}>
                {displayDelta === null ? 'ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â' : `${displayDelta >= 0 ? '+' : ''}${formatMoney(displayDelta)}`}
              </div>
              <div className="mt-2 text-xs text-slate-500">
                {displayResult && displayWager !== null
                  ? displayResult.won
                    ? `Wager ${formatMoney(displayWager)} ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â ${displayResult.multiplier.toFixed(2)}`
                    : `Wager ${formatMoney(displayWager)} lost`
                  : 'Last round outcome'}
              </div>
            </div>
          </div>
          <div className="mt-8 space-y-4">
            <div className="flex items-center justify-between gap-3 text-xs text-slate-400">
              <span className="font-semibold uppercase tracking-[0.18em] text-slate-500">Roll range</span>
              <span>
                Win when roll is <span className="font-mono text-white">{direction === 'over' ? `> ${target}` : `< ${target}`}</span>
              </span>
            </div>

            <div className="relative pt-2">
              <div className="relative h-4 overflow-hidden rounded-full bg-ink-800 ring-1 ring-white/10">
                <div
                  className="absolute inset-y-0 rounded-full bg-gradient-to-r from-neon-red/30 via-neon-red/25 to-neon-red/30"
                  style={{ left: 0, width: '100%' }}
                />
                <div
                  className={clsx(
                    'absolute inset-y-0 rounded-full transition-all duration-200',
                    direction === 'over'
                      ? 'bg-gradient-to-r from-neon-green/70 to-neon-lime/80 shadow-[0_0_18px_rgba(25,201,100,0.35)]'
                      : 'bg-gradient-to-r from-neon-lime/80 to-neon-green/70 shadow-[0_0_18px_rgba(25,201,100,0.35)]',
                  )}
                  style={{ left: `${winRegionLeft}%`, width: `${winRegionWidth}%` }}
                />
                <div className="absolute inset-y-0 left-1/2 w-px bg-white/10" />
                <div
                  className="absolute top-1/2 z-10 h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-neon-gold bg-ink-950 shadow-glow-gold transition-[left] duration-150"
                  style={{ left: `${target}%` }}
                >
                  <div className="absolute inset-[5px] rounded-full bg-neon-gold" />
                </div>
                {rollMarker !== null && (
                  <div
                    className="pointer-events-none absolute top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 transition-[left] duration-300"
                    style={{ left: `${Math.min(100, Math.max(0, rollMarker))}%` }}
                  >
                    <div className={clsx(
                      'h-5 w-5 rounded-full border-2 bg-ink-950 shadow-lg',
                      displayResult ? (displayResult.won ? 'border-neon-green' : 'border-neon-red') : 'border-white',
                    )} />
                    <div className={clsx(
                      'mx-auto mt-1 w-0 border-x-[5px] border-t-[7px] border-x-transparent',
                      displayResult ? (displayResult.won ? 'border-t-neon-green' : 'border-t-neon-red') : 'border-t-white',
                    )} />
                  </div>
                )}
              </div>

              <div className="mt-2 flex justify-between font-mono text-[11px] text-slate-500">
                <span>0</span>
                <span>25</span>
                <span>50</span>
                <span>75</span>
                <span>100</span>
              </div>

              {rollMarker !== null && (
                <div
                  className="pointer-events-none absolute left-0 top-0 -translate-x-1/2 rounded-md border border-white/10 bg-ink-900 px-2 py-0.5 font-mono text-[11px] text-white shadow-card transition-[left] duration-300"
                  style={{ left: `${Math.min(100, Math.max(0, rollMarker))}%` }}
                >
                  {formatRoll(rollMarker)}
                </div>
              )}
            </div>

            <input
              type="range"
              min={MIN_TARGET}
              max={MAX_TARGET}
              value={target}
              onChange={(e) => {
                const next = clampTarget(Number(e.target.value));
                setTarget(next);
                setTargetInput(String(next));
              }}
              className="w-full accent-neon-purple"
              aria-label="Dice target"
            />

            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">Target</span>
                <div className="flex items-center gap-2 rounded-xl border border-white/5 bg-ink-800 px-3 py-2 focus-within:border-neon-purple/50">
                  <input
                    type="number"
                    min={MIN_TARGET}
                    max={MAX_TARGET}
                    value={targetInput}
                    onChange={(e) => commitTarget(e.target.value)}
                    onBlur={blurTarget}
                    className="w-full bg-transparent font-mono text-lg text-white outline-none"
                    aria-label="Target value"
                  />
                  <span className="text-xs text-slate-500">2-98</span>
                </div>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDirectionAndNormalize('under')}
                  className={clsx('btn py-3', direction === 'under' ? 'bg-neon-purple text-ink-950 font-bold' : 'btn-ghost')}
                >
                  Roll Under
                </button>
                <button
                  type="button"
                  onClick={() => setDirectionAndNormalize('over')}
                  className={clsx('btn py-3', direction === 'over' ? 'bg-neon-purple text-ink-950 font-bold' : 'btn-ghost')}
                >
                  Roll Over
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Multiplier" value={`${multiplier.toFixed(2)}ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â`} accent="text-neon-violet" />
          <StatCard
            label={direction === 'over' ? 'Roll Over' : 'Roll Under'}
            value={String(target)}
            accent="text-white"
            sub={direction === 'over' ? `Win on > ${target}` : `Win on < ${target}`}
          />
          <StatCard label="Win Chance" value={`${winChance.toFixed(2)}%`} accent="text-neon-green" />
          <StatCard label="Profit on Win" value={`+${formatMoney(profitOnWin)}`} accent="text-neon-gold" sub={`Payout ${formatMoney(payoutOnWin)}`} />
        </div>
        <div className="panel p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">Recent rolls</h2>
              <p className="text-xs text-slate-500">Local session history. Select a row to inspect its fairness data.</p>
            </div>
            <div className="chip bg-ink-800 text-slate-400">{history.length}/{HISTORY_LIMIT}</div>
          </div>

          {history.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-ink-900/40 px-4 py-8 text-center text-sm text-slate-500">
              No rolls yet. Your last 20 rolls will appear here.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/5 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-2 py-2 font-semibold">Time</th>
                    <th className="px-2 py-2 font-semibold">Bet</th>
                    <th className="px-2 py-2 font-semibold">Target</th>
                    <th className="px-2 py-2 font-semibold">Roll</th>
                    <th className="px-2 py-2 font-semibold">Mult.</th>
                    <th className="px-2 py-2 font-semibold">Profit</th>
                    <th className="px-2 py-2 font-semibold">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((entry) => {
                    const delta = entry.result.won ? entry.result.payout - entry.wager : -entry.wager;
                    const selected = entry.id === selectedId;
                    return (
                      <tr
                        key={entry.id}
                        onClick={() => setSelectedId(entry.id)}
                        className={clsx(
                          'cursor-pointer border-b border-white/[0.03] transition-colors hover:bg-white/[0.03]',
                          selected && 'bg-neon-purple/10',
                        )}
                      >
                        <td className="px-2 py-2.5 font-mono text-xs text-slate-400">
                          {new Date(entry.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </td>
                        <td className="px-2 py-2.5 font-mono text-slate-200">{formatMoney(entry.wager)}</td>
                        <td className="px-2 py-2.5 text-slate-300">
                          <span className="uppercase text-slate-500">{entry.result.direction === 'over' ? 'Over' : 'Under'}</span>{' '}
                          <span className="font-mono text-white">{entry.result.target}</span>
                        </td>
                        <td className={clsx('px-2 py-2.5 font-mono font-semibold', entry.result.won ? 'text-neon-green' : 'text-neon-red')}>
                          {formatRoll(entry.result.roll)}
                        </td>
                        <td className="px-2 py-2.5 font-mono text-slate-300">{entry.result.multiplier.toFixed(2)}ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â</td>
                        <td className={clsx('px-2 py-2.5 font-mono font-semibold', delta >= 0 ? 'text-neon-green' : 'text-neon-red')}>
                          {delta >= 0 ? '+' : ''}{formatMoney(delta)}
                        </td>
                        <td className="px-2 py-2.5">
                          <span className={clsx(
                            'inline-flex rounded-md px-2 py-0.5 text-[11px] font-bold uppercase',
                            entry.result.won ? 'bg-neon-green/15 text-neon-green' : 'bg-neon-red/15 text-neon-red',
                          )}>
                            {entry.result.won ? 'Win' : 'Loss'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      <aside className="space-y-4">
        <div className="panel space-y-4 p-4 sm:p-5">
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">Bet amount</label>
              <span className="text-[11px] text-slate-500">Min {MIN_WAGER}</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-white/5 bg-ink-800 px-3 py-2.5 focus-within:border-neon-pink/50">
              <span className="text-sm text-slate-500">$</span>
              <input
                type="number"
                min={MIN_WAGER}
                step="0.01"
                value={wagerInput}
                onChange={(e) => setWagerInput(e.target.value)}
                onBlur={() => setWagerInput(String(clampWager(Number(wagerInput)) || 0))}
                className="w-full bg-transparent font-mono text-white outline-none"
                aria-label="Wager amount"
              />
            </div>
            {wagerError && <p className="mt-2 text-xs text-neon-red">{wagerError}</p>}
          </div>

          <div className="grid grid-cols-4 gap-2">
            <QuickButton label="ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â½" onClick={() => applyWager(wager / 2)} />
            <QuickButton label="2ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â" onClick={() => applyWager(wager * 2)} />
            <QuickButton label="Max" onClick={() => applyWager(balance)} />
            <QuickButton label="Min" onClick={() => applyWager(MIN_WAGER)} />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDirectionAndNormalize('under')}
              className={clsx('btn py-2.5', direction === 'under' ? 'bg-neon-purple text-ink-950 font-bold' : 'btn-ghost')}
            >
              Roll Under
            </button>
            <button
              type="button"
              onClick={() => setDirectionAndNormalize('over')}
              className={clsx('btn py-2.5', direction === 'over' ? 'bg-neon-purple text-ink-950 font-bold' : 'btn-ghost')}
            >
              Roll Over
            </button>
          </div>

          <div className="rounded-xl border border-white/5 bg-ink-800/70 p-3 text-sm">
            <div className="flex items-center justify-between text-slate-400">
              <span>Payout on win</span>
              <span className="font-mono text-white">{formatMoney(payoutOnWin)}</span>
            </div>
            <div className="mt-1 flex items-center justify-between text-slate-400">
              <span>Profit on win</span>
              <span className="font-mono text-neon-green">+{formatMoney(profitOnWin)}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={!canRoll}
            onClick={roll}
            className="btn-primary w-full py-3.5 text-base"
          >
            {rolling ? 'RollingÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦' : `Roll Dice`}
          </button>

          <div className="flex items-center justify-between rounded-xl bg-ink-800 px-3 py-2.5 text-sm">
            <span className="text-slate-400">Balance</span>
            <span className="font-mono font-bold text-neon-green">${formatMoney(balance)}</span>
          </div>

          <p className="text-[11px] leading-relaxed text-slate-500">
            Target is validated to 2-98. Multiplier uses the server formula <span className="font-mono text-slate-400">(99 / win chance)</span> and is shown to 2 decimals.
          </p>
        </div>

        <div className="panel space-y-4 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">Provably fair</h2>
              <p className="text-xs text-slate-500">
                {selectedEntry ? 'Showing the selected roll.' : 'Showing the latest roll.'}
              </p>
            </div>
            {selectedEntry && (
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="text-xs text-neon-cyan hover:underline"
              >
                Show latest
              </button>
            )}
          </div>

          {fairnessSource ? (
            <>
              <div className="space-y-3">
                <CopyRow label="Server seed" value={fairnessSource.serverSeed} onCopy={() => copyField('Server seed', fairnessSource.serverSeed)} />
                <CopyRow label="Hash" value={fairnessSource.hash} onCopy={() => copyField('Hash', fairnessSource.hash)} />
              </div>

              <div className="rounded-xl border border-white/5 bg-ink-800/60 p-3 text-xs leading-relaxed text-slate-400">
                <div className="mb-1 font-semibold text-slate-200">Commit-reveal (how this roll was produced)</div>
                <p>
                  The server commits to a secret server seed by publishing its hash before/with the roll outcome. The roll is derived
                  from an HMAC of that server seed and the game input, then mapped to 0.00ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã…â€œ100.00. After the roll, the server reveals
                  the seed so you can confirm it matches the hash.
                </p>
                <p className="mt-2 text-slate-500">
                  This UI shows the revealed hash and server seed for transparency. A full independent verifier is not included here,
                  and no nonce/client-seed is fabricated because the server does not return them.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-ink-800 px-3 py-2">
                  <div className="text-slate-500">Roll</div>
                  <div className="font-mono text-white">{formatRoll(fairnessSource.roll)}</div>
                </div>
                <div className="rounded-lg bg-ink-800 px-3 py-2">
                  <div className="text-slate-500">Condition</div>
                  <div className="font-mono text-white">{fairnessSource.direction} {fairnessSource.target}</div>
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 bg-ink-900/40 px-4 py-6 text-center text-sm text-slate-500">
              Roll the dice to see the server seed and hash.
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

function StatCard({ label, value, accent, sub }: { label: string; value: string; accent: string; sub?: string }) {
  return (
    <div className="panel p-4">
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className={clsx('mt-1 font-mono text-xl font-bold', accent)}>{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

function QuickButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="btn-ghost py-2 text-xs font-bold">
      {label}
    </button>
  );
}

function CopyRow({ label, value, onCopy }: { label: string; value: string; onCopy: () => void }) {
  return (
    <div className="rounded-xl border border-white/5 bg-ink-800/60 p-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</span>
        <button type="button" onClick={onCopy} className="text-xs font-semibold text-neon-cyan hover:underline">
          Copy
        </button>
      </div>
      <div className="break-all font-mono text-[11px] leading-relaxed text-slate-300">{value}</div>
    </div>
  );
}
