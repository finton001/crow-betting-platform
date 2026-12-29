import { useState } from 'react';
import clsx from 'clsx';
import type { CrashHistory, CrashSnapshot } from '@shared/types';
import { Icon } from '../Icons';

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      return true;
    } catch {
      return false;
    }
  }
}

function CopyField(props: { label: string; value: string; mono?: boolean }) {
  const { label, value, mono } = props;
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-[11px] uppercase tracking-wider text-slate-500">{label}</span>
        <button
          type="button"
          onClick={async () => {
            const ok = await copyText(value);
            if (ok) {
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            }
          }}
          className="text-[11px] font-semibold text-neon-purple hover:text-neon-violet"
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className={clsx('rounded-lg border border-white/5 bg-ink-900/70 px-3 py-2 text-xs text-slate-300 break-all', mono && 'font-mono')}>
        {value || '—'}
      </div>
    </div>
  );
}

export function CrashFairnessPanel(props: {
  snap: CrashSnapshot;
  selected: CrashHistory | null;
  last: CrashHistory | null;
  onClearSelection: () => void;
}) {
  const { snap, selected, last, onClearSelection } = props;
  const revealed = selected ?? last;

  return (
    <div className="panel p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Icon.Shield className="h-4 w-4 text-neon-green" />
            Provably Fair
          </div>
          <p className="mt-1 text-xs text-slate-400">Commit-reveal verification for every crash round.</p>
        </div>
        {selected && (
          <button type="button" onClick={onClearSelection} className="text-[11px] font-semibold text-slate-400 hover:text-white">
            Show latest
          </button>
        )}
      </div>

      <div className="space-y-4">
        <div className="rounded-xl border border-white/5 bg-ink-800/50 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">Current round (commit)</span>
            <span className="chip bg-ink-900 text-[10px] text-slate-400">{snap.roundId ?? '—'}</span>
          </div>
          <CopyField label="Server seed hash (SHA-256)" value={snap.hash ?? ''} mono />
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            The server commits to this hash before the round starts. After the round crashes, the unhashed server seed is revealed so you can verify the bust.
          </p>
        </div>

        <div className="rounded-xl border border-white/5 bg-ink-800/50 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">
              {selected ? 'Selected round (revealed)' : 'Last completed round (revealed)'}
            </span>
            {revealed && (
              <span className={clsx(
                'chip text-[10px] font-mono',
                revealed.bust < 2 ? 'bg-neon-red/10 text-neon-red' : revealed.bust < 10 ? 'bg-neon-green/10 text-neon-green' : 'bg-neon-gold/10 text-neon-gold'
              )}>
                {revealed.bust.toFixed(2)}x
              </span>
            )}
          </div>

          {revealed ? (
            <div className="space-y-3">
              <CopyField label="Round ID" value={revealed.roundId} mono />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="mb-1 text-[11px] uppercase tracking-wider text-slate-500">Bust</div>
                  <div className="rounded-lg border border-white/5 bg-ink-900/70 px-3 py-2 font-mono text-xs text-slate-200">
                    {revealed.bust.toFixed(2)}x
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-[11px] uppercase tracking-wider text-slate-500">Status</div>
                  <div className="rounded-lg border border-white/5 bg-ink-900/70 px-3 py-2 text-xs text-neon-green">
                    Revealed
                  </div>
                </div>
              </div>
              <CopyField label="Server seed" value={revealed.serverSeed} mono />
              <CopyField label="Hash" value={revealed.hash} mono />
            </div>
          ) : (
            <div className="py-4 text-center text-xs text-slate-500">No completed round to verify yet.</div>
          )}
        </div>

        <div className="rounded-xl border border-white/5 bg-ink-900/40 p-3 text-[11px] leading-relaxed text-slate-400">
          <div className="mb-1 font-semibold text-slate-200">How to verify</div>
          <ol className="list-decimal space-y-1 pl-4">
            <li>Before betting, note the current round hash (the commit).</li>
            <li>After the round ends, the server reveals the server seed.</li>
            <li>SHA-256(server seed) must equal the committed hash.</li>
            <li>The bust point is derived from the server seed + public client seed + nonce, so the outcome was fixed before bets were placed.</li>
          </ol>
        </div>
      </div>
    </div>
  );
}
