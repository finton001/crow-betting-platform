import type { SVGProps } from 'react';
import { NavLink } from 'react-router-dom';
import clsx from 'clsx';
import { Icon } from './Icons';

interface Item {
  to: string;
  icon: (p: SVGProps<SVGSVGElement>) => JSX.Element;
  label: string;
  end?: boolean;
}

const ITEMS: Item[] = [
  { to: '/', icon: Icon.Home, label: 'Home', end: true },
  { to: '/sports', icon: Icon.Sports, label: 'Sports' },
  { to: '/casino', icon: Icon.Casino, label: 'Casino' },
  { to: '/crash', icon: Icon.Crash, label: 'Crash' },
  { to: '/roulette', icon: Icon.Roulette, label: 'Roulette' },
  { to: '/jackpot', icon: Icon.Jackpot, label: 'Jackpot' },
  { to: '/casino/dice', icon: Icon.Dice, label: 'Dice' },
  { to: '/bonus', icon: Icon.Gift, label: 'Rewards' },
];

export default function MobileNav() {
  return (
    <nav className="fixed bottom-0 left-0 z-40 flex w-full items-center gap-1 overflow-x-auto border-t border-white/5 bg-ink-900/95 px-2 py-2 backdrop-blur lg:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {ITEMS.map((it) => (
        <NavLink
          key={it.to}
          to={it.to}
          end={it.end}
          className={({ isActive }) =>
            clsx(
              'flex min-w-[3.6rem] shrink-0 flex-col items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold',
              isActive ? 'bg-white/5 text-neon-violet' : 'text-slate-500'
            )
          }
        >
          <it.icon className="h-5 w-5" />
          <span className="whitespace-nowrap">{it.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
