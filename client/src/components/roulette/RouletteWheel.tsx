import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import type { RouletteSlot } from '@shared/types';
import { SLOT_HEX, slotTextColor } from './constants';

interface Props {
  slots: RouletteSlot[];
  result: RouletteSlot | null;
  state: 'betting' | 'spinning' | 'ended';
}

function polar(cx: number, cy: number, r: number, deg: number) {
  const a = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

function arcPath(cx: number, cy: number, r1: number, r2: number, start: number, end: number) {
  const large = end - start > 180 ? 1 : 0;
  const p1 = polar(cx, cy, r2, end);
  const p2 = polar(cx, cy, r2, start);
  const p3 = polar(cx, cy, r1, start);
  const p4 = polar(cx, cy, r1, end);
  return [
    `M ${p1.x} ${p1.y}`,
    `A ${r2} ${r2} 0 ${large} 0 ${p2.x} ${p2.y}`,
    `L ${p3.x} ${p3.y}`,
    `A ${r1} ${r1} 0 ${large} 1 ${p4.x} ${p4.y}`,
    'Z',
  ].join(' ');
}

export default function RouletteWheel({ slots, result, state }: Props) {
  const size = 360;
  const cx = size / 2;
  const cy = size / 2;
  const outer = 168;
  const inner = 58;
  const count = slots.length || 15;
  const step = 360 / count;

  const [rotation, setRotation] = useState(0);
  const [animate, setAnimate] = useState(true);
  const rotRef = useRef(0);
  const lastResultKey = useRef<string>('');

  const reduced = useMemo(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  useEffect(() => {
    if (!result || !slots.length) return;
    const key = `${state}:${result.n}:${result.color}`;
    if (key === lastResultKey.current) return;
    lastResultKey.current = key;

    const idx = slots.findIndex((s) => s.n === result.n && s.color === result.color);
    const targetIndex = idx >= 0 ? idx : Math.max(0, Math.min(slots.length - 1, result.n));
    const center = targetIndex * step + step / 2;
    // pointer is at top (0deg in our polar math). We want center to land at 0deg.
    const desired = -center;
    const current = rotRef.current;
    // normalize desired to be ahead of current by 3-5 full spins
    const base = Math.ceil((current - desired) / 360) * 360 + desired;
    let next = base + 360 * 4;
    if (next <= current + 360) next += 360;
    if (reduced) {
      // snap to the final angle without multi-spin
      const snap = Math.ceil((current - desired) / 360) * 360 + desired;
      setAnimate(false);
      rotRef.current = snap;
      setRotation(snap);
      return;
    }
    setAnimate(true);
    rotRef.current = next;
    setRotation(next);
  }, [result, slots, state, step, reduced]);

  // when a new betting round arrives with no result, keep rotation but allow next spin
  useEffect(() => {
    if (state === 'betting' && !result) {
      lastResultKey.current = '';
    }
  }, [state, result]);

  const labelR = (inner + outer) / 2 + 4;

  return (
    <div className="relative mx-auto w-full max-w-[420px]">
      <div className="absolute left-1/2 top-0 z-20 -translate-x-1/2 -translate-y-1">
        <div className="h-0 w-0 border-l-[12px] border-r-[12px] border-t-[22px] border-l-transparent border-r-transparent border-t-neon-gold drop-shadow-[0_0_10px_rgba(232,185,35,0.75)]" />
        <div className="mx-auto -mt-1 h-3 w-3 rounded-full bg-neon-gold shadow-[0_0_12px_rgba(232,185,35,0.9)]" />
      </div>

      <div className="relative aspect-square w-full">
        <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_50%_35%,rgba(232,185,35,0.18),transparent_55%),radial-gradient(circle_at_50%_70%,rgba(58,160,255,0.08),transparent_60%)] blur-sm" />
        <svg viewBox={`0 0 ${size} ${size}`} className="relative z-10 h-full w-full drop-shadow-[0_18px_50px_rgba(0,0,0,0.55)]" role="img" aria-label="Roulette wheel">
          <defs>
            <radialGradient id="wheelHub" cx="35%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#2b3a63" />
              <stop offset="100%" stopColor="#0d1528" />
            </radialGradient>
            <linearGradient id="wheelRim" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#f4d168" stopOpacity="0.9" />
              <stop offset="45%" stopColor="#8ea2d8" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#e8b923" stopOpacity="0.8" />
            </linearGradient>
            <filter id="innerShadow" x="-10%" y="-10%" width="120%" height="130%">
              <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#000" floodOpacity="0.45" />
            </filter>
          </defs>

          {/* outer rim */}
          <circle cx={cx} cy={cy} r={outer + 10} fill="#0b1222" stroke="url(#wheelRim)" strokeWidth="5" />
          <circle cx={cx} cy={cy} r={outer + 2} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />

          <g
            style={{
              transform: `rotate(${rotation}deg)`,
              transformOrigin: `${cx}px ${cy}px`,
              transition: animate ? 'transform 5200ms cubic-bezier(0.12, 0.8, 0.08, 1)' : 'none',
            }}
          >
            {slots.map((slot, i) => {
              const start = i * step;
              const end = start + step;
              const mid = start + step / 2;
              const labelPos = polar(cx, cy, labelR, mid);
              const isHit = result?.n === slot.n && result?.color === slot.color && state !== 'betting';
              return (
                <g key={`${slot.n}-${i}`}>
                  <path
                    d={arcPath(cx, cy, inner, outer, start + 0.35, end - 0.35)}
                    fill={SLOT_HEX[slot.color]}
                    stroke={isHit ? '#f4d168' : 'rgba(255,255,255,0.10)'}
                    strokeWidth={isHit ? 2.2 : 1}
                    opacity={result && !isHit && state === 'ended' ? 0.55 : 1}
                  />
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    fill={slotTextColor(slot.color)}
                    fontSize={slot.color === 'green' ? '15' : '13'}
                    fontWeight="800"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
                  >
                    {slot.n}
                  </text>
                </g>
              );
            })}
          </g>

          {/* hub */}
          <circle cx={cx} cy={cy} r={inner + 4} fill="#0a1120" stroke="rgba(232,185,35,0.35)" strokeWidth="2" />
          <circle cx={cx} cy={cy} r={inner - 2} fill="url(#wheelHub)" filter="url(#innerShadow)" />
          <circle cx={cx} cy={cy} r={inner - 18} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
          <text x={cx} y={cy - 6} textAnchor="middle" fill="#e8b923" fontSize="12" fontWeight="800" letterSpacing="2">
            CROW
          </text>
          <text
            x={cx}
            y={cy + 14}
            textAnchor="middle"
            fill={state === 'spinning' ? '#f4d168' : state === 'ended' ? '#19c964' : '#8b9bc0'}
            fontSize="10"
            fontWeight="700"
            letterSpacing="1.5"
          >
            {state === 'spinning' ? 'SPINNING' : state === 'ended' ? 'RESULT' : 'BETTING'}
          </text>
        </svg>

        {/* subtle center shine */}
        <div className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-white/5" />
      </div>

      <div className="mt-3 flex items-center justify-center gap-2 text-[11px] text-slate-500">
        <span className={clsx('inline-block h-1.5 w-1.5 rounded-full', state === 'betting' ? 'bg-neon-green animate-pulse' : state === 'spinning' ? 'bg-neon-gold animate-pulse' : 'bg-slate-500')} />
        {slots.length ? `${slots.length} slots • pointer shows winning slot` : 'Waiting for round data…'}
      </div>
    </div>
  );
}
