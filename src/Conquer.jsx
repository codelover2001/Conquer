import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Play, Pause, RotateCcw, SkipForward, Bell, BellOff, Plus, X,
  Coffee, Zap, Hourglass, Brain, CheckCircle2,
  Sparkles, Trash2, Flame, Inbox, Layers, ChevronRight,
} from 'lucide-react';

// ============ CONSTANTS ============
const C = {
  bg: '#1a1714', surface: '#221d19', elevated: '#2a241f',
  text: '#e8dfd3', textDim: '#9a8f80', textFaint: '#5e544a',
  frog: '#d97751', easy: '#c2a878', success: '#7a8b6b', vault: '#a89bc9',
  border: '#3a322b', borderSoft: '#2e2823',
};
const SRS_INTERVALS = [1, 3, 7, 14, 30, 60];
const KEY_DAILY = 'conquer_v2_daily';
const KEY_RECALL = 'conquer_v2_recall';
const KEY_VAULT = 'conquer_v2_vault';

// ============ UTILITIES ============
const today = () => new Date().toISOString().slice(0, 10);
const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); };
const addDays = (date, n) => { const d = new Date(date); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const daysUntil = (date) => Math.round((new Date(date) - new Date(today())) / 86400000);
const uid = () => Math.random().toString(36).slice(2, 9);
const fmtMSS = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const fmtDate = () => new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
const isPastHHMM = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); const n = new Date(); return h < n.getHours() || (h === n.getHours() && m < n.getMinutes()); };

const storageGet = async (key) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};
const storageSet = async (key, val) => {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (e) {
    console.warn('Storage set failed', e);
  }
};

