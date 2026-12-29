import type { CrashHistory } from '@shared/types';

function bucketClass(bust: number): string {
  if (bust < 2) return 'bg-neon-red/10 text-neon-red border-neon-red/20';
  if (bust < 10) return 'bg-neon-green/10 text-neon-green border-neon-green/20';
  return 'bg-neon-gold/10 text-neon-gold border-neon-gold/20';
}

export function CrashHistoryStrip(props: {
  history: CrashHistory[];
  selectedId: string | null;
  onSelect: (roundId: string) => void;
}) {
  const { history, selectedId, onSelect } = props;
  return (
    <div className="panel p-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500">Round History</div>
        <div className="text-[11px] text-slate-500">Select a round for fairness details</div>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {history.length === 0 && (
          <span className="text-xs text-slate-500">No completed rounds yet.</span>
        )}
        {history.map((h) => {
          const selected = selectedId === h.roundId;
          return (
            <button
              key={h.roundId}
              type="button"
              onClick={() => onSelect(h.roundId)}
              className={`chip shrink-0 border font-mono transition-all hover:brightness-110 ${bucketClass(h.bust)} ${
                selected ? 'ring-2 ring-white/30 ring-offset-1 ring-offset-ink-900' : ''
              }`}
              title={`Round ${h.roundId}`}
            >
              {h.bust.toFixed(2)}x
            </button>
          );
        })}
      </div>
    </div>
  );
}
