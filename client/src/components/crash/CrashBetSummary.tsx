import clsx from 'clsx';

export type MyBetStatus = 'none' | 'placed' | 'active' | 'cashed' | 'busted' | 'missed';

export interface MyBetState {
  status: MyBetStatus;
  wager: number;
  autoCashout: number | null;
  cashedAt: number | null;
  payout: number | null;
}

export function CrashBetSummary(props: {
  bet: MyBetState;
  currentMultiplier: number;
  roundState: 'betting' | 'running' | 'crashed';
}) {
  const { bet, currentMultiplier, roundState } = props;
  const hasBet = bet.status !== 'none' && bet.status !== 'missed';
  const potential = hasBet ? bet.wager * (bet.status === 'cashed' && bet.cashedAt ? bet.cashedAt : currentMultiplier) : 0;
  const profit = bet.status === 'cashed' && bet.payout != null
    ? bet.payout - bet.wager
    : bet.status === 'busted'
      ? -bet.wager
      : bet.status === 'active'
        ? potential - bet.wager
        : 0;

  const statusLabel: Record<MyBetStatus, string> = {
    none: 'No bet this round',
    placed: 'Bet placed — waiting for launch',
    active: 'In flight — cash out anytime',
    cashed: `Cashed out at ${bet.cashedAt?.toFixed(2)}x`,
    busted: 'Busted — round crashed',
    missed: 'Round in progress — bet next round',
  };

  const statusTone: Record<MyBetStatus, string> = {
    none: 'text-slate-400',
    placed: 'text-neon-gold',
    active: 'text-neon-green',
    cashed: 'text-neon-green',
    busted: 'text-neon-red',
    missed: 'text-slate-400',
  };

  return (
    <div className="panel p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-bold text-white">Your Bet</h3>
        <span className={clsx('text-xs font-semibold', statusTone[bet.status])}>
          {bet.status === 'active' && <span className="mr-1.5 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-neon-green align-middle" />}
          {statusLabel[bet.status]}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl bg-ink-800/80 px-3 py-2.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">Wager</div>
          <div className="mt-1 font-mono text-sm font-bold text-white">{hasBet ? bet.wager.toFixed(2) : '—'}</div>
        </div>
        <div className="rounded-xl bg-ink-800/80 px-3 py-2.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">Auto Target</div>
          <div className="mt-1 font-mono text-sm font-bold text-white">{hasBet && bet.autoCashout ? `${bet.autoCashout.toFixed(2)}x` : '—'}</div>
        </div>
        <div className="rounded-xl bg-ink-800/80 px-3 py-2.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">
            {bet.status === 'cashed' ? 'Payout' : bet.status === 'active' ? 'Potential' : 'Payout'}
          </div>
          <div className={clsx('mt-1 font-mono text-sm font-bold', bet.status === 'cashed' ? 'text-neon-green' : bet.status === 'busted' ? 'text-neon-red' : 'text-white')}>
            {hasBet
              ? (bet.status === 'cashed' && bet.payout != null ? bet.payout.toFixed(2) : bet.status === 'busted' ? '0.00' : (bet.status === 'active' || bet.status === 'placed' ? potential.toFixed(2) : '—'))
              : '—'}
          </div>
        </div>
        <div className="rounded-xl bg-ink-800/80 px-3 py-2.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">Profit</div>
          <div className={clsx(
            'mt-1 font-mono text-sm font-bold',
            profit > 0 ? 'text-neon-green' : profit < 0 ? 'text-neon-red' : 'text-slate-300'
          )}>
            {hasBet && (bet.status === 'cashed' || bet.status === 'busted' || bet.status === 'active')
              ? `${profit > 0 ? '+' : ''}${profit.toFixed(2)}`
              : '—'}
          </div>
        </div>
      </div>

      {roundState === 'betting' && bet.status === 'placed' && (
        <div className="mt-3 rounded-lg border border-neon-gold/15 bg-neon-gold/5 px-3 py-2 text-xs text-neon-gold/90">
          Your bet is locked in. You can cash out manually once the round starts{bet.autoCashout ? `, or auto at ${bet.autoCashout.toFixed(2)}x.` : '.'}
        </div>
      )}
    </div>
  );
}