// ============ MAIN APP ============
export default function ConquerApp() {
  // --- DAILY STATE ---
  const [hydrated, setHydrated] = useState(false);
  const [date, setDate] = useState(today());
  const [intention, setIntention] = useState('');
  const [tasks, setTasks] = useState([]);
  const [inbox, setInbox] = useState([]);
  const [preset, setPreset] = useState({ work: 90, brk: 20 });
  const [sessionsToday, setSessionsToday] = useState(0);
  const [focusMinutesToday, setFocusMinutesToday] = useState(0);
  const [streak, setStreak] = useState(0);
  const [lastSessionDate, setLastSessionDate] = useState(null);
  const [soundOn, setSoundOn] = useState(true);
  const [dismissedGapIds, setDismissedGapIds] = useState([]);

  // --- RECALL & VAULT ---
  const [recallLog, setRecallLog] = useState([]);
  const [vault, setVault] = useState([]);

  // --- TIMER STATE ---
  const [phase, setPhase] = useState('work'); // 'work' | 'brk'
  const [running, setRunning] = useState(false);
  const [remainingSec, setRemainingSec] = useState(90 * 60);
  const endAtRef = useRef(null);
  const intervalRef = useRef(null);

  // --- UI STATE ---
  const [activeTab, setActiveTab] = useState('inbox'); // 'inbox' | 'recall' | 'vault'
  const [overlay, setOverlay] = useState(null); // {type, props}
  const [pendingTag, setPendingTag] = useState(null);
  const audioRef = useRef(null);

  // ============ HYDRATE ============
  useEffect(() => {
    (async () => {
      const daily = await storageGet(KEY_DAILY);
      const rec = await storageGet(KEY_RECALL);
      const vlt = await storageGet(KEY_VAULT);

      if (rec && Array.isArray(rec)) setRecallLog(rec);
      if (vlt && Array.isArray(vlt)) setVault(vlt);

      if (daily) {
        if (daily.date !== today()) {
          // New day: reset daily fields, evaluate streak
          if (daily.lastSessionDate && daily.lastSessionDate !== yesterday() && daily.lastSessionDate !== today()) {
            setStreak(0);
          } else {
            setStreak(daily.streak || 0);
          }
          setLastSessionDate(daily.lastSessionDate || null);
          setInbox(daily.inbox || []);
          setPreset(daily.preset || { work: 90, brk: 20 });
          setSoundOn(daily.soundOn !== false);
          setDismissedGapIds([]); // fresh dismiss list each day
        } else {
          setIntention(daily.intention || '');
          setTasks(daily.tasks || []);
          setInbox(daily.inbox || []);
          setPreset(daily.preset || { work: 90, brk: 20 });
          setSessionsToday(daily.sessionsToday || 0);
          setFocusMinutesToday(daily.focusMinutesToday || 0);
          setStreak(daily.streak || 0);
          setLastSessionDate(daily.lastSessionDate || null);
          setSoundOn(daily.soundOn !== false);
          setDismissedGapIds(daily.dismissedGapIds || []);
        }
      }
      setHydrated(true);
    })();
  }, []);

  // ============ PERSIST ============
  useEffect(() => {
    if (!hydrated) return;
    const t = setTimeout(() => {
      storageSet(KEY_DAILY, {
        date: today(), intention, tasks, inbox, preset,
        sessionsToday, focusMinutesToday, streak, lastSessionDate, soundOn, dismissedGapIds,
      });
    }, 350);
    return () => clearTimeout(t);
  }, [hydrated, intention, tasks, inbox, preset, sessionsToday, focusMinutesToday, streak, lastSessionDate, soundOn, dismissedGapIds]);

  useEffect(() => { if (hydrated) storageSet(KEY_RECALL, recallLog); }, [hydrated, recallLog]);
  useEffect(() => { if (hydrated) storageSet(KEY_VAULT, vault); }, [hydrated, vault]);

  // ============ TIMER ============
  useEffect(() => {
    setRemainingSec((phase === 'work' ? preset.work : preset.brk) * 60);
  }, [preset, phase]);

  const tick = useCallback(() => {
    if (!endAtRef.current) return;
    const rem = Math.max(0, Math.round((endAtRef.current - Date.now()) / 1000));
    setRemainingSec(rem);
    if (rem <= 0) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
      endAtRef.current = null;
      setRunning(false);
      onPhaseEnd();
    }
  }, [phase]);

  useEffect(() => {
    if (running) {
      tick();
      intervalRef.current = setInterval(tick, 500);
      return () => clearInterval(intervalRef.current);
    }
  }, [running, tick]);

  // Tab title
  useEffect(() => {
    document.title = running
      ? `${fmtMSS(remainingSec)} · ${phase === 'work' ? 'Focus' : 'Break'} — Conquer`
      : 'Conquer — Focus Engine';
  }, [running, remainingSec, phase]);

  const startTimer = () => {
    if (running) {
      // pause
      clearInterval(intervalRef.current);
      const rem = Math.max(0, Math.round((endAtRef.current - Date.now()) / 1000));
      setRemainingSec(rem);
      endAtRef.current = null;
      setRunning(false);
    } else {
      endAtRef.current = Date.now() + remainingSec * 1000;
      setRunning(true);
    }
  };
  const resetTimer = () => {
    clearInterval(intervalRef.current);
    endAtRef.current = null;
    setRunning(false);
    setPhase('work');
    setRemainingSec(preset.work * 60);
  };
  const skipPhase = () => {
    clearInterval(intervalRef.current);
    endAtRef.current = null;
    setRunning(false);
    onPhaseEnd();
  };

  const onPhaseEnd = () => {
    beep();
    if (phase === 'work') {
      // Tally session
      const minutes = preset.work;
      setSessionsToday((n) => n + 1);
      setFocusMinutesToday((m) => m + minutes);
      setStreak((s) => {
        if (lastSessionDate === today()) return s;
        if (lastSessionDate === yesterday()) return s + 1;
        return 1;
      });
      setLastSessionDate(today());
      // Prompt for active recall
      setOverlay({ type: 'recall' });
      setPhase('brk');
      setRemainingSec(preset.brk * 60);
    } else {
      setPhase('work');
      setRemainingSec(preset.work * 60);
    }
  };

  // ============ TASK OPS ============
  const addTask = (name, tag, deadline) => {
    if (!name.trim()) return;
    setTasks((ts) => {
      const next = [...ts];
      if (tag === 'frog') next.forEach((t) => { if (t.tag === 'frog') t.tag = null; });
      if (tag === 'easy') next.forEach((t) => { if (t.tag === 'easy') t.tag = null; });
      next.push({ id: uid(), name: name.trim(), tag, deadline, done: false });
      return next;
    });
  };
  const toggleTask = (id) => setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  const deleteTask = (id) => setTasks((ts) => ts.filter((t) => t.id !== id));

  // ============ RECALL OPS ============
  const saveRecall = ({ items, gap, vaultId }) => {
    const entry = {
      id: uid(),
      date: today(),
      sessionN: sessionsToday, // already incremented
      items: items.filter((x) => x.trim()),
      gap: gap.trim(),
      vaultId: vaultId || null,
    };
    setRecallLog((log) => [entry, ...log]);
    if (vaultId) {
      // mark this vault topic as "studied today" — bumps next review per SRS
      setVault((v) => v.map((t) => (t.id === vaultId ? scheduleAfterReview(t, 'good') : t)));
    }
  };

  // ============ VAULT OPS ============
  const addVault = (name) => {
    if (!name.trim()) return;
    const item = {
      id: uid(),
      name: name.trim(),
      addedDate: today(),
      lastReview: today(),
      reviewCount: 0,
      nextReview: addDays(today(), SRS_INTERVALS[0]),
      history: [{ date: today(), result: 'added' }],
    };
    setVault((v) => [item, ...v]);
  };
  const scheduleAfterReview = (item, result) => {
    const newCount = result === 'failed' ? 0 : Math.min(item.reviewCount + 1, SRS_INTERVALS.length - 1);
    const interval = SRS_INTERVALS[newCount];
    return {
      ...item,
      reviewCount: newCount,
      lastReview: today(),
      nextReview: addDays(today(), interval),
      history: [...item.history, { date: today(), result }],
    };
  };
  const reviewVault = (id, result) => setVault((v) => v.map((t) => (t.id === id ? scheduleAfterReview(t, result) : t)));
  const deleteVault = (id) => setVault((v) => v.filter((t) => t.id !== id));

  // ============ SUGGESTIONS (gaps + due reviews) ============
  const suggestions = useMemo(() => {
    const yest = yesterday();
    const tdy = today();
    const recentGaps = recallLog
      .filter((r) => r.gap && (r.date === yest || r.date === tdy) && !dismissedGapIds.includes(r.id))
      .map((r) => ({ kind: 'gap', id: r.id, label: r.gap, sourceDate: r.date }));
    const dueReviews = vault
      .filter((t) => t.nextReview <= tdy)
      .map((t) => ({ kind: 'review', id: t.id, label: t.name, due: daysUntil(t.nextReview), count: t.reviewCount }));
    return [...recentGaps, ...dueReviews];
  }, [recallLog, vault, dismissedGapIds]);

  const dismissSuggestion = (s) => {
    if (s.kind === 'gap') setDismissedGapIds((ids) => [...ids, s.id]);
  };
  const promoteSuggestion = (s) => {
    if (s.kind === 'gap') {
      addTask(s.label, null, null);
      dismissSuggestion(s);
    } else if (s.kind === 'review') {
      addTask(`Review (from memory): ${s.label}`, null, null);
    }
  };

  // ============ SOUND ============
  const beep = () => {
    if (!soundOn) return;
    try {
      if (!audioRef.current) audioRef.current = new (window.AudioContext || window.webkitAudioContext)();
      const ctx = audioRef.current;
      const play = (freq, delay, dur) => {
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.connect(g); g.connect(ctx.destination); o.frequency.value = freq;
        const t0 = ctx.currentTime + delay;
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(0.15, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
        o.start(t0); o.stop(t0 + dur);
      };
      play(660, 0, 0.5); play(880, 0.18, 0.6);
    } catch {}
  };

  // ============ DERIVED ============
  const sortedTasks = useMemo(() => {
    const rank = (t) => (t.done ? 99 : t.tag === 'frog' ? 0 : t.tag === 'easy' ? 1 : 2);
    return [...tasks].sort((a, b) => {
      const r = rank(a) - rank(b);
      if (r !== 0) return r;
      if (a.deadline && b.deadline) return a.deadline.localeCompare(b.deadline);
      if (a.deadline) return -1; if (b.deadline) return 1;
      return 0;
    });
  }, [tasks]);

  const dueReviewCount = vault.filter((t) => t.nextReview <= today()).length;

  if (!hydrated) {
    return <div style={{ background: C.bg, minHeight: '100vh' }} />;
  }

  // ============ RENDER ============
  return (
    <div style={{ background: C.bg, color: C.text, minHeight: '100vh', fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontSize: 14 }}>
      <FontsAndStyles />

      <div className="max-w-7xl mx-auto px-5 sm:px-7 py-8 relative">
        {/* TOPBAR */}
        <div className="flex justify-between items-baseline pb-5 mb-7 border-b" style={{ borderColor: C.borderSoft }}>
          <div style={{ fontFamily: "'Instrument Serif', serif", fontStyle: 'italic', fontSize: 38, lineHeight: 1 }}>
            Conquer<span style={{ color: C.frog }}>.</span>
          </div>
          <div className="flex gap-6 items-baseline" style={{ color: C.textDim, fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            <div>{fmtDate()}</div>
            <div style={{ color: C.easy }} className="flex items-center gap-1.5">
              <Flame size={12} />
              {streak} day streak
            </div>
            <button onClick={() => setSoundOn((s) => !s)} className="hover:opacity-100 opacity-70 transition-opacity" style={{ color: C.text }}>
              {soundOn ? <Bell size={14} /> : <BellOff size={14} />}
            </button>
          </div>
        </div>

        {/* INTENTION */}
        <div className="mb-7">
          <label style={{ fontSize: 10, letterSpacing: '0.15em', textTransform: 'uppercase', color: C.textFaint }} className="block mb-1.5">
            Today, I will
          </label>
          <input
            value={intention} onChange={(e) => setIntention(e.target.value)} maxLength={160}
            placeholder="one sentence — what does winning today look like?"
            className="w-full bg-transparent border-0 border-b border-dashed pb-2 outline-none transition-colors focus:border-solid"
            style={{ borderColor: C.border, color: C.text, fontFamily: "'Instrument Serif', serif", fontStyle: 'italic', fontSize: 20 }}
          />
        </div>

        {/* MAIN GRID */}
        <div className="conquer-grid">
          <div>
            <PlanColumn
              suggestions={suggestions}
              tasks={sortedTasks}
              onPromote={promoteSuggestion}
              onDismiss={dismissSuggestion}
              onToggle={toggleTask}
              onDelete={deleteTask}
              onAdd={addTask}
              pendingTag={pendingTag}
              setPendingTag={setPendingTag}
            />
          </div>

          <TimerColumn
            phase={phase} running={running} remainingSec={remainingSec} preset={preset}
            onStart={startTimer} onReset={resetTimer} onSkip={skipPhase} onPreset={setPreset}
            onChai={() => !running && startTimer()}
            onFourMin={() => setOverlay({ type: 'countdown', props: { seconds: 240, title: '4-minute rule', text: 'No more bargaining. When this hits zero, you begin.' } })}
            onFiveSec={() => setOverlay({ type: 'fivesec' })}
          />

          <RightTabs
            activeTab={activeTab} setActiveTab={setActiveTab}
            inbox={inbox} setInbox={setInbox}
            recallLog={recallLog} vault={vault}
            dueReviewCount={dueReviewCount}
            onAddVault={addVault} onReviewVault={(id) => setOverlay({ type: 'reviewVault', props: { id } })}
            onDeleteVault={deleteVault}
          />
        </div>

        {/* STATS */}
        <div className="mt-9 pt-6 flex gap-12 justify-center flex-wrap border-t" style={{ borderColor: C.borderSoft }}>
          <Stat num={sessionsToday} label="Sessions today" />
          <Stat num={focusMinutesToday >= 60 ? `${Math.floor(focusMinutesToday / 60)}h ${focusMinutesToday % 60}m` : `${focusMinutesToday}m`} label="Focus today" />
          <Stat num={streak} label="Day streak" />
          <Stat num={vault.length} label="Vault topics" />
          <Stat num={recallLog.filter((r) => r.date === today()).length} label="Recalls today" />
        </div>
      </div>

      {/* OVERLAYS */}
      {overlay?.type === 'recall' && (
        <RecallOverlay
          vault={vault}
          onSubmit={(data) => { saveRecall(data); setOverlay(null); }}
          onSkip={() => setOverlay(null)}
        />
      )}
      {overlay?.type === 'countdown' && (
        <CountdownOverlay
          {...overlay.props}
          onComplete={() => { setOverlay(null); if (!running) startTimer(); }}
          onCancel={() => setOverlay(null)}
        />
      )}
      {overlay?.type === 'fivesec' && (
        <FiveSecOverlay onComplete={() => { setOverlay(null); if (!running) startTimer(); }} />
      )}
      {overlay?.type === 'reviewVault' && (
        <ReviewVaultOverlay
          item={vault.find((v) => v.id === overlay.props.id)}
          onResult={(result) => { reviewVault(overlay.props.id, result); setOverlay(null); }}
          onCancel={() => setOverlay(null)}
        />
      )}
    </div>
  );
}

// ============ STYLE / FONTS ============
function FontsAndStyles() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@300;400;500;600&display=swap');
      body { background: ${C.bg}; }
      input::placeholder, textarea::placeholder { color: ${C.textFaint}; opacity: 1; }
      input[type="time"] { color-scheme: dark; }
      .scrollbar-thin::-webkit-scrollbar { width: 6px; }
      .scrollbar-thin::-webkit-scrollbar-track { background: transparent; }
      .scrollbar-thin::-webkit-scrollbar-thumb { background: ${C.border}; border-radius: 3px; }
      .grain::before {
        content:''; position: fixed; inset:0; pointer-events:none; z-index:1;
        background-image: radial-gradient(rgba(255,255,255,0.012) 1px, transparent 1px);
        background-size: 3px 3px;
      }
      .fade-in { animation: fadein 0.2s ease-out; }
      @keyframes fadein { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
      .pulse-bg { animation: pulsebg 2s ease-in-out infinite; }
      @keyframes pulsebg { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
      .conquer-grid { display: grid; gap: 28px; grid-template-columns: minmax(0, 1fr); }
      @media (min-width: 1024px) {
        .conquer-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr) minmax(0, 1fr); }
      }
    `}</style>
  );
}

// ============ SUB-COMPONENTS ============

function Stat({ num, label }) {
  return (
    <div className="text-center">
      <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 36, lineHeight: 1 }}>{num}</div>
      <div style={{ fontSize: 10, letterSpacing: '0.15em', textTransform: 'uppercase', color: C.textFaint, marginTop: 8 }}>{label}</div>
    </div>
  );
}

function ColTitle({ children, hint }) {
  return (
    <div className="mb-3.5 flex items-baseline justify-between">
      <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 22, fontStyle: 'italic' }}>{children}</div>
      {hint && <div style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: C.textFaint }}>{hint}</div>}
    </div>
  );
}

function PlanColumn({ suggestions, tasks, onPromote, onDismiss, onToggle, onDelete, onAdd, pendingTag, setPendingTag }) {
  const [name, setName] = useState('');
  const [deadline, setDeadline] = useState('');

  const submit = () => {
    if (!name.trim()) return;
    onAdd(name, pendingTag, deadline || null);
    setName(''); setDeadline(''); setPendingTag(null);
  };

  return (
    <div>
      <ColTitle hint="Frog · Easy ≤15m">Today's Plan</ColTitle>

      {/* SUGGESTIONS */}
      {suggestions.length > 0 && (
        <div className="mb-4 p-3 rounded-md fade-in" style={{ background: 'rgba(168, 155, 201, 0.06)', border: `1px solid ${C.vault}33` }}>
          <div className="flex items-center gap-1.5 mb-2" style={{ fontSize: 10, letterSpacing: '0.15em', textTransform: 'uppercase', color: C.vault }}>
            <Sparkles size={11} /> Suggested for today
          </div>
          <div className="space-y-1.5">
            {suggestions.map((s) => (
              <div key={`${s.kind}-${s.id}`} className="flex items-center gap-2 text-sm" style={{ color: C.textDim }}>
                <span style={{ fontSize: 9, letterSpacing: '0.1em', textTransform: 'uppercase', padding: '2px 6px', borderRadius: 3, background: s.kind === 'gap' ? `${C.frog}22` : `${C.vault}22`, color: s.kind === 'gap' ? C.frog : C.vault }}>
                  {s.kind === 'gap' ? 'Gap' : `Review · ${s.count}`}
                </span>
                <span className="flex-1 truncate">{s.label}</span>
                <button onClick={() => onPromote(s)} className="opacity-60 hover:opacity-100 transition-opacity" title="Add to today">
                  <Plus size={14} />
                </button>
                <button onClick={() => onDismiss(s)} className="opacity-40 hover:opacity-100 transition-opacity" title="Dismiss">
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TASKS */}
      <div className="space-y-2">
        {tasks.length === 0 ? (
          <div className="text-center py-6 italic" style={{ color: C.textFaint, fontFamily: "'Instrument Serif', serif", fontSize: 14 }}>
            No tasks yet — pick your frog and easy starter first.
          </div>
        ) : (
          tasks.map((t) => <TaskRow key={t.id} task={t} onToggle={() => onToggle(t.id)} onDelete={() => onDelete(t.id)} />)
        )}
      </div>

      {/* ADD TASK */}
      <div className="mt-3 p-3 rounded-md" style={{ background: C.surface, border: `1px dashed ${C.border}` }}>
        <input
          value={name} onChange={(e) => setName(e.target.value)} maxLength={140}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          placeholder="+ Add task..."
          className="w-full bg-transparent outline-none text-sm py-1"
          style={{ color: C.text }}
        />
        <div className="flex gap-1.5 mt-2.5 flex-wrap items-center">
          <TagBtn active={pendingTag === 'frog'} onClick={() => setPendingTag(pendingTag === 'frog' ? null : 'frog')} color={C.frog}>🐸 Frog</TagBtn>
          <TagBtn active={pendingTag === 'easy'} onClick={() => setPendingTag(pendingTag === 'easy' ? null : 'easy')} color={C.easy}>⤴ Easy</TagBtn>
          <input
            type="time" value={deadline} onChange={(e) => setDeadline(e.target.value)}
            className="text-xs px-1.5 py-1 rounded outline-none"
            style={{ background: C.elevated, border: `1px solid ${C.border}`, color: C.text }}
            title="Deadline (Parkinson's)"
          />
          <button onClick={submit}
            className="ml-auto px-3 py-1.5 rounded text-xs font-medium"
            style={{ background: C.text, color: C.bg, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
            Add
          </button>
        </div>
      </div>
    </div>
  );
}

function TagBtn({ active, onClick, color, children }) {
  return (
    <button
      onClick={onClick}
      className="px-2 py-1 rounded text-xs transition-all"
      style={{
        fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase',
        background: active ? color : 'transparent',
        color: active ? C.bg : C.textDim,
        border: `1px solid ${active ? color : C.border}`,
      }}
    >
      {children}
    </button>
  );
}

function TaskRow({ task, onToggle, onDelete }) {
  const overdue = task.deadline && !task.done && isPastHHMM(task.deadline);
  const accent = task.tag === 'frog' ? C.frog : task.tag === 'easy' ? C.easy : null;
  const bg = task.tag === 'frog'
    ? `linear-gradient(180deg, ${C.frog}14 0%, ${C.surface} 60%)`
    : task.tag === 'easy'
    ? `linear-gradient(180deg, ${C.easy}14 0%, ${C.surface} 60%)`
    : C.surface;

  return (
    <div className="group rounded-md p-3 transition-all" style={{ background: bg, border: `1px solid ${accent ? accent + '55' : C.borderSoft}`, opacity: task.done ? 0.42 : 1 }}>
      <div className="flex items-start gap-2.5">
        <button
          onClick={onToggle}
          className="mt-0.5 w-[18px] h-[18px] rounded-full transition-all flex items-center justify-center"
          style={{
            border: `1.5px solid ${task.done ? C.success : C.textFaint}`,
            background: task.done ? C.success : 'transparent',
          }}
        >
          {task.done && <CheckCircle2 size={11} style={{ color: C.bg }} strokeWidth={3} />}
        </button>
        <div className="flex-1 min-w-0">
          {task.tag === 'frog' && (
            <span className="inline-block mb-1 px-1.5 py-0.5 rounded text-[9px] font-medium" style={{ letterSpacing: '0.15em', textTransform: 'uppercase', background: `${C.frog}33`, color: C.frog }}>
              🐸 Eat the frog
            </span>
          )}
          {task.tag === 'easy' && (
            <span className="inline-block mb-1 px-1.5 py-0.5 rounded text-[9px] font-medium" style={{ letterSpacing: '0.15em', textTransform: 'uppercase', background: `${C.easy}33`, color: C.easy }}>
              ⤴ Easy starter · cap 15m
            </span>
          )}
          <div className="text-sm break-words" style={{ textDecoration: task.done ? 'line-through' : 'none' }}>
            {task.name}
          </div>
          {task.deadline && (
            <div className="text-xs mt-1" style={{ color: overdue ? C.frog : C.textFaint }}>
              due {task.deadline}{overdue ? ' · overdue' : ''}
            </div>
          )}
        </div>
        <button onClick={onDelete} className="opacity-0 group-hover:opacity-100 transition-opacity p-1" style={{ color: C.textFaint }} title="Delete">
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  );
}

function TimerColumn({ phase, running, remainingSec, preset, onStart, onReset, onSkip, onPreset, onChai, onFourMin, onFiveSec }) {
  const totalSec = (phase === 'work' ? preset.work : preset.brk) * 60;
  const pct = ((totalSec - remainingSec) / totalSec) * 100;

  return (
    <div className="rounded-xl p-7 text-center" style={{ background: C.surface, border: `1px solid ${C.borderSoft}` }}>
      <div style={{ fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase', color: phase === 'work' ? C.easy : C.success }} className="mb-3">
        {phase === 'work' ? 'Focus' : 'Break · rest'}
      </div>
      <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 96, lineHeight: 1, letterSpacing: '-0.02em', margin: '8px 0 16px', fontVariantNumeric: 'tabular-nums' }}>
        {fmtMSS(remainingSec)}
      </div>
      <div className="h-0.5 rounded mb-5 overflow-hidden" style={{ background: C.borderSoft }}>
        <div className="h-full transition-all duration-500" style={{ width: `${pct}%`, background: phase === 'work' ? C.easy : C.success }} />
      </div>

      <div className="flex gap-1.5 justify-center mb-4">
        {[{ work: 60, brk: 15 }, { work: 75, brk: 20 }, { work: 90, brk: 20 }].map((p) => (
          <button
            key={p.work}
            onClick={() => onPreset(p)}
            className="px-3 py-1 rounded text-xs transition-all"
            style={{
              background: preset.work === p.work ? C.text : 'transparent',
              color: preset.work === p.work ? C.bg : C.textDim,
              border: `1px solid ${preset.work === p.work ? C.text : C.border}`,
            }}
          >
            {p.work} / {p.brk}
          </button>
        ))}
      </div>

      <div className="flex gap-2.5 justify-center">
        <button
          onClick={onStart}
          className="px-5 py-2.5 rounded text-xs font-medium flex items-center gap-1.5"
          style={{ background: C.easy, color: C.bg, letterSpacing: '0.1em', textTransform: 'uppercase' }}
        >
          {running ? <><Pause size={12} /> Pause</> : <><Play size={12} /> Start</>}
        </button>
        <button onClick={onReset} className="px-5 py-2.5 rounded text-xs flex items-center gap-1.5" style={{ background: 'transparent', border: `1px solid ${C.border}`, color: C.textDim, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
          <RotateCcw size={12} /> Reset
        </button>
        <button onClick={onSkip} className="px-5 py-2.5 rounded text-xs flex items-center gap-1.5" style={{ background: 'transparent', border: `1px solid ${C.border}`, color: C.textDim, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
          <SkipForward size={12} /> Skip
        </button>
      </div>

      {/* RITUALS */}
      <div className="mt-6 pt-5 border-t border-dashed" style={{ borderColor: C.borderSoft }}>
        <div className="text-left mb-2.5" style={{ fontSize: 10, letterSpacing: '0.15em', textTransform: 'uppercase', color: C.textFaint }}>
          Launch ritual — pick one to begin
        </div>
        <div className="grid grid-cols-3 gap-2">
          <RitualBtn icon={<Coffee size={18} />} label="Chai done" sub="Start now" onClick={onChai} />
          <RitualBtn icon={<Hourglass size={18} />} label="4-min rule" sub="Countdown" onClick={onFourMin} />
          <RitualBtn icon={<Zap size={18} />} label="5-sec launch" sub="5·4·3·2·1" onClick={onFiveSec} />
        </div>
      </div>
    </div>
  );
}

function RitualBtn({ icon, label, sub, onClick }) {
  return (
    <button
      onClick={onClick}
      className="flex flex-col items-center gap-1 py-3 rounded transition-all hover:-translate-y-px"
      style={{ background: 'transparent', border: `1px solid ${C.border}`, color: C.text }}
      onMouseEnter={(e) => { e.currentTarget.style.borderColor = C.easy; e.currentTarget.style.color = C.easy; }}
      onMouseLeave={(e) => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.text; }}
    >
      <div style={{ fontSize: 20 }}>{icon}</div>
      <div className="text-xs">{label}</div>
      <div style={{ fontSize: 9, letterSpacing: '0.1em', textTransform: 'uppercase', color: C.textFaint }}>{sub}</div>
    </button>
  );
}

function RightTabs({ activeTab, setActiveTab, inbox, setInbox, recallLog, vault, dueReviewCount, onAddVault, onReviewVault, onDeleteVault }) {
  const tabs = [
    { id: 'inbox', label: 'Park', icon: <Inbox size={12} />, badge: inbox.length },
    { id: 'recall', label: 'Recall', icon: <Brain size={12} />, badge: recallLog.filter((r) => r.date === today()).length },
    { id: 'vault', label: 'Vault', icon: <Layers size={12} />, badge: dueReviewCount, badgeAccent: dueReviewCount > 0 },
  ];

  return (
    <div>
      <div className="flex gap-0.5 mb-3.5 p-0.5 rounded" style={{ background: C.surface, border: `1px solid ${C.borderSoft}` }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className="flex-1 px-2 py-2 rounded text-xs flex items-center justify-center gap-1.5 transition-all"
            style={{
              background: activeTab === t.id ? C.elevated : 'transparent',
              color: activeTab === t.id ? C.text : C.textDim,
              letterSpacing: '0.08em', textTransform: 'uppercase',
            }}
          >
            {t.icon} {t.label}
            {t.badge > 0 && (
              <span
                className="inline-flex items-center justify-center text-[9px] font-semibold rounded-full"
                style={{
                  background: t.badgeAccent ? C.frog : C.border,
                  color: t.badgeAccent ? C.bg : C.text,
                  minWidth: 16, height: 16, padding: '0 4px',
                }}
              >
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {activeTab === 'inbox' && <InboxView inbox={inbox} setInbox={setInbox} />}
      {activeTab === 'recall' && <RecallView log={recallLog} vault={vault} />}
      {activeTab === 'vault' && <VaultView vault={vault} onAdd={onAddVault} onReview={onReviewVault} onDelete={onDeleteVault} />}
    </div>
  );
}

function InboxView({ inbox, setInbox }) {
  const [val, setVal] = useState('');
  const add = () => {
    if (!val.trim()) return;
    setInbox([{ id: uid(), text: val.trim() }, ...inbox]);
    setVal('');
  };
  return (
    <>
      <div className="p-3 rounded-md mb-2.5" style={{ background: C.surface, border: `1px dashed ${C.border}` }}>
        <input
          value={val} onChange={(e) => setVal(e.target.value)} maxLength={160}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          placeholder="+ Capture (press Enter)"
          className="w-full bg-transparent outline-none text-sm"
          style={{ color: C.text }}
        />
      </div>
      <div className="space-y-1 max-h-[480px] overflow-y-auto scrollbar-thin">
        {inbox.length === 0 ? (
          <div className="text-center py-6 italic" style={{ color: C.textFaint, fontFamily: "'Instrument Serif', serif", fontSize: 14 }}>
            Capture distractions here. Deal with them later.
          </div>
        ) : (
          inbox.map((i) => (
            <div key={i.id} className="group flex items-center gap-2 px-2.5 py-2 rounded text-xs" style={{ background: C.surface, border: `1px solid ${C.borderSoft}`, color: C.textDim }}>
              <span className="flex-1 break-words">{i.text}</span>
              <button onClick={() => setInbox(inbox.filter((x) => x.id !== i.id))}
                className="opacity-0 group-hover:opacity-100 transition-opacity" style={{ color: C.textFaint }}>
                <X size={13} />
              </button>
            </div>
          ))
        )}
      </div>
    </>
  );
}

function RecallView({ log, vault }) {
  if (log.length === 0) {
    return (
      <div className="text-center py-10 italic px-4" style={{ color: C.textFaint, fontFamily: "'Instrument Serif', serif", fontSize: 14 }}>
        After each focus session, you'll capture what you actually remember. Entries appear here.
      </div>
    );
  }
  return (
    <div className="space-y-3 max-h-[520px] overflow-y-auto scrollbar-thin pr-1">
      {log.map((r) => {
        const v = r.vaultId ? vault.find((x) => x.id === r.vaultId) : null;
        return (
          <div key={r.id} className="rounded-md p-3" style={{ background: C.surface, border: `1px solid ${C.borderSoft}` }}>
            <div className="flex items-center justify-between mb-2">
              <span style={{ fontSize: 9, letterSpacing: '0.15em', textTransform: 'uppercase', color: C.textFaint }}>
                {r.date}
              </span>
              {v && (
                <span className="px-1.5 py-0.5 rounded text-[9px]" style={{ background: `${C.vault}22`, color: C.vault, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                  {v.name}
                </span>
              )}
            </div>
            {r.items.length > 0 && (
              <ul className="space-y-1 text-xs mb-2" style={{ color: C.textDim }}>
                {r.items.map((item, i) => (
                  <li key={i} className="flex gap-2"><span style={{ color: C.easy }}>→</span><span className="flex-1">{item}</span></li>
                ))}
              </ul>
            )}
            {r.gap && (
              <div className="mt-2 pt-2 text-xs border-t border-dashed" style={{ borderColor: C.borderSoft }}>
                <span style={{ color: C.frog, fontSize: 9, letterSpacing: '0.15em', textTransform: 'uppercase' }}>Gap </span>
                <span style={{ color: C.text }}>{r.gap}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function VaultView({ vault, onAdd, onReview, onDelete }) {
  const [val, setVal] = useState('');
  const submit = () => { if (!val.trim()) return; onAdd(val); setVal(''); };

  const sorted = [...vault].sort((a, b) => {
    const ad = daysUntil(a.nextReview), bd = daysUntil(b.nextReview);
    return ad - bd;
  });

  return (
    <>
      <div className="p-3 rounded-md mb-2.5" style={{ background: C.surface, border: `1px dashed ${C.border}` }}>
        <input
          value={val} onChange={(e) => setVal(e.target.value)} maxLength={100}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          placeholder="+ Add topic (e.g. URL shortener design)"
          className="w-full bg-transparent outline-none text-sm"
          style={{ color: C.text }}
        />
        <div className="mt-2" style={{ fontSize: 9, letterSpacing: '0.1em', textTransform: 'uppercase', color: C.textFaint }}>
          Spaced repetition · 1 → 3 → 7 → 14 → 30 → 60 days
        </div>
      </div>
      <div className="space-y-1.5 max-h-[480px] overflow-y-auto scrollbar-thin pr-1">
        {sorted.length === 0 ? (
          <div className="text-center py-8 italic px-4" style={{ color: C.textFaint, fontFamily: "'Instrument Serif', serif", fontSize: 14 }}>
            Log every design, problem, or concept you study. Get pinged to redraw it from memory.
          </div>
        ) : (
          sorted.map((t) => {
            const days = daysUntil(t.nextReview);
            const due = days <= 0;
            return (
              <div key={t.id} className="group rounded-md p-2.5" style={{ background: C.surface, border: `1px solid ${due ? C.frog + '55' : C.borderSoft}` }}>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm truncate" style={{ color: C.text }}>{t.name}</div>
                    <div className="text-[10px] mt-0.5" style={{ color: due ? C.frog : C.textFaint, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                      {due ? (days === 0 ? 'Due today' : `Overdue ${-days}d`) : `Due in ${days}d`}
                      <span className="ml-2" style={{ color: C.textFaint }}>· level {t.reviewCount}/{SRS_INTERVALS.length - 1}</span>
                    </div>
                  </div>
                  <button onClick={() => onReview(t.id)}
                    className="px-2.5 py-1 rounded text-[10px] transition-all flex items-center gap-1"
                    style={{
                      background: due ? C.frog : 'transparent',
                      color: due ? C.bg : C.textDim,
                      border: `1px solid ${due ? C.frog : C.border}`,
                      letterSpacing: '0.1em', textTransform: 'uppercase',
                    }}>
                    Review <ChevronRight size={11} />
                  </button>
                  <button onClick={() => onDelete(t.id)}
                    className="opacity-0 group-hover:opacity-100 transition-opacity p-1"
                    style={{ color: C.textFaint }} title="Remove">
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}

// ============ OVERLAYS ============

function OverlayShell({ children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-5 fade-in"
      style={{ background: 'rgba(20,17,14,0.94)', backdropFilter: 'blur(8px)' }}>
      {children}
    </div>
  );
}

function RecallOverlay({ vault, onSubmit, onSkip }) {
  const [items, setItems] = useState(['', '', '']);
  const [gap, setGap] = useState('');
  const [vaultId, setVaultId] = useState('');

  const setItem = (i, v) => setItems(items.map((x, j) => (i === j ? v : x)));
  const canSubmit = items.some((i) => i.trim()) || gap.trim();

  return (
    <OverlayShell>
      <div className="rounded-lg p-8 max-w-xl w-full max-h-[90vh] overflow-y-auto scrollbar-thin" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
        <div style={{ fontSize: 10, letterSpacing: '0.25em', textTransform: 'uppercase', color: C.easy, marginBottom: 14 }}>
          Session complete · active recall
        </div>
        <div style={{ fontFamily: "'Instrument Serif', serif", fontStyle: 'italic', fontSize: 32, lineHeight: 1.1, marginBottom: 8 }}>
          Close the tabs.
        </div>
        <div style={{ color: C.textDim, fontSize: 13, lineHeight: 1.55, marginBottom: 22 }}>
          Reading doesn't count. Reproducing does. <span style={{ color: C.text }}>From memory</span> — what are the 3 most important things you can recall, and what's the one gap you noticed?
        </div>

        <div className="space-y-2.5 mb-4">
          {items.map((v, i) => (
            <div key={i} className="flex gap-2.5 items-start">
              <span className="mt-2.5" style={{ color: C.easy }}>→</span>
              <input
                value={v} onChange={(e) => setItem(i, e.target.value)} maxLength={200}
                placeholder={`Recall ${i + 1}…`}
                className="flex-1 bg-transparent border-0 border-b border-dashed py-2 text-sm outline-none"
                style={{ borderColor: C.border, color: C.text }}
              />
            </div>
          ))}
        </div>

        <div className="mt-5 pt-4 border-t border-dashed" style={{ borderColor: C.borderSoft }}>
          <label style={{ fontSize: 10, letterSpacing: '0.15em', textTransform: 'uppercase', color: C.frog }} className="block mb-1.5">
            One gap I noticed (becomes a suggested task tomorrow)
          </label>
          <textarea
            value={gap} onChange={(e) => setGap(e.target.value)} maxLength={240} rows={2}
            placeholder="The thing you couldn't reproduce, the part you faked, the question you can't answer…"
            className="w-full bg-transparent border rounded p-2.5 text-sm outline-none resize-none"
            style={{ borderColor: C.border, color: C.text }}
          />
        </div>

        {vault.length > 0 && (
          <div className="mt-4">
            <label style={{ fontSize: 10, letterSpacing: '0.15em', textTransform: 'uppercase', color: C.vault }} className="block mb-1.5">
              Tag to vault topic (optional — bumps next review)
            </label>
            <select
              value={vaultId} onChange={(e) => setVaultId(e.target.value)}
              className="w-full bg-transparent border rounded p-2 text-sm outline-none"
              style={{ borderColor: C.border, color: C.text, colorScheme: 'dark' }}
            >
              <option value="" style={{ background: C.surface }}>None</option>
              {vault.map((v) => <option key={v.id} value={v.id} style={{ background: C.surface }}>{v.name}</option>)}
            </select>
          </div>
        )}

        <div className="flex gap-2.5 mt-6 flex-wrap">
          <button
            onClick={() => canSubmit && onSubmit({ items, gap, vaultId })}
            disabled={!canSubmit}
            className="px-5 py-2.5 rounded text-xs font-medium"
            style={{
              background: canSubmit ? C.easy : C.elevated,
              color: canSubmit ? C.bg : C.textFaint,
              letterSpacing: '0.1em', textTransform: 'uppercase',
              cursor: canSubmit ? 'pointer' : 'not-allowed',
            }}
          >
            Save & take break
          </button>
          <button onClick={onSkip} className="px-5 py-2.5 rounded text-xs"
            style={{ background: 'transparent', border: `1px solid ${C.border}`, color: C.textDim, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
            Skip
          </button>
        </div>
      </div>
    </OverlayShell>
  );
}

function CountdownOverlay({ seconds, title, text, onComplete, onCancel }) {
  const [s, setS] = useState(seconds);
  useEffect(() => {
    if (s <= 0) { onComplete(); return; }
    const iv = setInterval(() => setS((x) => x - 1), 1000);
    return () => clearInterval(iv);
  }, [s, onComplete]);

  return (
    <OverlayShell>
      <div className="text-center max-w-md px-5">
        <div style={{ fontFamily: "'Instrument Serif', serif", fontStyle: 'italic', fontSize: 32, marginBottom: 14 }}>{title}</div>
        <div style={{ fontFamily: "'Instrument Serif', serif", fontStyle: 'italic', fontSize: 180, lineHeight: 1, color: C.easy, fontVariantNumeric: 'tabular-nums' }}>
          {fmtMSS(s)}
        </div>
        <div className="mt-5" style={{ color: C.textDim, fontSize: 13, lineHeight: 1.6 }}>{text}</div>
        <button onClick={onCancel} className="mt-7 px-5 py-2 rounded text-xs"
          style={{ background: 'transparent', border: `1px solid ${C.border}`, color: C.textDim, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
          Cancel
        </button>
      </div>
    </OverlayShell>
  );
}

function FiveSecOverlay({ onComplete }) {
  const [n, setN] = useState(5);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (done) { const t = setTimeout(onComplete, 700); return () => clearTimeout(t); }
    if (n <= 0) { setDone(true); return; }
    const iv = setTimeout(() => setN((x) => x - 1), 900);
    return () => clearTimeout(iv);
  }, [n, done, onComplete]);

  return (
    <OverlayShell>
      <div className="text-center px-5">
        <div style={{ fontFamily: "'Instrument Serif', serif", fontStyle: 'italic', fontSize: 200, lineHeight: 1, color: C.easy }}>
          {done ? 'GO' : n}
        </div>
        <div className="mt-5" style={{ color: C.textDim, fontSize: 13 }}>
          Stand up. Walk to the desk. Sit down.
        </div>
      </div>
    </OverlayShell>
  );
}

function ReviewVaultOverlay({ item, onResult, onCancel }) {
  if (!item) return null;
  const lastDays = item.lastReview ? daysUntil(item.lastReview) * -1 : 0;
  return (
    <OverlayShell>
      <div className="rounded-lg p-8 max-w-md w-full" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
        <div style={{ fontSize: 10, letterSpacing: '0.25em', textTransform: 'uppercase', color: C.vault, marginBottom: 14 }}>
          Vault review · level {item.reviewCount}
        </div>
        <div style={{ fontFamily: "'Instrument Serif', serif", fontStyle: 'italic', fontSize: 30, lineHeight: 1.15, marginBottom: 10 }}>
          {item.name}
        </div>
        <div style={{ color: C.textDim, fontSize: 13, lineHeight: 1.6, marginBottom: 22 }}>
          Get a blank page. Redraw the system, re-implement the function, explain the concept — all from memory, no peeking.
          When you've truly tried, compare to the source. Then mark honestly:
        </div>
        <div className="flex gap-2.5 flex-wrap">
          <button onClick={() => onResult('good')}
            className="flex-1 px-4 py-3 rounded text-xs font-medium flex items-center justify-center gap-2"
            style={{ background: C.success, color: C.bg, letterSpacing: '0.1em', textTransform: 'uppercase', minWidth: 130 }}>
            <CheckCircle2 size={14} /> Reproduced it
          </button>
          <button onClick={() => onResult('failed')}
            className="flex-1 px-4 py-3 rounded text-xs"
            style={{ background: 'transparent', border: `1px solid ${C.frog}`, color: C.frog, letterSpacing: '0.1em', textTransform: 'uppercase', minWidth: 130 }}>
            Had gaps · reset
          </button>
        </div>
        <div className="mt-4 text-center">
          <button onClick={onCancel} className="text-xs" style={{ color: C.textFaint, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
            Not now
          </button>
        </div>
        <div className="mt-5 pt-4 border-t border-dashed text-center" style={{ borderColor: C.borderSoft, color: C.textFaint, fontSize: 11 }}>
          Last reviewed {lastDays === 0 ? 'today' : `${lastDays}d ago`} · added {item.addedDate}
        </div>
      </div>
    </OverlayShell>
  );
}
