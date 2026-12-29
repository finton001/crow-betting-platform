import type { RouletteSlot } from '@shared/types';
import { COLOR_META } from './constants';
import { formatAmount } from './utils';

interface Props {
  color: RouletteSlot['color'];
  total: number;
  myAmount: number;
  players: number;
  disabled: boolean;
  onBet: () => void;
}

export default function BetZone({ color, total, myAmount, players, disabled, onBet }: Props) {
  const meta = COLOR_META[color];
  const potential = myAmount * meta.multiplier;

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onBet}
      className={[
        'group relative overflow-hidden rounded-2xl border p-4 text-left transition-all duration-200',
        'hover:-translate-y-0.5 hover:brightness-110 active:scale-[0.99]',
        'disabled:pointer-events-none disabled:opacity-45',
        meta.soft,
      ].join(' ')}
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(220px_120px_at_20%_0%,rgba(255,255,255,0.08),transparent)]" />
      <div className="relative flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className={`inline-block h-2.5 w-2.5 rounded-full ${meta.bg}`} />
            <span className={`text-lg font-extrabold ${meta.text}`}>{meta.label}</span>
            <span className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-300">{meta.payout}</span>
          </div>
          <div className="mt-1 text-[11px] uppercase tracking-wide text-slate-500">Click to place bet</div>
        </div>
        <div className="text-right">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Players</div>
          <div className="font-mono text-sm font-semibold text-white">{players}</div>
        </div>
      </div>

      <div className="relative mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-black/20 px-3 py-2">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Total wagered</div>
          <div className="mt-0.5 font-mono text-base font-bold text-white">{formatAmount(total)}</div>
        </div>
        <div className="rounded-xl bg-black/20 px-3 py-2">
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Your wager</div>
          <div className={`mt-0.5 font-mono text-base font-bold ${myAmount > 0 ? meta.text : 'text-slate-400'}`}>{formatAmount(myAmount)}</div>
        </div>
      </div>

      <div className="relative mt-3 flex items-center justify-between rounded-xl border border-white/5 bg-ink-900/30 px-3 py-2 text-xs">
        <span className="text-slate-400">Potential payout</span>
        <span className={`font-mono font-semibold ${myAmount > 0 ? 'text-neon-gold' : 'text-slate-500'}`}>
          {myAmount > 0 ? formatAmount(potential) : `—`}
        </span>
      </div>
    </button>
  );
}
