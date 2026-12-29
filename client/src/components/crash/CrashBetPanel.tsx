import clsx from 'clsx';

export type BetActionState =
  | { kind: 'place'; disabled?: boolean; label: string }
  | { kind: 'placed' }
  | { kind: 'cashout'; multiplier: number; potentialWin: number }
  | { kind: 'cashed' }
  | { kind: 'missed' }
  | { kind: 'waiting' };

export function CrashBetPanel(props: {
  wager: number;
  setWager: (n: number) => void;
  autoCashout: string;
  setAutoCashout: (s: string) => void;
  balance: number;
  action: BetActionState;
  busy: boolean;
  onPlace: () => void;
  onCashout: () => void;
  onHalf: () => void;
  onDouble: () => void;
  onMax: () => void;
}) {
  const { wager, setWager, autoCashout, setAutoCashout, balance, action, busy, onPlace, onCashout, onHalf, onDouble, onMax } = props;

  return (
    <div className="panel space-y-4 p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-white">Place Bet</h2>
        <span className="chip bg-ink-800 text-[11px] text-slate-400">Manual</span>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label className="text-xs text-slate-400">Bet amount</label>
          <span className="text-[11px] text-slate-500">Balance: <span className="font-mono text-slate-300">{balance.toFixed(2)}</span></span>
        </div>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">$</span>
            <input
              type="number"
              min={1}
              step="1"
              value={Number.isFinite(wager) ? wager : ''}
              onChange={(e) => setWager(Number(e.target.value))}
              className="w-full rounded-xl border border-white/5 bg-ink-800 py-2.5 pl-7 pr-3 font-mono text-white outline-none transition-colors focus:border-neon-purple/50"
              placeholder="0.00"
            />
          </div>
          <button type="button" onClick={onHalf} className="btn-ghost px-3 text-xs">1/2</button>
          <button type="button" onClick={onDouble} className="btn-ghost px-3 text-xs">2x</button>
          <button type="button" onClick={onMax} className="btn-ghost px-3 text-xs">Max</button>
        </div>
      </div>

      <div>
        <label className="mb-1.5 block text-xs text-slate-400">Auto cash-out (optional)</label>
        <div className="relative">
          <input
            type="number"
            min={1.01}
            step="0.01"
            placeholder="e.g. 2.00"
            value={autoCashout}
            onChange={(e) => setAutoCashout(e.target.value)}
            className="w-full rounded-xl border border-white/5 bg-ink-800 px-3 py-2.5 pr-10 font-mono text-white outline-none transition-colors focus:border-neon-purple/50"
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">x</span>
        </div>
        <p className="mt-1.5 text-[11px] text-slate-500">Automatically cash out when the multiplier reaches this value.</p>
      </div>

      {action.kind === 'cashout' ? (
        <button type="button" onClick={onCashout} className="btn-green w-full py-3.5 text-base shadow-glow-green">
          <span>Cash Out</span>
          <span className="font-mono">{action.multiplier.toFixed(2)}x</span>
          <span className="ml-1 text-black/70">(+{action.potentialWin.toFixed(2)})</span>
        </button>
      ) : action.kind === 'placed' ? (
        <button type="button" disabled className="btn w-full border border-neon-gold/25 bg-neon-gold/10 py-3.5 text-base text-neon-gold">
          Bet placed
          <span className="text-neon-gold/70">— waiting for round</span>
        </button>
      ) : action.kind === 'cashed' ? (
        <button type="button" disabled className="btn w-full border border-neon-green/25 bg-neon-green/10 py-3.5 text-base text-neon-green">
          Cashed out
        </button>
      ) : action.kind === 'missed' ? (
        <button type="button" disabled className="btn w-full border border-white/10 bg-ink-800 py-3.5 text-base text-slate-400">
          Round in progress
        </button>
      ) : action.kind === 'waiting' ? (
        <button type="button" disabled className="btn w-full border border-neon-red/20 bg-neon-red/5 py-3.5 text-base text-slate-400">
          Crashed — next round starting…
        </button>
      ) : (
        <button
          type="button"
          disabled={busy || action.disabled}
          onClick={onPlace}
          className={clsx('btn-primary w-full py-3.5 text-base', (busy || action.disabled) && 'opacity-60')}
        >
          {busy ? 'Placing…' : action.label}
        </button>
      )}

      <div className="flex items-center justify-between rounded-xl bg-ink-800 px-3 py-2.5 text-sm">
        <span className="text-slate-400">Balance</span>
        <span className="font-mono font-bold text-neon-green">{balance.toFixed(2)}</span>
      </div>
    </div>
  );
}
