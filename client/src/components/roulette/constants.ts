import type { RouletteSlot } from '@shared/types';

export const COLOR_META: Record<RouletteSlot['color'], { label: string; payout: string; multiplier: number; chip: string; text: string; bg: string; ring: string; soft: string; hex: string }> = {
  red: {
    label: 'Red',
    payout: '2×',
    multiplier: 2,
    chip: 'bg-neon-red/15 text-neon-red ring-1 ring-neon-red/30',
    text: 'text-neon-red',
    bg: 'bg-neon-red',
    ring: 'ring-neon-red/40',
    soft: 'bg-neon-red/10 border-neon-red/25',
    hex: '#ff4d6a',
  },
  green: {
    label: 'Green',
    payout: '14×',
    multiplier: 14,
    chip: 'bg-neon-green/15 text-neon-green ring-1 ring-neon-green/30',
    text: 'text-neon-green',
    bg: 'bg-neon-green',
    ring: 'ring-neon-green/40',
    soft: 'bg-neon-green/10 border-neon-green/25',
    hex: '#19c964',
  },
  black: {
    label: 'Black',
    payout: '2×',
    multiplier: 2,
    chip: 'bg-white/10 text-slate-200 ring-1 ring-white/15',
    text: 'text-slate-200',
    bg: 'bg-ink-700',
    ring: 'ring-white/15',
    soft: 'bg-ink-800/80 border-white/10',
    hex: '#33406a',
  },
};

export const SLOT_HEX: Record<RouletteSlot['color'], string> = {
  red: '#e34b5f',
  black: '#1f2b4d',
  green: '#19b86a',
};

export function slotTextColor(color: RouletteSlot['color']): string {
  return color === 'black' ? '#d7deee' : '#ffffff';
}
