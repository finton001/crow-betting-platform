import clsx from 'clsx';
import type { CrashPlayer } from '@shared/types';

export function CrashPlayersTable(props: {
  players: CrashPlayer[];
  currentUsername?: string;
  state: 'betting' | 'running' | 'crashed';
  currentMultiplier: number;
}) {
  const { players, currentUsername, state, currentMultiplier } = props;
  const sorted = [...players].sort((a, b) => {
    // cashed out first (highest mult), then pending, then by wager
    if (a.cashedAt != null && b.cashedAt != null) return b.cashedAt - a.cashedAt;
    if (a.cashedAt != null) return -1;
    if (b.cashedAt != null) return 1;
    return b.wager - a.wager;
  });

  const totalWager = players.reduce((s, p) => s + p.wager, 0);
  const cashedCount = players.filter((p) => p.cashedAt != null).length;

  return (
    <div className="panel p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-white">Players</h3>
          <span className="chip bg-ink-800 text-[11px] text-slate-300">{players.length}</span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <span>Total: <span className="font-mono text-slate-200">{totalWager.toFixed(2)}</span></span>
          <span>Cashed: <span className="font-mono text-neon-green">{cashedCount}</span></span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[420px]">
          <div className="grid grid-cols-[minmax(0,1.2fr)_90px_90px_100px] gap-2 border-b border-white/5 px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <div>Player</div>
            <div className="text-right">Bet</div>
            <div className="text-right">Cashout</div>
            <div className="text-right">Profit</div>
          </div>
          <div className="max-h-72 overflow-y-auto">
            {sorted.length === 0 && (
              <div className="px-2 py-8 text-center text-sm text-slate-500">No bets this round yet. Be the first in.</div>
            )}
            {sorted.map((p, i) => {
              const isMe = p.username === currentUsername;
              const cashedAt = p.cashedAt;
              const cashed = cashedAt != null;
              const busted = !cashed && state === 'crashed';
              const pending = !cashed && !busted;
              const payout = cashed ? p.wager * cashedAt : 0;
              const profit = cashed ? payout - p.wager : busted ? -p.wager : 0;
              const liveProfit = pending && state === 'running' ? p.wager * currentMultiplier - p.wager : null;

              return (
                <div
                  key={`${p.username}-${i}`}
                  className={clsx(
                    'grid grid-cols-[minmax(0,1.2fr)_90px_90px_100px] items-center gap-2 rounded-lg px-2 py-2.5 text-sm transition-colors',
                    isMe ? 'bg-neon-purple/10 ring-1 ring-inset ring-neon-purple/25' : 'hover:bg-white/[0.02]',
                    i !== sorted.length - 1 && 'border-b border-white/[0.04]'
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <div className={clsx(
                      'grid h-7 w-7 shrink-0 place-items-center rounded-full text-[10px] font-bold',
                      isMe ? 'bg-neon-purple/25 text-neon-violet' : 'bg-ink-700 text-slate-300'
                    )}>
                      {p.username.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 truncate">
                        <span className={clsx('truncate font-medium', isMe ? 'text-white' : 'text-slate-200')}>{p.username}</span>
                        {isMe && <span className="chip bg-neon-purple/20 px-1.5 py-0 text-[10px] text-neon-violet">You</span>}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {cashed ? 'Cashed out' : busted ? 'Busted' : 'In round'}
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono text-slate-200">{p.wager.toFixed(2)}</div>
                  <div className={clsx('text-right font-mono font-semibold', cashed ? 'text-neon-green' : busted ? 'text-neon-red' : 'text-slate-500')}>
                    {cashed ? `${cashedAt.toFixed(2)}x` : busted ? '—' : '—'}
                  </div>
                  <div className={clsx(
                    'text-right font-mono font-semibold',
                    cashed ? 'text-neon-green' : busted ? 'text-neon-red' : pending && state === 'running' ? 'text-neon-green/70' : 'text-slate-500'
                  )}>
                    {cashed && `+${profit.toFixed(2)}`}
                    {busted && profit.toFixed(2)}
                    {pending && state === 'running' && liveProfit != null && `+${liveProfit.toFixed(2)}`}
                    {pending && state !== 'running' && '—'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
