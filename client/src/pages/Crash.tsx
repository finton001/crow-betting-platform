import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { subscribe } from '../lib/ws';
import { api } from '../lib/api';
import { useStore } from '../store/useStore';
import { Icon } from '../components/Icons';
import type { CrashSnapshot } from '@shared/types';
import { CrashHistoryStrip } from '../components/crash/CrashHistory';
import { CrashGraph } from '../components/crash/CrashGraph';
import { CrashBetPanel, type BetActionState } from '../components/crash/CrashBetPanel';
import { CrashBetSummary, type MyBetState } from '../components/crash/CrashBetSummary';
import { CrashPlayersTable } from '../components/crash/CrashPlayersTable';
import { CrashMyHistory, type MyCrashHistoryEntry } from '../components/crash/CrashMyHistory';
import { CrashFairnessPanel } from '../components/crash/CrashFairnessPanel';

const EMPTY_SNAP: CrashSnapshot = { state: 'betting', multiplier: 1, players: [], history: [] };
const MIN_WAGER = 1;

function parseAutoCashout(raw: string): number | null {
  const v = raw.trim();
  if (!v) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 1.01) return null;
  return Math.round(n * 100) / 100;
}

export default function Crash() {
  const { user, refreshUser, notify } = useStore();
  const [snap, setSnap] = useState<CrashSnapshot>(EMPTY_SNAP);
  const [wager, setWager] = useState<number>(50);
  const [autoCashout, setAutoCashout] = useState('');
  const [bettingBusy, setBettingBusy] = useState(false);
  const [cashingOut, setCashingOut] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [selectedRoundId, setSelectedRoundId] = useState<string | null>(null);
  const [myHistory, setMyHistory] = useState<MyCrashHistoryEntry[]>([]);

  // Local placement state for the current round.
  const [placedRoundId, setPlacedRoundId] = useState<string | null>(null);
  const [placedWager, setPlacedWager] = useState<number | null>(null);
  const [placedAuto, setPlacedAuto] = useState<number | null>(null);
  const [localCashedAt, setLocalCashedAt] = useState<number | null>(null);
  const [localPayout, setLocalPayout] = useState<number | null>(null);

  const prevRoundRef = useRef<string | undefined>(undefined);
  const prevStateRef = useRef<CrashSnapshot['state'] | null>(null);
  const recordedRoundsRef = useRef<Set<string>>(new Set());
  const snapRef = useRef<CrashSnapshot>(EMPTY_SNAP);
  const placedRef = useRef<{ roundId: string | null; wager: number | null; auto: number | null; cashedAt: number | null; payout: number | null }>({
    roundId: null, wager: null, auto: null, cashedAt: null, payout: null,
  });
  const userRef = useRef(user);
  const notifyRef = useRef(notify);
  const refreshUserRef = useRef(refreshUser);

  useEffect(() => { snapRef.current = snap; }, [snap]);
  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { notifyRef.current = notify; }, [notify]);
  useEffect(() => { refreshUserRef.current = refreshUser; }, [refreshUser]);
  useEffect(() => {
    placedRef.current = { roundId: placedRoundId, wager: placedWager, auto: placedAuto, cashedAt: localCashedAt, payout: localPayout };
  }, [placedRoundId, placedWager, placedAuto, localCashedAt, localPayout]);

  // Countdown ticker.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(t);
  }, []);

  const username = user?.username;

  const resetLocalBet = useCallback(() => {
    setPlacedRoundId(null);
    setPlacedWager(null);
    setPlacedAuto(null);
    setLocalCashedAt(null);
    setLocalPayout(null);
  }, []);

  const recordMyRound = useCallback((roundSnap: CrashSnapshot) => {
    const placed = placedRef.current;
    const roundId = roundSnap.roundId;
    if (!roundId || !placed.roundId || placed.roundId !== roundId) return;
    if (recordedRoundsRef.current.has(roundId)) return;

    const name = userRef.current?.username;
    const me = name ? roundSnap.players.find((p) => p.username === name) : undefined;
    if (!me && placed.wager == null) return;

    const wagerVal = me?.wager ?? placed.wager ?? 0;
    const cashedAt = me?.cashedAt ?? placed.cashedAt;
    const bust = Number(roundSnap.bust ?? roundSnap.multiplier);
    const payout = cashedAt ? Math.round(wagerVal * cashedAt * 100) / 100 : (placed.payout ?? 0);
    const profit = cashedAt ? Math.round((payout - wagerVal) * 100) / 100 : -wagerVal;

    recordedRoundsRef.current.add(roundId);
    setMyHistory((prev) => [
      {
        roundId,
        wager: wagerVal,
        cashedAt: cashedAt ?? null,
        bust,
        payout: cashedAt ? payout : 0,
        profit,
        at: Date.now(),
      },
      ...prev,
    ].slice(0, 20));
  }, []);

  const handleSnapshot = useCallback((next: CrashSnapshot) => {
    const prevRoundId = prevRoundRef.current;
    const nextRoundId = next.roundId;

    // New round: if we had a placed bet on previous round but missed crash record, try to recover from history.
    if (nextRoundId && prevRoundId && nextRoundId !== prevRoundId) {
      const placed = placedRef.current;
      if (placed.roundId === prevRoundId && !recordedRoundsRef.current.has(prevRoundId)) {
        const hist = next.history.find((h) => h.roundId === prevRoundId);
        if (hist) {
          // Synthesize a crashed snapshot for recording.
          recordMyRound({
            ...snapRef.current,
            roundId: prevRoundId,
            state: 'crashed',
            bust: hist.bust,
            multiplier: hist.bust,
          });
        }
      }
      resetLocalBet();
      setCashingOut(false);
    }

    // Reset local bet if it belongs to a different round.
    if (next.state === 'betting' && placedRef.current.roundId && nextRoundId && placedRef.current.roundId !== nextRoundId) {
      resetLocalBet();
    }

    // Record completed round when crash is observed for our placed round.
    if (next.state === 'crashed' && nextRoundId && placedRef.current.roundId === nextRoundId) {
      recordMyRound(next);
    }

    prevRoundRef.current = nextRoundId;
    prevStateRef.current = next.state;
    setSnap(next);
  }, [recordMyRound, resetLocalBet]);

  // Initial hydrate + WS subscription (stable; uses refs for mutable values).
  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        const s = await api.crashState();
        if (!mounted) return;
        prevRoundRef.current = s.roundId;
        prevStateRef.current = s.state;
        setSnap(s);
      } catch (e) {
        if (!mounted) return;
        notifyRef.current((e as Error).message || 'Failed to load crash state', 'error');
      }
    })();

    const unsub = subscribe('crash', (frame) => {
      if (!mounted) return;
      if (frame.type === 'state') {
        handleSnapshot(frame.data as CrashSnapshot);
      } else if (frame.type === 'tick') {
        const data = frame.data as { multiplier?: number };
        if (typeof data?.multiplier !== 'number' || !Number.isFinite(data.multiplier)) return;
        const mult = data.multiplier;
        setSnap((prev) => {
          if (prev.state !== 'running') return prev;
          return { ...prev, multiplier: mult };
        });
      } else if (frame.type === 'cashout') {
        const data = frame.data as { username?: string; multiplier?: number; payout?: number };
        if (!data || typeof data.username !== 'string') return;
        const name = userRef.current?.username;
        if (name && data.username === name) {
          const m = typeof data.multiplier === 'number' ? data.multiplier : 0;
          const p = typeof data.payout === 'number' ? data.payout : 0;
          setLocalCashedAt(m);
          setLocalPayout(p);
          setCashingOut(false);
          notifyRef.current(`Cashed out at ${m.toFixed(2)}x (+${p.toFixed(2)})`, 'success');
          void refreshUserRef.current();
        }
        // Reflect cashout in local player list for immediate UI feedback.
        setSnap((prev) => {
          if (prev.state !== 'running') return prev;
          const idx = prev.players.findIndex((pl) => pl.username === data.username);
          if (idx === -1) return prev;
          const existing = prev.players[idx];
          if (existing.cashedAt != null) return prev;
          const cashedAt = typeof data.multiplier === 'number' ? data.multiplier : existing.cashedAt;
          if (cashedAt == null) return prev;
          const nextPlayers = prev.players.slice();
          nextPlayers[idx] = { ...existing, cashedAt };
          return { ...prev, players: nextPlayers };
        });
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, [handleSnapshot]);

  // Derive my bet from snapshot + local placement.
  const myServerEntry = useMemo(() => {
    if (!username) return undefined;
    return snap.players.find((p) => p.username === username);
  }, [snap.players, username]);

  const myBet: MyBetState = useMemo(() => {
    const inCurrentRound = !!snap.roundId && placedRoundId === snap.roundId;
    const hasServerBet = !!myServerEntry;
    const hasBet = hasServerBet || (inCurrentRound && placedWager != null);

    if (!hasBet) {
      if ((snap.state === 'running' || snap.state === 'crashed') && !inCurrentRound) {
        return { status: snap.state === 'running' ? 'missed' : 'none', wager: 0, autoCashout: null, cashedAt: null, payout: null };
      }
      return { status: 'none', wager: 0, autoCashout: null, cashedAt: null, payout: null };
    }

    const wagerVal = myServerEntry?.wager ?? placedWager ?? 0;
    const autoVal = inCurrentRound ? placedAuto : null;
    const cashedAt = myServerEntry?.cashedAt ?? (inCurrentRound ? localCashedAt : null);
    const payout = cashedAt ? Math.round(wagerVal * cashedAt * 100) / 100 : (inCurrentRound ? localPayout : null);

    if (cashedAt != null) {
      return { status: 'cashed', wager: wagerVal, autoCashout: autoVal, cashedAt, payout };
    }
    if (snap.state === 'crashed') {
      return { status: 'busted', wager: wagerVal, autoCashout: autoVal, cashedAt: null, payout: 0 };
    }
    if (snap.state === 'running') {
      return { status: 'active', wager: wagerVal, autoCashout: autoVal, cashedAt: null, payout: null };
    }
    return { status: 'placed', wager: wagerVal, autoCashout: autoVal, cashedAt: null, payout: null };
  }, [localCashedAt, localPayout, myServerEntry, placedAuto, placedRoundId, placedWager, snap.roundId, snap.state]);

  const balance = Number(user?.balance ?? 0);

  const placeBet = async () => {
    const w = Math.floor(Number(wager) * 100) / 100;
    const auto = parseAutoCashout(autoCashout);

    if (!Number.isFinite(w) || w < MIN_WAGER) {
      notify(`Minimum bet is ${MIN_WAGER.toFixed(2)}`, 'error');
      return;
    }
    if (w > balance) {
      notify('Insufficient balance for this bet', 'error');
      return;
    }
    if (autoCashout.trim() && auto == null) {
      notify('Auto cash-out must be at least 1.01x', 'error');
      return;
    }
    if (snap.state !== 'betting') {
      notify('Betting is closed for this round', 'error');
      return;
    }
    if (myBet.status === 'placed' || myBet.status === 'active') {
      notify('You already have a bet in this round', 'error');
      return;
    }

    setBettingBusy(true);
    try {
      const next = await api.crashBet(w, auto);
      setPlacedRoundId(next.roundId ?? snap.roundId ?? null);
      setPlacedWager(w);
      setPlacedAuto(auto);
      setLocalCashedAt(null);
      setLocalPayout(null);
      handleSnapshot(next);
      await refreshUser();
      notify(auto ? `Bet placed (${w.toFixed(2)}) — auto ${auto.toFixed(2)}x` : `Bet placed (${w.toFixed(2)})`, 'success');
    } catch (e) {
      notify((e as Error).message || 'Could not place bet', 'error');
    } finally {
      setBettingBusy(false);
    }
  };

  const doCashout = async () => {
    if (snap.state !== 'running' || myBet.status !== 'active') return;
    setCashingOut(true);
    try {
      const r = await api.crashCashout();
      const mult = Number(r.multiplier);
      const payout = Number(r.payout);
      setLocalCashedAt(mult);
      setLocalPayout(payout);
      notify(`Cashed out at ${mult.toFixed(2)}x (+${payout.toFixed(2)})`, 'success');
      await refreshUser();
      // Optimistically mark our player as cashed out.
      setSnap((prev) => {
        if (!username) return prev;
        const idx = prev.players.findIndex((p) => p.username === username);
        if (idx === -1) return prev;
        const existing = prev.players[idx];
        if (!existing || existing.cashedAt != null) return prev;
        const nextPlayers = prev.players.slice();
        nextPlayers[idx] = { ...existing, cashedAt: mult };
        return { ...prev, players: nextPlayers };
      });
    } catch (e) {
      notify((e as Error).message || 'Cashout failed', 'error');
    } finally {
      setCashingOut(false);
    }
  };

  const action: BetActionState = useMemo(() => {
    if (snap.state === 'betting') {
      if (myBet.status === 'placed') return { kind: 'placed' };
      return { kind: 'place', label: 'Place Bet', disabled: bettingBusy };
    }
    if (snap.state === 'running') {
      if (myBet.status === 'active') {
        return {
          kind: 'cashout',
          multiplier: snap.multiplier,
          potentialWin: Math.round(myBet.wager * snap.multiplier * 100) / 100,
        };
      }
      if (myBet.status === 'cashed') return { kind: 'cashed' };
      return { kind: 'missed' };
    }
    return { kind: 'waiting' };
  }, [bettingBusy, myBet.status, myBet.wager, snap.multiplier, snap.state]);

  const selectedHistory = useMemo(
    () => snap.history.find((h) => h.roundId === selectedRoundId) ?? null,
    [snap.history, selectedRoundId]
  );
  const lastHistory = snap.history[0] ?? null;

  const onHalf = () => setWager((w) => Math.max(MIN_WAGER, Math.floor((Number(w || 0) / 2) * 100) / 100));
  const onDouble = () => setWager((w) => Math.max(MIN_WAGER, Math.floor(Number(w || 0) * 2 * 100) / 100));
  const onMax = () => setWager(() => Math.max(MIN_WAGER, Math.floor(balance * 100) / 100));

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-white">
          <Icon.Crash className="h-6 w-6 text-neon-purple" />
          Crash
        </h1>
        <span className="chip border border-white/5 bg-ink-800 text-slate-400">Provably Fair</span>
        <span className="chip border border-neon-purple/20 bg-neon-purple/10 text-neon-violet">Real-time</span>
      </div>

      <CrashHistoryStrip
        history={snap.history}
        selectedId={selectedRoundId}
        onSelect={(id) => setSelectedRoundId((prev) => (prev === id ? null : id))}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <CrashGraph snap={snap} now={now} />

          <CrashBetSummary bet={myBet} currentMultiplier={snap.multiplier} roundState={snap.state} />

          <CrashPlayersTable
            players={snap.players}
            currentUsername={username}
            state={snap.state}
            currentMultiplier={snap.multiplier}
          />

          <div className="grid gap-5 lg:grid-cols-2">
            <CrashMyHistory entries={myHistory} />
            <CrashFairnessPanel
              snap={snap}
              selected={selectedHistory}
              last={lastHistory}
              onClearSelection={() => setSelectedRoundId(null)}
            />
          </div>
        </div>

        <aside className="space-y-4">
          <CrashBetPanel
            wager={wager}
            setWager={(n) => setWager(Number.isFinite(n) ? n : 0)}
            autoCashout={autoCashout}
            setAutoCashout={setAutoCashout}
            balance={balance}
            action={action}
            busy={bettingBusy || cashingOut}
            onPlace={placeBet}
            onCashout={doCashout}
            onHalf={onHalf}
            onDouble={onDouble}
            onMax={onMax}
          />

          <div className="panel p-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-bold text-white">
              <Icon.Shield className="h-4 w-4 text-neon-green" />
              How it works
            </div>
            <ul className="space-y-2 text-xs leading-relaxed text-slate-400">
              <li><span className="text-slate-200">1.</span> Place a bet during the betting window.</li>
              <li><span className="text-slate-200">2.</span> The multiplier climbs from 1.00x.</li>
              <li><span className="text-slate-200">3.</span> Cash out before the crash to win <span className="font-mono text-neon-green">wager x multiplier</span>.</li>
              <li><span className="text-slate-200">4.</span> If it crashes first, the bet is lost. Auto cash-out can exit for you.</li>
            </ul>
          </div>

          <div className="panel p-4 text-xs text-slate-400">
            <div className="mb-2 text-sm font-bold text-white">Round details</div>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span>Round ID</span>
                <span className="max-w-[180px] truncate font-mono text-slate-200">{snap.roundId ?? '—'}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>State</span>
                <span className="font-mono uppercase text-slate-200">{snap.state}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>Players</span>
                <span className="font-mono text-slate-200">{snap.players.length}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>Hash</span>
                <span className="max-w-[180px] truncate font-mono text-slate-200">{snap.hash ? `${snap.hash.slice(0, 16)}…` : '—'}</span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
