import clsx from 'clsx';

export interface MyCrashHistoryEntry {
  roundId: string;
  wager: number;
  cashedAt: number | null;
  bust: number;
  payout: number;
  profit: number;
  at: number;
}

export function CrashMyHistory(props: { entries: MyCrashHistoryEntry[] }) {
  const { entries } = props;
  return (
    <div className="panel p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-bold text-white">My Recent Rounds</h3>
        <span className="text-[11px] text-slate-500">This session</span>
      </div>
      {entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-slate-500">
          Your completed crash rounds will appear here.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className="min-w-[420px]">
            <div className="grid grid-cols-[minmax(0,1fr)_72px_72px_84px_84px] gap-2 border-b border-white/5 px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <div>Round</div>
              <div className="text-right">Bust</div>
              <div className="text-right">Mine</div>
              <div className="text-right">Wager</div>
              <div className="text-right">Profit</div>
            </div>
            <div className="max-h-56 overflow-y-auto">
              {entries.map((e) => {
                const won = e.profit > 0;
                const bust = e.profit < 0;
                return (
                  <div key={`${e.roundId}-${e.at}`} className="grid grid-cols-[minmax(0,1fr)_72px_72px_84px_84px] items-center gap-2 border-b border-white/[0.04] px-2 py-2 text-sm last:border-b-0">
                    <div className="min-w-0">
                      <div className="truncate font-mono text-xs text-slate-300">{e.roundId}</div>
                    </div>
                    <div className={clsx('text-right font-mono text-xs font-semibold', e.bust >= 2 ? 'text-neon-green' : 'text-neon-red')}>
                      {e.bust.toFixed(2)}x
                    </div>
                    <div className={clsx('text-right font-mono text-xs font-semibold', won ? 'text-neon-green' : 'text-slate-400')}>
                      {e.cashedAt ? `${e.cashedAt.toFixed(2)}x` : '—'}
                    </div>
                    <div className="text-right font-mono text-xs text-slate-300">{e.wager.toFixed(2)}</div>
                    <div className={clsx('text-right font-mono text-xs font-semibold', won ? 'text-neon-green' : bust ? 'text-neon-red' : 'text-slate-400')}>
                      {e.profit > 0 ? '+' : ''}{e.profit.toFixed(2)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
