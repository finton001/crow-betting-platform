import { useMemo } from 'react';
import clsx from 'clsx';
import type { CrashSnapshot } from '@shared/types';

const W = 1000;
const H = 360;
const PAD = { l: 14, r: 28, t: 18, b: 28 };

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 100) / 10);
  return total.toFixed(1);
}

function buildCurve(multiplier: number, maxM: number) {
  const innerW = W - PAD.l - PAD.r;
  const innerH = H - PAD.t - PAD.b;
  const points: [number, number][] = [];
  const steps = 80;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Ease x slightly so growth feels natural while staying deterministic for a given multiplier.
    const m = 1 + (multiplier - 1) * Math.pow(t, 0.85);
    const x = PAD.l + t * innerW;
    const y = PAD.t + innerH - ((m - 1) / (maxM - 1)) * innerH;
    points.push([x, y]);
  }
  return points;
}

export function CrashGraph(props: {
  snap: CrashSnapshot;
  now: number;
}) {
  const { snap, now } = props;
  const running = snap.state === 'running';
  const crashed = snap.state === 'crashed';
  const betting = snap.state === 'betting';

  const maxM = useMemo(() => {
    const m = Math.max(1.6, snap.multiplier);
    // Nice ceiling: add headroom and round up a bit.
    const head = m * 1.22;
    if (head <= 2) return 2;
    if (head <= 5) return Math.ceil(head * 2) / 2;
    return Math.ceil(head);
  }, [snap.multiplier]);

  const points = useMemo(() => buildCurve(Math.max(1, snap.multiplier), maxM), [snap.multiplier, maxM]);
  const line = points.map((p) => p.join(',')).join(' ');
  const area = `${PAD.l},${H - PAD.b} ${line} ${W - PAD.r},${H - PAD.b}`;

  const color = crashed ? '#ff4d6a' : running ? '#19c964' : '#e8b923';
  const glow = crashed ? 'rgba(255,77,106,0.35)' : running ? 'rgba(25,201,100,0.35)' : 'rgba(232,185,35,0.25)';

  const yTicks = [1, 1 + (maxM - 1) * 0.25, 1 + (maxM - 1) * 0.5, 1 + (maxM - 1) * 0.75, maxM];
  const innerH = H - PAD.t - PAD.b;

  const countdownMs = betting && snap.endsAt ? snap.endsAt - now : 0;
  const countdownPct = betting && snap.endsAt ? Math.max(0, Math.min(1, countdownMs / 5000)) : 0;

  return (
    <div className="panel relative overflow-hidden p-0">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
      <div className="relative h-[360px] w-full md:h-[400px]">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" preserveAspectRatio="none" role="img" aria-label="Crash multiplier graph">
          <defs>
            <linearGradient id="crash-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.38" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
            <linearGradient id="crash-line" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={color} stopOpacity="0.55" />
              <stop offset="100%" stopColor={color} stopOpacity="1" />
            </linearGradient>
            <filter id="crash-glow" x="-5%" y="-20%" width="110%" height="160%">
              <feDropShadow dx="0" dy="0" stdDeviation="6" floodColor={glow} />
            </filter>
          </defs>

          {/* grid */}
          {yTicks.map((t, i) => {
            const y = PAD.t + innerH - ((t - 1) / (maxM - 1)) * innerH;
            return (
              <g key={i}>
                <line x1={PAD.l} x2={W - PAD.r} y1={y} y2={y} stroke="#ffffff" strokeOpacity={i === 0 ? 0.08 : 0.04} />
                <text x={W - 6} y={y + 4} textAnchor="end" fontSize="12" fill="#8da2c0" fontFamily="ui-monospace, SFMono-Regular, monospace">
                  {t.toFixed(t >= 10 ? 0 : 2)}x
                </text>
              </g>
            );
          })}
          {[0, 0.25, 0.5, 0.75, 1].map((g) => (
            <line
              key={g}
              x1={PAD.l + g * (W - PAD.l - PAD.r)}
              x2={PAD.l + g * (W - PAD.l - PAD.r)}
              y1={PAD.t}
              y2={H - PAD.b}
              stroke="#ffffff"
              strokeOpacity="0.03"
            />
          ))}

          <polygon points={area} fill="url(#crash-fill)" />
          <polyline
            points={line}
            fill="none"
            stroke="url(#crash-line)"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#crash-glow)"
          />
          {/* tip dot */}
          {points.length > 0 && (
            <g>
              <circle cx={points[points.length - 1][0]} cy={points[points.length - 1][1]} r="7" fill={color} fillOpacity="0.18" />
              <circle cx={points[points.length - 1][0]} cy={points[points.length - 1][1]} r="3.5" fill={color} />
            </g>
          )}
        </svg>

        {/* center overlay */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <div
            className={clsx(
              'font-mono text-6xl font-black tracking-tight drop-shadow-[0_0_30px_rgba(0,0,0,0.6)] md:text-7xl',
              crashed ? 'text-neon-red' : running ? 'text-neon-green' : 'text-white'
            )}
          >
            {Number(snap.multiplier).toFixed(2)}x
          </div>
          <div className="mt-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.22em]">
            {betting && <span className="text-neon-gold">Place your bets</span>}
            {running && <span className="text-neon-green">In flight</span>}
            {crashed && <span className="text-neon-red">Crashed</span>}
          </div>
          {betting && (
            <div className="mt-4 w-56">
              <div className="mb-1 flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-slate-400">
                <span>Next round</span>
                <span className="font-mono text-neon-gold">{formatCountdown(countdownMs)}s</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-neon-gold to-neon-pink transition-[width] duration-100"
                  style={{ width: `${countdownPct * 100}%` }}
                />
              </div>
            </div>
          )}
          {crashed && (
            <div className="mt-4 rounded-full border border-neon-red/25 bg-neon-red/10 px-4 py-1.5 text-xs font-semibold text-neon-red">
              Busted at {Number(snap.bust ?? snap.multiplier).toFixed(2)}x
            </div>
          )}
        </div>

        {/* meta badges */}
        <div className="absolute left-4 top-4 flex flex-wrap items-center gap-2">
          <span className="chip border border-white/10 bg-ink-900/70 font-mono text-[11px] text-slate-300 backdrop-blur">
            Round <span className="ml-1 text-white">{snap.roundId ?? '—'}</span>
          </span>
          <span className="chip border border-white/10 bg-ink-900/70 font-mono text-[11px] text-slate-400 backdrop-blur">
            Hash <span className="ml-1 text-slate-200">{(snap.hash ?? '').slice(0, 12) || '—'}{snap.hash ? '…' : ''}</span>
          </span>
        </div>
        <div className="absolute right-4 top-4">
          <span
            className={clsx(
              'chip border font-bold uppercase tracking-wider',
              betting && 'border-neon-gold/25 bg-neon-gold/10 text-neon-gold',
              running && 'border-neon-green/25 bg-neon-green/10 text-neon-green',
              crashed && 'border-neon-red/25 bg-neon-red/10 text-neon-red'
            )}
          >
            <span className={clsx('mr-1.5 inline-block h-1.5 w-1.5 rounded-full', betting ? 'bg-neon-gold' : running ? 'bg-neon-green animate-pulse' : 'bg-neon-red')} />
            {snap.state}
          </span>
        </div>
      </div>
    </div>
  );
}
