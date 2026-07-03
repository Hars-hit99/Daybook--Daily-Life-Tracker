import { useState, useEffect, useMemo } from "react";
import {
  Home, CalendarDays, ListChecks, Flame, Dumbbell, Droplets, BookOpen,
  Settings as SettingsIcon, Plus, Trash2, X, ChevronLeft, ChevronRight,
  Check, User, Lock, Pencil, LogOut, LogIn, Sparkles, Sun, Moon, AlertCircle,
  Utensils, Clock, CheckCircle2, Circle, ArrowLeft, GlassWater, Award,
  ShieldAlert, ShieldCheck, Cake, Mail, Eye, EyeOff
} from "lucide-react";
import { supabase, supabaseConfigured, setCurrentUserId } from "./supabaseClient";
import { KV } from "./storage";

/* ---------------------------------------------------------
   CONSTANTS
--------------------------------------------------------- */
const EMOJI_CHOICES = ["🦊","🐢","🦉","🐝","🐙","🦋","🐬","🦔","🐧","🐨","🦁","🐼","🦄","🐳","🐿️","🦩","🐺","🐝"];
const HABIT_ICONS = ["💧","📚","🧘","🏃","🥗","😴","✍️","🎯","🌱","🧹","🎨","🚭","💊","☀️","🙏","🧠","🎸","🚴"];
const WORKOUT_TYPES = ["Push","Pull","Legs","Upper Body","Lower Body","Full Body","Cardio","Mobility","Other"];
const MOODS = [
  { e: "😄", l: "Great" },
  { e: "🙂", l: "Good" },
  { e: "😐", l: "Okay" },
  { e: "😕", l: "Rough" },
  { e: "😞", l: "Hard" },
];
const NAV_ITEMS = [
  { id: "dashboard", label: "Today", icon: Home },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "todos", label: "To-dos", icon: ListChecks },
  { id: "habits", label: "Habits", icon: Flame },
  { id: "gym", label: "Gym", icon: Dumbbell },
  { id: "nutrition", label: "Water & Meals", icon: Droplets },
  { id: "journal", label: "Journal", icon: BookOpen },
  { id: "settings", label: "Settings", icon: SettingsIcon },
];
const DEFAULT_SETTINGS = { waterGoal: 2000, calorieGoal: 2200, theme: "light" };

/* ---------------------------------------------------------
   DATE UTILITIES  (all local-time, no timezone surprises)
--------------------------------------------------------- */
function pad(n) { return String(n).padStart(2, "0"); }
function dateKey(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function parseDateKey(k) {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function addDays(d, n) { const nd = new Date(d); nd.setDate(nd.getDate() + n); return nd; }
function addMonths(d, n) { const nd = new Date(d); nd.setMonth(nd.getMonth() + n); return nd; }
function startOfWeek(d) {
  const nd = new Date(d);
  const day = nd.getDay(); // 0 Sun .. 6 Sat
  const diff = day === 0 ? -6 : 1 - day;
  nd.setDate(nd.getDate() + diff);
  nd.setHours(0, 0, 0, 0);
  return nd;
}
function endOfWeek(d) { return addDays(startOfWeek(d), 6); }
function monthKeyOf(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
function isSameDay(a, b) { return dateKey(a) === dateKey(b); }
function isToday(d) { return isSameDay(d, new Date()); }
function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }
function formatNice(d) { return d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }); }
function formatShort(d) { return d.toLocaleDateString(undefined, { month: "short", day: "numeric" }); }
function formatMonthYear(d) { return d.toLocaleDateString(undefined, { month: "long", year: "numeric" }); }
function formatWeekRange(d) {
  const s = startOfWeek(d), e = endOfWeek(d);
  const sameMonth = s.getMonth() === e.getMonth();
  const left = s.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const right = sameMonth
    ? e.toLocaleDateString(undefined, { day: "numeric" })
    : e.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return `${left} – ${right}, ${e.getFullYear()}`;
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 9); }
function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

/* Streak: consecutive days (ending today, or yesterday if today isn't logged yet) */
function getStreak(habitId, habitLogs) {
  let streak = 0;
  let d = new Date();
  d.setHours(0, 0, 0, 0);
  const todayKey = dateKey(d);
  if (!(habitLogs[todayKey] || []).includes(habitId)) {
    d = addDays(d, -1);
  }
  while (true) {
    const k = dateKey(d);
    if ((habitLogs[k] || []).includes(habitId)) {
      streak++;
      d = addDays(d, -1);
    } else break;
  }
  return streak;
}

function last35Days() {
  const out = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = 34; i >= 0; i--) out.push(addDays(today, -i));
  return out;
}

/* ---------------------------------------------------------
   SHARED UI PRIMITIVES
--------------------------------------------------------- */
function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    function onKey(e) { if (e.key === "Escape") onClose(); }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="db-overlay" onMouseDown={onClose}>
      <div
        className={"db-modal" + (wide ? " db-modal--wide" : "")}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="db-modal-head">
          <h3>{title}</h3>
          <button className="db-icon-btn" onClick={onClose} aria-label="Close dialog"><X size={18} /></button>
        </div>
        <div className="db-modal-body">{children}</div>
      </div>
    </div>
  );
}

function ConfirmDialog({ title, message, confirmLabel = "Confirm", danger, onConfirm, onCancel }) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="db-confirm-msg">{message}</p>
      <div className="db-form-actions">
        <button className="db-btn db-btn--ghost" onClick={onCancel}>Cancel</button>
        <button className={"db-btn " + (danger ? "db-btn--danger" : "db-btn--primary")} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}

function Toast({ toast, onClose }) {
  useEffect(() => {
    const t = setTimeout(onClose, 4500);
    return () => clearTimeout(t);
  }, [toast, onClose]);
  if (!toast) return null;
  return (
    <div className={"db-toast" + (toast.type === "error" ? " db-toast--error" : "")}>
      <AlertCircle size={16} />
      <span>{toast.message}</span>
      <button onClick={onClose} aria-label="Dismiss"><X size={14} /></button>
    </div>
  );
}

function EmptyState({ icon: Icon, title, hint }) {
  return (
    <div className="db-empty">
      {Icon && <Icon size={26} strokeWidth={1.5} />}
      <p className="db-empty-title">{title}</p>
      {hint && <p className="db-empty-hint">{hint}</p>}
    </div>
  );
}

function SegBar({ value, max, color }) {
  const pct = max > 0 ? clamp((value / max) * 100, 0, 100) : 0;
  return (
    <div className="db-segbar">
      <div className="db-segbar-fill" style={{ width: pct + "%", background: color }} />
    </div>
  );
}

/* Concentric ring "Today Dial" — the signature visual */
function Dial({ segments, size = 168, thickness = 11 }) {
  const center = size / 2;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="db-dial">
      {segments.map((seg, i) => {
        const r = center - thickness / 2 - i * (thickness + 5);
        const circ = 2 * Math.PI * r;
        const val = clamp(seg.value, 0, 100);
        const offset = circ - (val / 100) * circ;
        return (
          <g key={i} transform={`rotate(-90 ${center} ${center})`}>
            <circle cx={center} cy={center} r={r} strokeWidth={thickness} className="db-dial-track" fill="none" />
            <circle
              cx={center} cy={center} r={r} strokeWidth={thickness} fill="none"
              stroke={seg.color} strokeLinecap="round"
              strokeDasharray={`${circ} ${circ}`} strokeDashoffset={offset}
              className="db-dial-value"
            />
          </g>
        );
      })}
    </svg>
  );
}

/* Ledger-style tally marks for streak counts */
function TallyMarks({ count }) {
  if (!count || count <= 0) return null;
  const bundles = Math.floor(count / 5);
  const remainder = count % 5;
  return (
    <span className="db-tally" aria-hidden="true">
      {Array.from({ length: bundles }).map((_, i) => (
        <svg key={"b" + i} width="15" height="17" viewBox="0 0 15 17" className="db-tally-svg">
          <line x1="2" y1="1" x2="2" y2="16" />
          <line x1="5.5" y1="1" x2="5.5" y2="16" />
          <line x1="9" y1="1" x2="9" y2="16" />
          <line x1="12.5" y1="1" x2="12.5" y2="16" />
          <line x1="0.5" y1="14" x2="14.5" y2="2" />
        </svg>
      ))}
      {remainder > 0 && (
        <svg width={remainder * 3.5} height="17" viewBox={`0 0 ${remainder * 3.5} 17`} className="db-tally-svg">
          {Array.from({ length: remainder }).map((_, i) => (
            <line key={i} x1={2 + i * 3.5} y1="1" x2={2 + i * 3.5} y2="16" />
          ))}
        </svg>
      )}
    </span>
  );
}

function Field({ label, children }) {
  return (
    <label className="db-field">
      <span className="db-field-label">{label}</span>
      {children}
    </label>
  );
}

/* ---------------------------------------------------------
   GLOBAL STYLES — "Daybook": a ledger kept for a life.
   Cover (sidebar) stays constant pine+gold; pages (content)
   switch between parchment and ink themes.
--------------------------------------------------------- */
function GlobalStyles() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,500;0,9..144,600;0,9..144,700;1,9..144,500&family=Karla:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@500;600&display=swap');

      .db-root, .db-root * { box-sizing: border-box; }
      .db-root {
        --paper: #F6F1E7;
        --paper-2: #EFE7D6;
        --surface: #FFFFFF;
        --ink: #2A2620;
        --ink-soft: #756D5E;
        --pine: #2F4D3F;
        --pine-light: #4C7362;
        --gold: #C9974C;
        --gold-soft: #F1E1BE;
        --clay: #B5654A;
        --sage: #6E8F63;
        --sky: #5F7EA8;
        --border: rgba(42,38,32,0.13);
        --shadow-sm: 0 1px 2px rgba(42,38,32,0.06);
        --shadow: 0 2px 8px rgba(42,38,32,0.05), 0 10px 26px rgba(42,38,32,0.06);
        --radius: 16px;
        --radius-sm: 10px;
        --cover: #24392E;
        --cover-2: #1B2C23;
        --cover-text: #ECE1C4;
        --cover-text-soft: rgba(236,225,196,0.62);
        --foil: #DAA94F;

        font-family: 'Karla', sans-serif;
        color: var(--ink);
        background: var(--paper);
        min-height: 100vh;
        width: 100%;
        position: relative;
        -webkit-font-smoothing: antialiased;
      }
      .db-root[data-theme="dark"] {
        --paper: #1B1811;
        --paper-2: #221E15;
        --surface: #262019;
        --ink: #EDE6D6;
        --ink-soft: #B2A991;
        --pine: #7FAB92;
        --pine-light: #9AC2AA;
        --gold: #E5B968;
        --gold-soft: #3A2F1B;
        --clay: #E28A6C;
        --sage: #8FB286;
        --sky: #8FACDA;
        --border: rgba(237,230,214,0.13);
        --shadow-sm: 0 1px 2px rgba(0,0,0,0.25);
        --shadow: 0 2px 10px rgba(0,0,0,0.28), 0 12px 30px rgba(0,0,0,0.3);
      }

      .db-root h1, .db-root h2, .db-root h3, .db-root h4 {
        font-family: 'Fraunces', serif;
        font-weight: 600;
        letter-spacing: -0.01em;
        margin: 0;
        color: var(--ink);
      }
      .db-root p { margin: 0; }
      .db-root button { font-family: 'Karla', sans-serif; cursor: pointer; }
      .db-root input, .db-root textarea, .db-root select {
        font-family: 'Karla', sans-serif;
        color: var(--ink);
      }
      .db-mono { font-family: 'IBM Plex Mono', monospace; }

      /* ---------- App shell ---------- */
      .db-shell { display: flex; min-height: 100vh; width: 100%; }

      .db-sidebar {
        width: 232px;
        flex-shrink: 0;
        background: var(--cover);
        color: var(--cover-text);
        display: flex;
        flex-direction: column;
        padding: 26px 16px;
        position: sticky;
        top: 0;
        height: 100vh;
      }
      .db-brand {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 4px 10px 22px 10px;
      }
      .db-brand-mark {
        width: 34px; height: 34px;
        border-radius: 9px;
        background: linear-gradient(155deg, var(--foil), #a97a2c);
        display: flex; align-items: center; justify-content: center;
        color: var(--cover-2);
        flex-shrink: 0;
      }
      .db-brand-word {
        font-family: 'Fraunces', serif;
        font-size: 19px;
        font-weight: 700;
        color: var(--cover-text);
        letter-spacing: 0.01em;
      }
      .db-brand-sub {
        font-size: 11px;
        color: var(--cover-text-soft);
        font-family: 'IBM Plex Mono', monospace;
        letter-spacing: 0.03em;
        margin-top: -2px;
      }

      .db-nav { display: flex; flex-direction: column; gap: 2px; margin-top: 6px; }
      .db-nav-item {
        display: flex; align-items: center; gap: 11px;
        padding: 10px 12px;
        border-radius: 10px;
        background: transparent;
        border: none;
        color: var(--cover-text-soft);
        font-size: 14.5px;
        font-weight: 600;
        text-align: left;
        transition: background 0.15s ease, color 0.15s ease;
      }
      .db-nav-item:hover { background: rgba(236,225,196,0.08); color: var(--cover-text); }
      .db-nav-item.active { background: var(--cover-2); color: var(--foil); }
      .db-nav-item.active svg { color: var(--foil); }
      .db-nav-item svg { flex-shrink: 0; }

      .db-sidebar-foot {
        margin-top: auto;
        padding-top: 14px;
        border-top: 1px solid rgba(236,225,196,0.13);
        display: flex; flex-direction: column; gap: 8px;
      }
      .db-profile-chip {
        display: flex; align-items: center; gap: 10px;
        padding: 8px 10px;
        border-radius: 10px;
        color: var(--cover-text);
      }
      .db-avatar {
        width: 30px; height: 30px; border-radius: 50%;
        background: rgba(236,225,196,0.14);
        display: flex; align-items: center; justify-content: center;
        font-size: 16px; flex-shrink: 0;
      }
      .db-profile-chip .db-name { font-size: 13.5px; font-weight: 700; line-height: 1.15; }
      .db-profile-chip .db-sub { font-size: 11px; color: var(--cover-text-soft); }
      .db-switch-btn {
        display: flex; align-items: center; gap: 8px;
        background: transparent; border: none; color: var(--cover-text-soft);
        font-size: 12.5px; font-weight: 600; padding: 8px 10px; border-radius: 10px;
      }
      .db-switch-btn:hover { color: var(--cover-text); background: rgba(236,225,196,0.08); }

      .db-main {
        flex: 1;
        min-width: 0;
        padding: 30px 40px 70px;
        max-width: 1180px;
      }
      .db-topbar {
        display: flex; align-items: baseline; justify-content: space-between;
        margin-bottom: 26px; flex-wrap: wrap; gap: 10px;
      }
      .db-eyebrow {
        font-family: 'IBM Plex Mono', monospace;
        font-size: 12px; color: var(--ink-soft);
        text-transform: uppercase; letter-spacing: 0.08em;
        margin-bottom: 4px;
      }
      .db-page-title { font-size: 28px; }
      .db-topbar-right { display: flex; align-items: center; gap: 10px; }

      /* ---------- Buttons ---------- */
      .db-btn {
        display: inline-flex; align-items: center; gap: 7px;
        padding: 9px 15px;
        border-radius: var(--radius-sm);
        border: 1px solid transparent;
        font-size: 13.5px; font-weight: 700;
        transition: transform 0.08s ease, background 0.15s ease, opacity 0.15s ease;
        white-space: nowrap;
      }
      .db-btn:active { transform: scale(0.97); }
      .db-btn--primary { background: var(--pine); color: #fff; }
      .db-btn--primary:hover { background: var(--pine-light); }
      .db-btn--gold { background: var(--gold); color: #2A2015; }
      .db-btn--gold:hover { opacity: 0.9; }
      .db-btn--ghost { background: transparent; border-color: var(--border); color: var(--ink); }
      .db-btn--ghost:hover { background: var(--paper-2); }
      .db-btn--danger { background: var(--clay); color: #fff; }
      .db-btn--danger:hover { opacity: 0.88; }
      .db-btn--sm { padding: 6px 11px; font-size: 12.5px; }
      .db-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .db-btn:focus-visible, .db-icon-btn:focus-visible, .db-nav-item:focus-visible,
      .db-root input:focus-visible, .db-root textarea:focus-visible, .db-root select:focus-visible,
      .db-tab:focus-visible, .db-day-cell:focus-visible {
        outline: 2px solid var(--sky); outline-offset: 2px;
      }

      .db-icon-btn {
        display: inline-flex; align-items: center; justify-content: center;
        width: 32px; height: 32px; border-radius: 9px;
        background: transparent; border: 1px solid transparent; color: var(--ink-soft);
      }
      .db-icon-btn:hover { background: var(--paper-2); color: var(--ink); }
      .db-icon-btn--danger:hover { background: rgba(181,101,74,0.12); color: var(--clay); }

      /* ---------- Cards / layout ---------- */
      .db-card {
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: var(--radius);
        box-shadow: var(--shadow);
        padding: 22px;
      }
      .db-card-head {
        display: flex; align-items: center; justify-content: space-between;
        margin-bottom: 16px; gap: 10px; flex-wrap: wrap;
      }
      .db-card-head h3 { font-size: 16.5px; display:flex; align-items:center; gap: 8px; }
      .db-grid { display: grid; gap: 18px; }
      .db-grid--2 { grid-template-columns: 1.3fr 1fr; }
      .db-grid--dash { grid-template-columns: 1fr 1fr; }
      .db-stack { display: flex; flex-direction: column; gap: 18px; }

      .db-empty {
        display: flex; flex-direction: column; align-items: center; text-align: center;
        gap: 6px; padding: 34px 14px; color: var(--ink-soft);
      }
      .db-empty svg { color: var(--ink-soft); margin-bottom: 4px; }
      .db-empty-title { font-weight: 700; color: var(--ink); font-size: 14.5px; }
      .db-empty-hint { font-size: 12.5px; max-width: 260px; }

      /* ---------- Forms ---------- */
      .db-field { display: flex; flex-direction: column; gap: 6px; }
      .db-field-label { font-size: 12px; font-weight: 700; color: var(--ink-soft); text-transform: uppercase; letter-spacing: 0.04em; }
      .db-input, .db-select, .db-textarea {
        border: 1px solid var(--border); border-radius: var(--radius-sm);
        padding: 9px 12px; font-size: 14px; background: var(--paper);
        width: 100%;
      }
      .db-textarea { resize: vertical; min-height: 90px; line-height: 1.55; font-family: 'Karla', sans-serif; }
      .db-form-row { display: flex; gap: 10px; flex-wrap: wrap; }
      .db-form-row > * { flex: 1; min-width: 110px; }
      .db-form-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px; }
      .db-quickadd { display: flex; gap: 8px; }
      .db-quickadd .db-input { flex: 1; }

      /* ---------- Modal / overlay / toast ---------- */
      .db-overlay {
        position: fixed; inset: 0; background: rgba(20,17,11,0.42);
        display: flex; align-items: center; justify-content: center;
        z-index: 60; padding: 20px; backdrop-filter: blur(2px);
      }
      .db-modal {
        background: var(--surface); border-radius: 18px; width: 420px; max-width: 100%;
        max-height: 86vh; overflow-y: auto; box-shadow: 0 20px 60px rgba(0,0,0,0.3);
        border: 1px solid var(--border);
      }
      .db-modal--wide { width: 560px; }
      .db-modal-head {
        display: flex; align-items: center; justify-content: space-between;
        padding: 18px 20px; border-bottom: 1px solid var(--border); position: sticky; top: 0;
        background: var(--surface); z-index: 2;
      }
      .db-modal-body { padding: 20px; display: flex; flex-direction: column; gap: 14px; }
      .db-confirm-msg { font-size: 14px; color: var(--ink-soft); line-height: 1.5; }

      .db-toast {
        position: fixed; bottom: 22px; left: 50%; transform: translateX(-50%);
        background: var(--ink); color: var(--paper); padding: 12px 16px;
        border-radius: 12px; display: flex; align-items: center; gap: 10px;
        font-size: 13.5px; z-index: 80; box-shadow: 0 10px 30px rgba(0,0,0,0.25);
        max-width: 90vw;
      }
      .db-toast--error { background: var(--clay); color: #fff; }
      .db-toast button { background: transparent; border: none; color: inherit; opacity: 0.75; display:flex; }

      /* ---------- Progress bar & dial container ---------- */
      .db-segbar { height: 9px; background: var(--paper-2); border-radius: 20px; overflow: hidden; }
      .db-segbar-fill { height: 100%; border-radius: 20px; transition: width 0.4s ease; }
      .db-dial { flex-shrink: 0; }

      /* ---------- Dashboard ---------- */
      .db-hero {
        display: flex; align-items: center; justify-content: space-between; gap: 24px;
        background: linear-gradient(120deg, var(--surface), var(--paper-2));
        border: 1px solid var(--border); border-radius: var(--radius);
        box-shadow: var(--shadow); padding: 26px 28px; margin-bottom: 20px; flex-wrap: wrap;
      }
      .db-hero-greeting { font-size: 26px; margin-bottom: 6px; }
      .db-hero-date { color: var(--ink-soft); font-size: 14px; }
      .db-hero-sub { font-style: italic; font-family: 'Fraunces', serif; color: var(--pine); margin-top: 10px; font-size: 15px; }
      .db-dial-wrap { position: relative; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
      .db-dial-track { stroke: var(--border); }
      .db-dial-value { transition: stroke-dashoffset 0.5s ease; }
      .db-dial-center { position: absolute; text-align: center; }
      .db-dial-center .num { font-family: 'IBM Plex Mono', monospace; font-size: 26px; font-weight: 600; }
      .db-dial-center .lbl { font-size: 10.5px; color: var(--ink-soft); text-transform: uppercase; letter-spacing: 0.05em; }
      .db-dial-legend { display: flex; flex-direction: column; gap: 6px; margin-left: 18px; }
      .db-dial-legend-item { display: flex; align-items: center; gap: 7px; font-size: 12.5px; color: var(--ink-soft); }
      .db-dial-dot { width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0; }

      .db-checklist { display: flex; flex-direction: column; gap: 2px; }
      .db-check-row {
        display: flex; align-items: center; gap: 10px; padding: 9px 6px;
        border-radius: 10px; transition: background 0.12s ease;
      }
      .db-check-row:hover { background: var(--paper-2); }
      .db-check-row.done .db-check-text { text-decoration: line-through; color: var(--ink-soft); }
      .db-check-text { flex: 1; font-size: 14px; }
      .db-checkbox {
        width: 21px; height: 21px; border-radius: 6px; border: 1.6px solid var(--border);
        display: flex; align-items: center; justify-content: center; flex-shrink: 0;
        background: var(--surface); color: transparent;
      }
      .db-checkbox.checked { background: var(--sage); border-color: var(--sage); color: #fff; }
      .db-checkbox.round { border-radius: 50%; }

      .db-upcoming-item { display: flex; align-items: center; gap: 10px; padding: 8px 4px; font-size: 13.5px; }
      .db-upcoming-date {
        font-family: 'IBM Plex Mono', monospace; font-size: 11px; color: var(--pine);
        background: var(--gold-soft); padding: 3px 7px; border-radius: 6px; flex-shrink: 0;
      }

      /* ---------- Calendar ---------- */
      .db-cal-nav { display: flex; align-items: center; gap: 10px; }
      .db-cal-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; }
      .db-cal-dow { text-align: center; font-size: 11px; font-weight: 700; color: var(--ink-soft); padding-bottom: 4px; text-transform: uppercase; letter-spacing: 0.03em; }
      .db-day-cell {
        aspect-ratio: 1; border-radius: 10px; border: 1px solid var(--border);
        background: var(--paper); display: flex; flex-direction: column; align-items: flex-start;
        padding: 6px; gap: 4px; position: relative; text-align: left;
      }
      .db-day-cell:hover { background: var(--paper-2); }
      .db-day-cell.other-month { opacity: 0.35; }
      .db-day-cell.is-today { border-color: var(--gold); border-width: 2px; }
      .db-day-num { font-family: 'IBM Plex Mono', monospace; font-size: 12.5px; font-weight: 600; }
      .db-day-dots { display: flex; gap: 3px; flex-wrap: wrap; margin-top: auto; }
      .db-day-dot { width: 6px; height: 6px; border-radius: 50%; }

      .db-day-panel { display: flex; flex-direction: column; gap: 12px; }
      .db-event-row {
        display: flex; align-items: flex-start; gap: 10px; padding: 9px 8px; border-radius: 10px; background: var(--paper);
      }
      .db-event-dot { width: 8px; height: 8px; border-radius: 50%; margin-top: 5px; flex-shrink: 0; }
      .db-event-title { font-weight: 700; font-size: 13.5px; }
      .db-event-time { font-size: 11.5px; color: var(--ink-soft); font-family: 'IBM Plex Mono', monospace; }
      .db-event-notes { font-size: 12.5px; color: var(--ink-soft); margin-top: 2px; }

      /* ---------- Tabs ---------- */
      .db-tabs { display: flex; gap: 6px; background: var(--paper-2); padding: 4px; border-radius: 12px; width: fit-content; margin-bottom: 18px; }
      .db-tab { padding: 8px 16px; border-radius: 9px; border: none; background: transparent; font-size: 13.5px; font-weight: 700; color: var(--ink-soft); }
      .db-tab.active { background: var(--surface); color: var(--pine); box-shadow: var(--shadow-sm); }

      .db-date-nav { display: flex; align-items: center; gap: 10px; margin-bottom: 18px; flex-wrap: wrap; }
      .db-date-nav-label { font-weight: 700; font-size: 15px; min-width: 190px; }
      .db-date-nav-sub { font-size: 12px; color: var(--ink-soft); }

      /* ---------- Habits ---------- */
      .db-habit-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 16px; }
      .db-habit-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 16px; box-shadow: var(--shadow); }
      .db-habit-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
      .db-habit-name { display: flex; align-items: center; gap: 9px; font-weight: 700; font-size: 14.5px; }
      .db-habit-icon { font-size: 19px; }
      .db-habit-streak { display: flex; align-items: center; gap: 7px; margin-top: 10px; color: var(--gold); }
      .db-tally { display: inline-flex; align-items: center; gap: 3px; }
      .db-tally-svg line { stroke: var(--gold); stroke-width: 1.6; stroke-linecap: round; }
      .db-streak-num { font-family: 'IBM Plex Mono', monospace; font-weight: 600; font-size: 13px; color: var(--ink); }
      .db-heatmap { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; margin-top: 12px; }
      .db-heat-cell { aspect-ratio: 1; border-radius: 3px; background: var(--paper-2); }
      .db-heat-cell.on { background: var(--sage); }
      .db-heat-cell.future { background: transparent; }

      /* ---------- Gym ---------- */
      .db-workout-entry { border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 14px 16px; }
      .db-workout-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; cursor: pointer; }
      .db-workout-tag { background: var(--gold-soft); color: #6b4d1f; font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 20px; text-transform: uppercase; letter-spacing: 0.03em; }
      .db-root[data-theme="dark"] .db-workout-tag { color: var(--gold); background: rgba(229,185,104,0.12); }
      .db-exercise-row { display: grid; grid-template-columns: 1.4fr 0.6fr 0.6fr 0.7fr auto; gap: 8px; align-items: center; }
      .db-exercise-list { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
      .db-exercise-line { display: flex; justify-content: space-between; font-size: 13.5px; padding: 5px 0; border-top: 1px dashed var(--border); }
      .db-stat-trio { display: grid; grid-template-columns: repeat(3,1fr); gap: 12px; margin-bottom: 18px; }
      .db-stat-box { background: var(--paper-2); border-radius: var(--radius-sm); padding: 14px; text-align: center; }
      .db-stat-num { font-family: 'IBM Plex Mono', monospace; font-size: 22px; font-weight: 600; color: var(--pine); }
      .db-stat-lbl { font-size: 11px; color: var(--ink-soft); text-transform: uppercase; letter-spacing: 0.04em; margin-top: 2px; }

      /* ---------- Nutrition ---------- */
      .db-water-ring-wrap { display: flex; align-items: center; gap: 18px; }
      .db-water-btns { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
      .db-meal-row { display: flex; align-items: center; gap: 10px; padding: 8px 4px; border-top: 1px solid var(--border); font-size: 13.5px; }
      .db-meal-row:first-child { border-top: none; }
      .db-meal-name { flex: 1; }
      .db-meal-kcal { font-family: 'IBM Plex Mono', monospace; color: var(--ink-soft); font-size: 12.5px; }
      .db-trend-row { display: flex; align-items: flex-end; gap: 8px; height: 100px; margin-top: 10px; }
      .db-trend-bar-wrap { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 6px; height: 100%; justify-content: flex-end; }
      .db-trend-bar { width: 100%; border-radius: 5px 5px 2px 2px; background: var(--sky); min-height: 3px; }
      .db-trend-lbl { font-size: 10px; color: var(--ink-soft); font-family: 'IBM Plex Mono', monospace; }

      /* ---------- Journal ---------- */
      .db-journal-strip { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 4px; margin-bottom: 4px; }
      .db-strip-day {
        flex-shrink: 0; width: 54px; padding: 8px 6px; border-radius: 12px; border: 1px solid var(--border);
        text-align: center; background: var(--paper);
      }
      .db-strip-day.active { background: var(--pine); border-color: var(--pine); color: #fff; }
      .db-strip-day .dow { font-size: 10px; text-transform: uppercase; opacity: 0.7; }
      .db-strip-day .dnum { font-family: 'IBM Plex Mono', monospace; font-weight: 600; font-size: 14px; margin-top: 2px; }
      .db-strip-day .mood { font-size: 12px; margin-top: 2px; height: 14px; }
      .db-mood-row { display: flex; gap: 8px; }
      .db-mood-btn { font-size: 22px; padding: 6px 9px; border-radius: 10px; background: var(--paper); border: 1.5px solid transparent; }
      .db-mood-btn.active { border-color: var(--gold); background: var(--gold-soft); }
      .db-entry-card { border-top: 1px solid var(--border); padding: 12px 4px; }
      .db-entry-date { font-family: 'IBM Plex Mono', monospace; font-size: 11.5px; color: var(--ink-soft); }
      .db-entry-preview { font-size: 13px; margin-top: 3px; color: var(--ink); }
      .db-wordcount { font-size: 11.5px; color: var(--ink-soft); text-align: right; }

      /* ---------- Settings ---------- */
      .db-settings-row { display: flex; align-items: center; justify-content: space-between; padding: 14px 0; border-top: 1px solid var(--border); gap: 16px; flex-wrap: wrap; }
      .db-settings-row:first-child { border-top: none; padding-top: 0; }
      .db-settings-label { font-weight: 700; font-size: 14px; }
      .db-settings-hint { font-size: 12px; color: var(--ink-soft); margin-top: 2px; max-width: 380px; }
      .db-toggle { width: 44px; height: 25px; border-radius: 20px; background: var(--border); position: relative; border: none; flex-shrink: 0; }
      .db-toggle.on { background: var(--pine); }
      .db-toggle-knob { position: absolute; top: 3px; left: 3px; width: 19px; height: 19px; border-radius: 50%; background: #fff; transition: left 0.15s ease; }
      .db-toggle.on .db-toggle-knob { left: 22px; }
      .db-habit-manage-row { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-top: 1px solid var(--border); }
      .db-habit-manage-row:first-child { border-top: none; }
      .db-pin-dots { display: flex; gap: 8px; justify-content: center; margin: 10px 0; }
      .db-pin-dot { width: 13px; height: 13px; border-radius: 50%; border: 1.6px solid var(--border); }
      .db-pin-dot.filled { background: var(--pine); border-color: var(--pine); }
      .db-pin-pad { display: grid; grid-template-columns: repeat(3,1fr); gap: 10px; max-width: 240px; margin: 0 auto; }
      .db-pin-key { padding: 14px; border-radius: 12px; background: var(--paper-2); font-size: 17px; font-weight: 700; font-family: 'IBM Plex Mono', monospace; }
      .db-pin-key:hover { background: var(--border); }
      .db-danger-zone { border: 1px dashed var(--clay); border-radius: var(--radius-sm); padding: 14px 16px; margin-top: 6px; }

      /* ---------- Profile picker (landing) ---------- */
      .db-landing {
        min-height: 100vh; display: flex; align-items: center; justify-content: center;
        background: radial-gradient(ellipse at top, var(--paper-2), var(--paper));
        padding: 40px 20px;
      }
      .db-landing-inner { width: 100%; max-width: 620px; text-align: center; }
      .db-landing-mark { display: flex; justify-content: center; margin-bottom: 18px; }
      .db-landing-mark-inner {
        width: 56px; height: 56px; border-radius: 15px; background: linear-gradient(155deg, var(--foil), #a97a2c);
        display: flex; align-items: center; justify-content: center; color: #2A2015; box-shadow: var(--shadow);
      }
      .db-landing h1 { font-size: 34px; margin-bottom: 8px; }
      .db-landing-tag { color: var(--ink-soft); font-size: 15px; margin-bottom: 32px; }
      .db-profile-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(108px,1fr)); gap: 14px; margin-bottom: 8px; }
      .db-profile-card {
        background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius);
        padding: 18px 10px; display: flex; flex-direction: column; align-items: center; gap: 8px;
        box-shadow: var(--shadow-sm); transition: transform 0.12s ease, box-shadow 0.12s ease;
      }
      .db-profile-card:hover { transform: translateY(-2px); box-shadow: var(--shadow); }
      .db-profile-card .db-avatar { width: 46px; height: 46px; font-size: 24px; background: var(--paper-2); }
      .db-profile-card .name { font-weight: 700; font-size: 13.5px; }
      .db-profile-card .lock-hint { font-size: 10.5px; color: var(--ink-soft); display: flex; align-items: center; gap: 3px; }
      .db-profile-card.new-card { border-style: dashed; color: var(--ink-soft); justify-content: center; }
      .db-emoji-pick { display: grid; grid-template-columns: repeat(6,1fr); gap: 8px; }
      .db-emoji-opt { font-size: 21px; padding: 8px 0; border-radius: 10px; background: var(--paper); border: 1.5px solid transparent; }
      .db-emoji-opt.active { border-color: var(--gold); background: var(--gold-soft); }
      .db-icon-pick { display: grid; grid-template-columns: repeat(8,1fr); gap: 6px; }

      .db-loading-screen {
        min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center;
        gap: 12px; background: var(--paper); color: var(--ink-soft); font-size: 13.5px;
      }
      .db-spin { width: 26px; height: 26px; border-radius: 50%; border: 3px solid var(--border); border-top-color: var(--gold); animation: db-spin 0.8s linear infinite; }
      @keyframes db-spin { to { transform: rotate(360deg); } }

      .db-privacy-note { display: flex; gap: 8px; align-items: flex-start; background: var(--gold-soft); color: #6b4d1f; padding: 11px 13px; border-radius: 10px; font-size: 12px; line-height: 1.5; text-align: left; }
      .db-root[data-theme="dark"] .db-privacy-note { background: rgba(229,185,104,0.1); color: var(--gold); }

      /* ---------- Mobile ---------- */
      @media (max-width: 860px) {
        .db-grid--2, .db-grid--dash { grid-template-columns: 1fr; }
        .db-main { padding: 20px 16px 90px; }
        .db-hero { flex-direction: column; align-items: flex-start; }
      }
      @media (max-width: 720px) {
        .db-shell { flex-direction: column; }
        .db-sidebar {
          position: fixed; bottom: 0; left: 0; right: 0; top: auto; height: auto; width: 100%;
          flex-direction: row; padding: 6px 4px; z-index: 40; overflow-x: auto;
          border-top: 1px solid rgba(236,225,196,0.15);
        }
        .db-brand, .db-sidebar-foot { display: none; }
        .db-nav { flex-direction: row; flex: 1; justify-content: space-between; }
        .db-nav-item { flex-direction: column; gap: 3px; font-size: 9.5px; padding: 7px 6px; white-space: nowrap; }
        .db-nav-item span { display: block; }
        .db-main { padding-bottom: 92px; }
        .db-topbar-right .db-profile-chip { display: none; }
      }
      @media (prefers-reduced-motion: reduce) {
        .db-root * { animation-duration: 0.001ms !important; transition-duration: 0.001ms !important; }
      }

      /* ---------- Auth screen ---------- */
      .db-auth-card { max-width: 400px; margin: 0 auto; text-align: left; }
      .db-pw-wrap { position: relative; }
      .db-pw-wrap .db-input { padding-right: 40px; }
      .db-pw-toggle {
        position: absolute; right: 6px; top: 50%; transform: translateY(-50%);
        background: transparent; border: none; color: var(--ink-soft);
        width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; border-radius: 7px;
      }
      .db-pw-toggle:hover { background: var(--paper-2); }
      .db-link-btn { background: none; border: none; color: var(--pine); font-weight: 700; font-size: 13px; padding: 2px; text-decoration: underline; text-underline-offset: 2px; }
      .db-auth-tabs { display: flex; gap: 6px; background: var(--paper-2); padding: 4px; border-radius: 12px; margin-bottom: 20px; }
      .db-auth-tab { flex: 1; padding: 9px; border-radius: 9px; border: none; background: transparent; font-size: 13.5px; font-weight: 700; color: var(--ink-soft); }
      .db-auth-tab.active { background: var(--surface); color: var(--pine); box-shadow: var(--shadow-sm); }
      .db-error-banner {
        display: flex; align-items: flex-start; gap: 8px; background: rgba(181,101,74,0.1); color: var(--clay);
        padding: 10px 12px; border-radius: 10px; font-size: 12.5px; line-height: 1.5;
      }
    `}</style>
  );
}

/* ---------------------------------------------------------
   AUTH SCREEN (sign in / create account)
--------------------------------------------------------- */
function AuthScreen() {
  const [mode, setMode] = useState("signin"); // 'signin' | 'signup'
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function switchMode(next) {
    setMode(next);
    setError("");
    setNotice("");
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) { setError("Enter your email and password."); return; }
    if (mode === "signup" && password.length < 6) { setError("Passwords need at least 6 characters."); return; }
    setLoading(true);
    try {
      if (mode === "signup") {
        const { data, error: signUpError } = await supabase.auth.signUp({ email: trimmedEmail, password });
        if (signUpError) {
          setError(signUpError.message);
        } else if (data.user && !data.session) {
          setNotice("Check your email to confirm your account, then sign in below.");
          setMode("signin");
        }
        // If a session comes back immediately (email confirmation disabled in
        // your Supabase project), App's onAuthStateChange listener picks it
        // up automatically — no extra handling needed here.
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email: trimmedEmail, password });
        if (signInError) setError(signInError.message);
      }
    } catch (err) {
      setError("Something went wrong. Try again.");
    }
    setLoading(false);
  }

  return (
    <div className="db-landing">
      <div className="db-landing-inner">
        <div className="db-landing-mark">
          <div className="db-landing-mark-inner"><BookOpen size={28} /></div>
        </div>
        <h1>Daybook</h1>
        <p className="db-landing-tag">A quiet place to keep your days in order.</p>

        <div className="db-card db-auth-card">
          <div className="db-auth-tabs">
            <button type="button" className={"db-auth-tab" + (mode === "signin" ? " active" : "")} onClick={() => switchMode("signin")}>Sign in</button>
            <button type="button" className={"db-auth-tab" + (mode === "signup" ? " active" : "")} onClick={() => switchMode("signup")}>Create account</button>
          </div>

          <form onSubmit={submit} className="db-stack" style={{ gap: 14 }}>
            <Field label="Email">
              <input
                className="db-input" type="email" autoComplete="email" value={email}
                onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com"
              />
            </Field>
            <Field label="Password">
              <div className="db-pw-wrap">
                <input
                  className="db-input" type={showPw ? "text" : "password"} value={password}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  onChange={(e) => setPassword(e.target.value)} placeholder="••••••••"
                />
                <button type="button" className="db-pw-toggle" onClick={() => setShowPw(!showPw)} aria-label={showPw ? "Hide password" : "Show password"}>
                  {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </Field>

            {error && <div className="db-error-banner"><AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} /><span>{error}</span></div>}
            {notice && <div className="db-error-banner" style={{ background: "var(--gold-soft)", color: "#6b4d1f" }}><Mail size={15} style={{ flexShrink: 0, marginTop: 1 }} /><span>{notice}</span></div>}

            <button className="db-btn db-btn--primary" type="submit" disabled={loading} style={{ justifyContent: "center" }}>
              {mode === "signup" ? <ShieldCheck size={16} /> : <LogIn size={16} />}
              {loading ? "One moment…" : mode === "signup" ? "Create my account" : "Sign in"}
            </button>
          </form>
        </div>

        <div className="db-privacy-note" style={{ marginTop: 18 }}>
          <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>Your account is private — only you can see your to-dos, habits, journal, and logs. Share this app's link with friends and they'll create their own separate account.</span>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------
   ONBOARDING (first-time display name + avatar)
--------------------------------------------------------- */
function OnboardingModal({ onCreate }) {
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState(EMOJI_CHOICES[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    const t = name.trim();
    if (!t) { setError("Give your page a name."); return; }
    setSaving(true);
    setError("");
    const ok = await onCreate({ name: t, emoji });
    setSaving(false);
    if (!ok) setError("Couldn't save — check your connection and try again.");
  }

  return (
    <div className="db-landing">
      <div className="db-landing-inner">
        <div className="db-landing-mark">
          <div className="db-landing-mark-inner"><BookOpen size={28} /></div>
        </div>
        <h1>Welcome</h1>
        <p className="db-landing-tag">One last thing before your first page — what should we call you?</p>

        <div className="db-card db-auth-card">
          <Field label="Display name">
            <input
              className="db-input" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={24}
              placeholder="What should we call you?" onKeyDown={(e) => e.key === "Enter" && submit()}
            />
          </Field>
          <Field label="Pick an avatar">
            <div className="db-emoji-pick" style={{ marginTop: 8 }}>
              {EMOJI_CHOICES.map((em) => (
                <button key={em} type="button" className={"db-emoji-opt" + (emoji === em ? " active" : "")} onClick={() => setEmoji(em)}>{em}</button>
              ))}
            </div>
          </Field>
          {error && <p style={{ color: "var(--clay)", fontSize: 12.5, marginTop: 8 }}>{error}</p>}
          <button className="db-btn db-btn--primary" style={{ marginTop: 16, justifyContent: "center", width: "100%" }} onClick={submit} disabled={saving}>
            {saving ? "Setting up…" : "Start my Daybook"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------
   SIDEBAR
--------------------------------------------------------- */
function Sidebar({ view, setView, profile, onLogout }) {
  return (
    <nav className="db-sidebar" aria-label="Main navigation">
      <div className="db-brand">
        <div className="db-brand-mark"><BookOpen size={18} /></div>
        <div>
          <div className="db-brand-word">Daybook</div>
          <div className="db-brand-sub">{formatShort(new Date())}</div>
        </div>
      </div>
      <div className="db-nav">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              className={"db-nav-item" + (active ? " active" : "")}
              onClick={() => setView(item.id)}
              aria-current={active ? "page" : undefined}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
      <div className="db-sidebar-foot">
        <div className="db-profile-chip">
          <span className="db-avatar">{profile.emoji}</span>
          <div>
            <div className="db-name">{profile.name}</div>
            <div className="db-sub">Keeping the ledger</div>
          </div>
        </div>
        <button className="db-switch-btn" onClick={onLogout}>
          <LogOut size={14} /> Log out
        </button>
      </div>
    </nav>
  );
}
/* ---------------------------------------------------------
   DASHBOARD
--------------------------------------------------------- */
function Dashboard({ profile, todos, habits, habitLogs, events, nutrition, journal, settings, onToggleTodo, onQuickAddTodo, onToggleHabit, onAddWater, setView }) {
  const today = new Date();
  const todayKey = dateKey(today);
  const [quickText, setQuickText] = useState("");

  const todaysTodos = todos.filter((t) => t.type === "daily" && t.dateKey === todayKey);
  const doneTodos = todaysTodos.filter((t) => t.done).length;
  const todoPct = todaysTodos.length ? (doneTodos / todaysTodos.length) * 100 : 0;

  const activeHabits = habits.filter((h) => !h.archived);
  const doneHabitsToday = habitLogs[todayKey] || [];
  const habitPct = activeHabits.length ? (activeHabits.filter((h) => doneHabitsToday.includes(h.id)).length / activeHabits.length) * 100 : 0;

  const todayNutrition = nutrition[todayKey] || { water: 0, meals: [] };
  const waterPct = settings.waterGoal ? (todayNutrition.water / settings.waterGoal) * 100 : 0;
  const caloriesToday = (todayNutrition.meals || []).reduce((s, m) => s + m.kcal, 0);
  const caloriePct = settings.calorieGoal ? (caloriesToday / settings.calorieGoal) * 100 : 0;

  const overall = Math.round((clamp(todoPct, 0, 100) + clamp(habitPct, 0, 100) + clamp(waterPct, 0, 100) + clamp(caloriePct, 0, 100)) / 4);

  const upcomingEvents = useMemo(() => {
    const startToday = new Date();
    startToday.setHours(0, 0, 0, 0);
    return events
      .filter((e) => parseDateKey(e.date) >= startToday)
      .sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")))
      .slice(0, 4);
  }, [events]);

  const todayEntry = journal[todayKey];
  const hasJournalToday = !!(todayEntry && todayEntry.text && todayEntry.text.trim());

  function submitQuick() {
    const t = quickText.trim();
    if (!t) return;
    onQuickAddTodo(t);
    setQuickText("");
  }

  const hour = today.getHours();
  const greeting = hour < 5 ? "Still up" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : hour < 21 ? "Good evening" : "Winding down";

  return (
    <>
      <div className="db-hero">
        <div>
          <div className="db-hero-greeting">{greeting}, {profile.name}.</div>
          <div className="db-hero-date">{formatNice(today)}</div>
          <div className="db-hero-sub">
            {overall >= 80 ? "Today's page is nearly full." : overall >= 40 ? "A steady day, still being written." : "Plenty of room left on today's page."}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center" }}>
          <div className="db-dial-wrap">
            <Dial segments={[
              { value: todoPct, color: "var(--pine)" },
              { value: habitPct, color: "var(--gold)" },
              { value: waterPct, color: "var(--sky)" },
              { value: caloriePct, color: "var(--clay)" },
            ]} />
            <div className="db-dial-center">
              <div className="num">{overall}%</div>
              <div className="lbl">today</div>
            </div>
          </div>
          <div className="db-dial-legend">
            <div className="db-dial-legend-item"><span className="db-dial-dot" style={{ background: "var(--pine)" }} /> To-dos</div>
            <div className="db-dial-legend-item"><span className="db-dial-dot" style={{ background: "var(--gold)" }} /> Habits</div>
            <div className="db-dial-legend-item"><span className="db-dial-dot" style={{ background: "var(--sky)" }} /> Water</div>
            <div className="db-dial-legend-item"><span className="db-dial-dot" style={{ background: "var(--clay)" }} /> Calories</div>
          </div>
        </div>
      </div>

      <div className="db-grid db-grid--dash">
        <div className="db-stack">
          <div className="db-card">
            <div className="db-card-head">
              <h3><ListChecks size={17} /> Today's to-dos</h3>
              <button className="db-btn db-btn--ghost db-btn--sm" onClick={() => setView("todos")}>Open list</button>
            </div>
            <div className="db-quickadd" style={{ marginBottom: 12 }}>
              <input
                className="db-input" placeholder="Add something for today…" value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && submitQuick()}
              />
              <button className="db-btn db-btn--primary" onClick={submitQuick} aria-label="Add to-do"><Plus size={16} /></button>
            </div>
            {todaysTodos.length === 0 ? (
              <EmptyState icon={ListChecks} title="Nothing on today's page yet" hint="Add your first to-do above." />
            ) : (
              <div className="db-checklist">
                {todaysTodos.map((t) => (
                  <div key={t.id} className={"db-check-row" + (t.done ? " done" : "")} onClick={() => onToggleTodo(t.id)}>
                    <span className={"db-checkbox" + (t.done ? " checked" : "")}>{t.done && <Check size={13} />}</span>
                    <span className="db-check-text">{t.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="db-card">
            <div className="db-card-head">
              <h3><Flame size={17} /> Habits today</h3>
              <button className="db-btn db-btn--ghost db-btn--sm" onClick={() => setView("habits")}>Open habits</button>
            </div>
            {activeHabits.length === 0 ? (
              <EmptyState icon={Flame} title="No habits set up yet" hint="Start one from the Habits tab." />
            ) : (
              <div className="db-checklist">
                {activeHabits.map((h) => {
                  const done = doneHabitsToday.includes(h.id);
                  return (
                    <div key={h.id} className={"db-check-row" + (done ? " done" : "")} onClick={() => onToggleHabit(h.id)}>
                      <span className={"db-checkbox round" + (done ? " checked" : "")}>{done && <Check size={13} />}</span>
                      <span className="db-check-text">{h.icon} {h.name}</span>
                      <TallyMarks count={getStreak(h.id, habitLogs)} />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="db-stack">
          <div className="db-card">
            <div className="db-card-head">
              <h3><Droplets size={17} /> Water &amp; calories</h3>
              <button className="db-btn db-btn--ghost db-btn--sm" onClick={() => setView("nutrition")}>Open tracker</button>
            </div>
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                <span>{todayNutrition.water} / {settings.waterGoal} ml</span>
                <span className="db-mono" style={{ color: "var(--ink-soft)" }}>{Math.round(waterPct)}%</span>
              </div>
              <SegBar value={todayNutrition.water} max={settings.waterGoal} color="var(--sky)" />
              <div className="db-water-btns">
                <button className="db-btn db-btn--ghost db-btn--sm" onClick={() => onAddWater(250)}>+250ml</button>
                <button className="db-btn db-btn--ghost db-btn--sm" onClick={() => onAddWater(500)}>+500ml</button>
              </div>
            </div>
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                <span>{caloriesToday} / {settings.calorieGoal} kcal</span>
                <span className="db-mono" style={{ color: "var(--ink-soft)" }}>{Math.round(caloriePct)}%</span>
              </div>
              <SegBar value={caloriesToday} max={settings.calorieGoal} color="var(--clay)" />
            </div>
          </div>

          <div className="db-card">
            <div className="db-card-head">
              <h3><CalendarDays size={17} /> Coming up</h3>
              <button className="db-btn db-btn--ghost db-btn--sm" onClick={() => setView("calendar")}>Open calendar</button>
            </div>
            {upcomingEvents.length === 0 ? (
              <EmptyState icon={CalendarDays} title="Nothing on the calendar yet" hint="Add an event from the Calendar tab." />
            ) : (
              upcomingEvents.map((e) => (
                <div key={e.id} className="db-upcoming-item">
                  <span className="db-upcoming-date db-mono">{formatShort(parseDateKey(e.date))}</span>
                  <span>{e.title}</span>
                  {e.time && <span style={{ marginLeft: "auto", color: "var(--ink-soft)", fontSize: 12 }} className="db-mono">{e.time}</span>}
                </div>
              ))
            )}
          </div>

          <div className="db-card">
            <div className="db-card-head">
              <h3><BookOpen size={17} /> Journal</h3>
              <button className="db-btn db-btn--ghost db-btn--sm" onClick={() => setView("journal")}>{hasJournalToday ? "Continue writing" : "Write today's entry"}</button>
            </div>
            {hasJournalToday ? (
              <p style={{ fontSize: 13.5, color: "var(--ink-soft)" }}>
                Today's page has {todayEntry.text.trim().split(/\s+/).length} words{todayEntry.mood ? ` — feeling ${todayEntry.mood}` : ""}.
              </p>
            ) : (
              <EmptyState icon={BookOpen} title="Today's page is blank" hint="A few lines are enough." />
            )}
          </div>
        </div>
      </div>
    </>
  );
}

/* ---------------------------------------------------------
   CALENDAR
--------------------------------------------------------- */
const EVENT_COLORS = [
  { name: "Pine", v: "var(--pine)" },
  { name: "Gold", v: "var(--gold)" },
  { name: "Clay", v: "var(--clay)" },
  { name: "Sky", v: "var(--sky)" },
  { name: "Sage", v: "var(--sage)" },
];

function DayPanel({ date, events, onAdd, onDelete }) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [time, setTime] = useState("");
  const [notes, setNotes] = useState("");
  const [color, setColor] = useState(EVENT_COLORS[0].v);

  function submit() {
    const t = title.trim();
    if (!t) return;
    onAdd({ id: uid(), date: dateKey(date), title: t, time, notes: notes.trim(), color });
    setTitle(""); setTime(""); setNotes(""); setAdding(false);
  }

  const sorted = [...events].sort((a, b) => (a.time || "").localeCompare(b.time || ""));

  return (
    <div className="db-day-panel">
      {sorted.length === 0 && !adding && (
        <EmptyState icon={CalendarDays} title="Nothing planned for this day" hint="Add the first thing below." />
      )}
      {sorted.map((e) => (
        <div key={e.id} className="db-event-row">
          <span className="db-event-dot" style={{ background: e.color }} />
          <div style={{ flex: 1 }}>
            <div className="db-event-title">{e.title}</div>
            {e.time && <div className="db-event-time">{e.time}</div>}
            {e.notes && <div className="db-event-notes">{e.notes}</div>}
          </div>
          <button className="db-icon-btn db-icon-btn--danger" onClick={() => onDelete(e.id)} aria-label="Delete event"><Trash2 size={15} /></button>
        </div>
      ))}

      {adding ? (
        <div className="db-stack" style={{ gap: 10, borderTop: "1px solid var(--border)", paddingTop: 14, marginTop: 4 }}>
          <Field label="Title">
            <input className="db-input" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus placeholder="What's happening?" onKeyDown={(e) => e.key === "Enter" && submit()} />
          </Field>
          <div className="db-form-row">
            <Field label="Time (optional)">
              <input className="db-input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
          </div>
          <Field label="Notes (optional)">
            <input className="db-input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Any details" />
          </Field>
          <Field label="Color">
            <div style={{ display: "flex", gap: 8 }}>
              {EVENT_COLORS.map((c) => (
                <button
                  key={c.v} onClick={() => setColor(c.v)} aria-label={c.name} type="button"
                  style={{ width: 24, height: 24, borderRadius: "50%", background: c.v, border: color === c.v ? "2px solid var(--ink)" : "2px solid transparent" }}
                />
              ))}
            </div>
          </Field>
          <div className="db-form-actions">
            <button className="db-btn db-btn--ghost" onClick={() => setAdding(false)}>Cancel</button>
            <button className="db-btn db-btn--primary" onClick={submit}>Add to this day</button>
          </div>
        </div>
      ) : (
        <button className="db-btn db-btn--gold" style={{ marginTop: 6 }} onClick={() => setAdding(true)}><Plus size={16} /> Add event</button>
      )}
    </div>
  );
}

function CalendarView({ events, todos, onAddEvent, onDeleteEvent }) {
  const [cursor, setCursor] = useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState(null);

  const eventsByDay = useMemo(() => {
    const map = {};
    events.forEach((e) => { (map[e.date] = map[e.date] || []).push(e); });
    return map;
  }, [events]);
  const todosByDay = useMemo(() => {
    const map = {};
    todos.filter((t) => t.type === "daily").forEach((t) => { (map[t.dateKey] = map[t.dateKey] || []).push(t); });
    return map;
  }, [todos]);

  const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const startOffset = (monthStart.getDay() + 6) % 7;
  const gridStart = addDays(monthStart, -startOffset);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const dows = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  return (
    <>
      <div className="db-topbar">
        <div>
          <div className="db-eyebrow">Calendar</div>
          <h2 className="db-page-title">{formatMonthYear(cursor)}</h2>
        </div>
        <div className="db-cal-nav">
          <button className="db-icon-btn" onClick={() => setCursor(addMonths(cursor, -1))} aria-label="Previous month"><ChevronLeft size={18} /></button>
          <button className="db-btn db-btn--ghost db-btn--sm" onClick={() => setCursor(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Today</button>
          <button className="db-icon-btn" onClick={() => setCursor(addMonths(cursor, 1))} aria-label="Next month"><ChevronRight size={18} /></button>
        </div>
      </div>
      <div className="db-card">
        <div className="db-cal-grid" style={{ marginBottom: 6 }}>
          {dows.map((d) => <div key={d} className="db-cal-dow">{d}</div>)}
        </div>
        <div className="db-cal-grid">
          {cells.map((d, i) => {
            const key = dateKey(d);
            const inMonth = d.getMonth() === cursor.getMonth();
            const dayEvents = eventsByDay[key] || [];
            const dayTodos = todosByDay[key] || [];
            return (
              <button
                key={i}
                className={"db-day-cell" + (inMonth ? "" : " other-month") + (isToday(d) ? " is-today" : "")}
                onClick={() => setSelectedDay(d)}
              >
                <span className="db-day-num">{d.getDate()}</span>
                <div className="db-day-dots">
                  {dayEvents.slice(0, 3).map((e, idx) => <span key={idx} className="db-day-dot" style={{ background: e.color }} />)}
                  {dayTodos.length > 0 && <span className="db-day-dot" style={{ background: "var(--gold)" }} />}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {selectedDay && (
        <Modal title={formatNice(selectedDay)} onClose={() => setSelectedDay(null)} wide>
          <DayPanel date={selectedDay} events={eventsByDay[dateKey(selectedDay)] || []} onAdd={onAddEvent} onDelete={onDeleteEvent} />
        </Modal>
      )}
    </>
  );
}

/* ---------------------------------------------------------
   TO-DOS (day / week / month)
--------------------------------------------------------- */
function TodosView({ todos, onAddTodo, onToggleTodo, onDeleteTodo }) {
  const [tab, setTab] = useState("daily");
  const [dayCursor, setDayCursor] = useState(new Date());
  const [weekCursor, setWeekCursor] = useState(new Date());
  const [monthCursor, setMonthCursor] = useState(new Date());
  const [text, setText] = useState("");

  let currentKey, label, sub;
  if (tab === "daily") {
    currentKey = dateKey(dayCursor);
    label = formatNice(dayCursor);
    sub = isToday(dayCursor) ? "Today" : "";
  } else if (tab === "weekly") {
    currentKey = dateKey(startOfWeek(weekCursor));
    label = formatWeekRange(weekCursor);
    sub = "Week goals";
  } else {
    currentKey = monthKeyOf(monthCursor);
    label = formatMonthYear(monthCursor);
    sub = "Month goals";
  }

  const list = todos.filter((t) => t.type === tab && t.dateKey === currentKey);
  const doneCount = list.filter((t) => t.done).length;

  function nav(dir) {
    if (tab === "daily") setDayCursor((c) => addDays(c, dir));
    else if (tab === "weekly") setWeekCursor((c) => addDays(c, dir * 7));
    else setMonthCursor((c) => addMonths(c, dir));
  }
  function goToday() {
    const n = new Date();
    setDayCursor(n); setWeekCursor(n); setMonthCursor(n);
  }

  function submit() {
    const t = text.trim();
    if (!t) return;
    onAddTodo(t, tab, currentKey);
    setText("");
  }

  const placeholders = {
    daily: "Add something for the day…",
    weekly: "Add a goal for the week…",
    monthly: "Add a goal for the month…",
  };

  return (
    <>
      <div className="db-topbar">
        <div>
          <div className="db-eyebrow">To-dos</div>
          <h2 className="db-page-title">Keep the list honest</h2>
        </div>
      </div>

      <div className="db-tabs">
        <button className={"db-tab" + (tab === "daily" ? " active" : "")} onClick={() => setTab("daily")}>Day</button>
        <button className={"db-tab" + (tab === "weekly" ? " active" : "")} onClick={() => setTab("weekly")}>Week</button>
        <button className={"db-tab" + (tab === "monthly" ? " active" : "")} onClick={() => setTab("monthly")}>Month</button>
      </div>

      <div className="db-date-nav">
        <button className="db-icon-btn" onClick={() => nav(-1)} aria-label="Previous"><ChevronLeft size={18} /></button>
        <div>
          <div className="db-date-nav-label">{label}</div>
          <div className="db-date-nav-sub">{sub}{list.length > 0 ? `${sub ? " · " : ""}${doneCount} of ${list.length} done` : ""}</div>
        </div>
        <button className="db-icon-btn" onClick={() => nav(1)} aria-label="Next"><ChevronRight size={18} /></button>
        <button className="db-btn db-btn--ghost db-btn--sm" onClick={goToday}>Today</button>
      </div>

      <div className="db-card">
        <div className="db-quickadd" style={{ marginBottom: 14 }}>
          <input
            className="db-input" value={text} onChange={(e) => setText(e.target.value)}
            placeholder={placeholders[tab]} onKeyDown={(e) => e.key === "Enter" && submit()}
          />
          <button className="db-btn db-btn--primary" onClick={submit} aria-label="Add to-do"><Plus size={16} /></button>
        </div>
        {list.length === 0 ? (
          <EmptyState icon={ListChecks} title="Nothing here yet" hint="Whatever you add will stay on this page." />
        ) : (
          <div className="db-checklist">
            {list.map((t) => (
              <div key={t.id} className={"db-check-row" + (t.done ? " done" : "")}>
                <span className={"db-checkbox" + (t.done ? " checked" : "")} onClick={() => onToggleTodo(t.id)}>{t.done && <Check size={13} />}</span>
                <span className="db-check-text" onClick={() => onToggleTodo(t.id)}>{t.text}</span>
                <button className="db-icon-btn db-icon-btn--danger" onClick={() => onDeleteTodo(t.id)} aria-label="Delete to-do"><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

/* ---------------------------------------------------------
   HABITS
--------------------------------------------------------- */
function AddHabitModal({ onClose, onCreate }) {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState(HABIT_ICONS[0]);
  const [error, setError] = useState("");

  function submit() {
    const t = name.trim();
    if (!t) { setError("Give the habit a name."); return; }
    onCreate({ id: uid(), name: t, icon, createdAt: Date.now(), archived: false });
  }

  return (
    <Modal title="New habit" onClose={onClose}>
      <Field label="Name">
        <input
          className="db-input" value={name} autoFocus maxLength={40}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Drink water, Read, Stretch"
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
      </Field>
      <Field label="Icon">
        <div className="db-icon-pick">
          {HABIT_ICONS.map((ic) => (
            <button key={ic} type="button" className={"db-emoji-opt" + (icon === ic ? " active" : "")} onClick={() => setIcon(ic)}>{ic}</button>
          ))}
        </div>
      </Field>
      {error && <p style={{ color: "var(--clay)", fontSize: 12.5 }}>{error}</p>}
      <div className="db-form-actions">
        <button className="db-btn db-btn--ghost" onClick={onClose}>Cancel</button>
        <button className="db-btn db-btn--primary" onClick={submit}>Create habit</button>
      </div>
    </Modal>
  );
}

function HabitCard({ habit, habitLogs, onToggleToday, onDelete }) {
  const todayKey = dateKey(new Date());
  const doneToday = (habitLogs[todayKey] || []).includes(habit.id);
  const streak = getStreak(habit.id, habitLogs);
  const days = last35Days();

  return (
    <div className="db-habit-card">
      <div className="db-habit-top">
        <div className="db-habit-name"><span className="db-habit-icon">{habit.icon}</span> {habit.name}</div>
        <div style={{ display: "flex", gap: 4 }}>
          <span
            className={"db-checkbox round" + (doneToday ? " checked" : "")}
            onClick={() => onToggleToday(habit.id)}
            style={{ cursor: "pointer" }}
            role="checkbox" aria-checked={doneToday} tabIndex={0}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onToggleToday(habit.id)}
          >
            {doneToday && <Check size={13} />}
          </span>
          <button className="db-icon-btn db-icon-btn--danger" onClick={() => onDelete(habit.id)} aria-label={`Delete ${habit.name}`}><Trash2 size={14} /></button>
        </div>
      </div>
      <div className="db-habit-streak">
        <TallyMarks count={streak} />
        <span className="db-streak-num">{streak} day{streak === 1 ? "" : "s"}</span>
      </div>
      <div className="db-heatmap">
        {days.map((d, i) => {
          const k = dateKey(d);
          const on = (habitLogs[k] || []).includes(habit.id);
          return <div key={i} className={"db-heat-cell" + (on ? " on" : "")} title={k} />;
        })}
      </div>
    </div>
  );
}

function HabitsView({ habits, habitLogs, onAddHabit, onToggleHabitToday, onDeleteHabit }) {
  const [adding, setAdding] = useState(false);
  const active = habits.filter((h) => !h.archived);

  return (
    <>
      <div className="db-topbar">
        <div>
          <div className="db-eyebrow">Habits</div>
          <h2 className="db-page-title">Small marks, kept daily</h2>
        </div>
        <button className="db-btn db-btn--primary" onClick={() => setAdding(true)}><Plus size={16} /> New habit</button>
      </div>

      {active.length === 0 ? (
        <div className="db-card"><EmptyState icon={Flame} title="No habits yet" hint="Start with one small thing you want to keep doing." /></div>
      ) : (
        <div className="db-habit-grid">
          {active.map((h) => (
            <HabitCard key={h.id} habit={h} habitLogs={habitLogs} onToggleToday={onToggleHabitToday} onDelete={onDeleteHabit} />
          ))}
        </div>
      )}

      {adding && <AddHabitModal onClose={() => setAdding(false)} onCreate={(h) => { onAddHabit(h); setAdding(false); }} />}
    </>
  );
}

/* ---------------------------------------------------------
   GYM
--------------------------------------------------------- */
function emptyExercise() { return { id: uid(), name: "", sets: "", reps: "", weight: "" }; }

function LogWorkoutModal({ onClose, onCreate }) {
  const [date, setDate] = useState(dateKey(new Date()));
  const [type, setType] = useState(WORKOUT_TYPES[0]);
  const [duration, setDuration] = useState("");
  const [notes, setNotes] = useState("");
  const [exercises, setExercises] = useState([emptyExercise()]);
  const [error, setError] = useState("");

  function updateExercise(id, field, value) {
    setExercises((exs) => exs.map((e) => (e.id === id ? { ...e, [field]: value } : e)));
  }
  function addRow() { setExercises((exs) => [...exs, emptyExercise()]); }
  function removeRow(id) { setExercises((exs) => (exs.length > 1 ? exs.filter((e) => e.id !== id) : exs)); }

  function submit() {
    const cleaned = exercises
      .filter((e) => e.name.trim())
      .map((e) => ({
        id: e.id,
        name: e.name.trim(),
        sets: e.sets ? Number(e.sets) : null,
        reps: e.reps ? Number(e.reps) : null,
        weight: e.weight ? Number(e.weight) : null,
      }));
    if (cleaned.length === 0) { setError("Add at least one exercise."); return; }
    if (!date) { setError("Pick a date."); return; }
    onCreate({
      id: uid(), date, type, duration: duration ? Number(duration) : null,
      notes: notes.trim(), exercises: cleaned, createdAt: Date.now(),
    });
  }

  return (
    <Modal title="Log a workout" onClose={onClose} wide>
      <div className="db-form-row">
        <Field label="Date">
          <input className="db-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Type">
          <select className="db-select" value={type} onChange={(e) => setType(e.target.value)}>
            {WORKOUT_TYPES.map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
        </Field>
        <Field label="Duration (min)">
          <input className="db-input" type="number" min="0" value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="45" />
        </Field>
      </div>

      <Field label="Exercises">
        <div className="db-stack" style={{ gap: 8 }}>
          {exercises.map((ex) => (
            <div key={ex.id} className="db-exercise-row">
              <input className="db-input" placeholder="Exercise" value={ex.name} onChange={(e) => updateExercise(ex.id, "name", e.target.value)} />
              <input className="db-input" placeholder="Sets" type="number" min="0" value={ex.sets} onChange={(e) => updateExercise(ex.id, "sets", e.target.value)} />
              <input className="db-input" placeholder="Reps" type="number" min="0" value={ex.reps} onChange={(e) => updateExercise(ex.id, "reps", e.target.value)} />
              <input className="db-input" placeholder="kg" type="number" min="0" value={ex.weight} onChange={(e) => updateExercise(ex.id, "weight", e.target.value)} />
              <button className="db-icon-btn db-icon-btn--danger" onClick={() => removeRow(ex.id)} aria-label="Remove exercise"><X size={14} /></button>
            </div>
          ))}
        </div>
        <button className="db-btn db-btn--ghost db-btn--sm" style={{ marginTop: 8 }} onClick={addRow} type="button"><Plus size={14} /> Add exercise</button>
      </Field>

      <Field label="Notes (optional)">
        <textarea className="db-textarea" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="How did it feel?" />
      </Field>

      {error && <p style={{ color: "var(--clay)", fontSize: 12.5 }}>{error}</p>}
      <div className="db-form-actions">
        <button className="db-btn db-btn--ghost" onClick={onClose}>Cancel</button>
        <button className="db-btn db-btn--primary" onClick={submit}>Save workout</button>
      </div>
    </Modal>
  );
}

function WorkoutEntry({ entry, onDelete }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="db-workout-entry">
      <div className="db-workout-head" onClick={() => setOpen(!open)} role="button" tabIndex={0}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setOpen(!open)}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span className="db-workout-tag">{entry.type}</span>
          <span className="db-mono" style={{ fontSize: 13, color: "var(--ink-soft)" }}>{formatShort(parseDateKey(entry.date))}</span>
          {entry.duration ? (
            <span style={{ fontSize: 12.5, color: "var(--ink-soft)" }} className="db-mono">
              <Clock size={11} style={{ display: "inline", marginRight: 3, verticalAlign: -1 }} />{entry.duration}min
            </span>
          ) : null}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>{entry.exercises.length} exercise{entry.exercises.length === 1 ? "" : "s"}</span>
          <button className="db-icon-btn db-icon-btn--danger" onClick={(e) => { e.stopPropagation(); onDelete(entry.id); }} aria-label="Delete workout"><Trash2 size={14} /></button>
        </div>
      </div>
      {open && (
        <div className="db-exercise-list">
          {entry.exercises.map((ex) => (
            <div key={ex.id} className="db-exercise-line">
              <span>{ex.name}</span>
              <span className="db-mono" style={{ color: "var(--ink-soft)" }}>
                {[ex.sets && `${ex.sets} sets`, ex.reps && `${ex.reps} reps`, ex.weight && `${ex.weight}kg`].filter(Boolean).join(" · ") || "—"}
              </span>
            </div>
          ))}
          {entry.notes && <p style={{ fontSize: 12.5, color: "var(--ink-soft)", marginTop: 8, fontStyle: "italic" }}>{entry.notes}</p>}
        </div>
      )}
    </div>
  );
}

function GymView({ gym, onAddWorkout, onDeleteWorkout }) {
  const [logging, setLogging] = useState(false);

  const now = new Date();
  const weekStart = startOfWeek(now);
  const monthKeyNow = monthKeyOf(now);

  const thisWeekCount = gym.filter((g) => parseDateKey(g.date) >= weekStart).length;
  const thisMonthCount = gym.filter((g) => monthKeyOf(parseDateKey(g.date)) === monthKeyNow).length;
  const totalCount = gym.length;

  const sorted = [...gym].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

  return (
    <>
      <div className="db-topbar">
        <div>
          <div className="db-eyebrow">Gym</div>
          <h2 className="db-page-title">Training log</h2>
        </div>
        <button className="db-btn db-btn--primary" onClick={() => setLogging(true)}><Plus size={16} /> Log workout</button>
      </div>

      <div className="db-stat-trio">
        <div className="db-stat-box"><div className="db-stat-num">{thisWeekCount}</div><div className="db-stat-lbl">This week</div></div>
        <div className="db-stat-box"><div className="db-stat-num">{thisMonthCount}</div><div className="db-stat-lbl">This month</div></div>
        <div className="db-stat-box"><div className="db-stat-num">{totalCount}</div><div className="db-stat-lbl">All time</div></div>
      </div>

      <div className="db-card">
        {sorted.length === 0 ? (
          <EmptyState icon={Dumbbell} title="No workouts logged yet" hint="Log your first session above." />
        ) : (
          <div className="db-stack" style={{ gap: 10 }}>
            {sorted.map((entry) => <WorkoutEntry key={entry.id} entry={entry} onDelete={onDeleteWorkout} />)}
          </div>
        )}
      </div>

      {logging && <LogWorkoutModal onClose={() => setLogging(false)} onCreate={(w) => { onAddWorkout(w); setLogging(false); }} />}
    </>
  );
}

/* ---------------------------------------------------------
   NUTRITION (water + meals)
--------------------------------------------------------- */
function NutritionView({ nutrition, settings, onAddWater, onAddMeal, onDeleteMeal }) {
  const [cursor, setCursor] = useState(new Date());
  const key = dateKey(cursor);
  const day = nutrition[key] || { water: 0, meals: [] };
  const [mealName, setMealName] = useState("");
  const [mealKcal, setMealKcal] = useState("");
  const [customWater, setCustomWater] = useState("");

  const caloriesToday = (day.meals || []).reduce((s, m) => s + m.kcal, 0);

  function submitMeal() {
    const n = mealName.trim();
    const kcal = Number(mealKcal);
    if (!n || !kcal || kcal <= 0) return;
    onAddMeal(key, { id: uid(), name: n, kcal: Math.round(kcal), time: new Date().toTimeString().slice(0, 5) });
    setMealName(""); setMealKcal("");
  }

  function addCustomWater() {
    const ml = Number(customWater);
    if (!ml || ml <= 0) return;
    onAddWater(ml, key);
    setCustomWater("");
  }

  const trendDays = Array.from({ length: 7 }, (_, i) => addDays(new Date(), -6 + i));
  const trendData = trendDays.map((d) => {
    const k = dateKey(d);
    const dn = nutrition[k] || { meals: [] };
    return { date: d, kcal: (dn.meals || []).reduce((s, m) => s + m.kcal, 0) };
  });
  const maxKcal = Math.max(...trendData.map((t) => t.kcal), settings.calorieGoal, 1);

  return (
    <>
      <div className="db-topbar">
        <div>
          <div className="db-eyebrow">Water &amp; meals</div>
          <h2 className="db-page-title">Fuel for the day</h2>
        </div>
      </div>

      <div className="db-date-nav">
        <button className="db-icon-btn" onClick={() => setCursor(addDays(cursor, -1))} aria-label="Previous day"><ChevronLeft size={18} /></button>
        <div>
          <div className="db-date-nav-label">{formatNice(cursor)}</div>
          <div className="db-date-nav-sub">{isToday(cursor) ? "Today" : ""}</div>
        </div>
        <button className="db-icon-btn" onClick={() => setCursor(addDays(cursor, 1))} aria-label="Next day"><ChevronRight size={18} /></button>
        <button className="db-btn db-btn--ghost db-btn--sm" onClick={() => setCursor(new Date())}>Today</button>
      </div>

      <div className="db-grid db-grid--2">
        <div className="db-stack">
          <div className="db-card">
            <div className="db-card-head">
              <h3><Droplets size={17} /> Water</h3>
              <span className="db-mono" style={{ fontSize: 13, color: "var(--ink-soft)" }}>{day.water} / {settings.waterGoal} ml</span>
            </div>
            <SegBar value={day.water} max={settings.waterGoal} color="var(--sky)" />
            <div className="db-water-btns">
              <button className="db-btn db-btn--ghost db-btn--sm" onClick={() => onAddWater(250, key)}>+250ml</button>
              <button className="db-btn db-btn--ghost db-btn--sm" onClick={() => onAddWater(500, key)}>+500ml</button>
              <button className="db-btn db-btn--ghost db-btn--sm" onClick={() => onAddWater(-250, key)}>−250ml</button>
              <div style={{ display: "flex", gap: 6 }}>
                <input className="db-input" style={{ width: 90 }} type="number" min="0" placeholder="ml" value={customWater} onChange={(e) => setCustomWater(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addCustomWater()} />
                <button className="db-btn db-btn--ghost db-btn--sm" onClick={addCustomWater}>Add</button>
              </div>
            </div>
          </div>

          <div className="db-card">
            <div className="db-card-head">
              <h3><Utensils size={17} /> Meals</h3>
              <span className="db-mono" style={{ fontSize: 13, color: "var(--ink-soft)" }}>{caloriesToday} / {settings.calorieGoal} kcal</span>
            </div>
            <SegBar value={caloriesToday} max={settings.calorieGoal} color="var(--clay)" />
            <div className="db-form-row" style={{ marginTop: 14 }}>
              <input className="db-input" placeholder="What did you eat?" value={mealName} onChange={(e) => setMealName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submitMeal()} />
              <input className="db-input" style={{ maxWidth: 100 }} type="number" min="0" placeholder="kcal" value={mealKcal} onChange={(e) => setMealKcal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submitMeal()} />
              <button className="db-btn db-btn--primary" onClick={submitMeal} style={{ flex: "0 0 auto" }} aria-label="Add meal"><Plus size={16} /></button>
            </div>
            <div style={{ marginTop: 6 }}>
              {(day.meals || []).length === 0 ? (
                <EmptyState icon={Utensils} title="Nothing logged yet" />
              ) : (
                day.meals.map((m) => (
                  <div key={m.id} className="db-meal-row">
                    <span className="db-meal-name">{m.name}</span>
                    <span className="db-meal-kcal">{m.kcal} kcal</span>
                    <button className="db-icon-btn db-icon-btn--danger" onClick={() => onDeleteMeal(key, m.id)} aria-label="Remove meal"><Trash2 size={13} /></button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="db-card">
          <div className="db-card-head"><h3><Clock size={17} /> Last 7 days</h3></div>
          <div className="db-trend-row">
            {trendData.map((t, i) => (
              <div key={i} className="db-trend-bar-wrap">
                <div
                  className="db-trend-bar"
                  style={{ height: `${clamp((t.kcal / maxKcal) * 100, t.kcal > 0 ? 3 : 0, 100)}%`, background: t.kcal > settings.calorieGoal ? "var(--clay)" : "var(--sky)" }}
                  title={`${t.kcal} kcal`}
                />
                <div className="db-trend-lbl">{t.date.toLocaleDateString(undefined, { weekday: "narrow" })}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

/* ---------------------------------------------------------
   JOURNAL
--------------------------------------------------------- */
function JournalView({ journal, onSaveEntry }) {
  const [selected, setSelected] = useState(new Date());
  const key = dateKey(selected);
  const [text, setText] = useState((journal[key] && journal[key].text) || "");
  const [mood, setMood] = useState((journal[key] && journal[key].mood) || null);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    const e = journal[key] || { text: "", mood: null };
    setText(e.text || "");
    setMood(e.mood || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  function save(nextText, nextMood) {
    onSaveEntry(key, { text: nextText, mood: nextMood, updatedAt: Date.now() });
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 1200);
  }

  function pickMood(m) {
    const nextMood = mood === m ? null : m;
    setMood(nextMood);
    save(text, nextMood);
  }

  const strip = Array.from({ length: 7 }, (_, i) => addDays(new Date(), -6 + i));

  const entries = useMemo(() => {
    return Object.entries(journal)
      .filter(([, v]) => v && v.text && v.text.trim())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 12);
  }, [journal]);

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <>
      <div className="db-topbar">
        <div>
          <div className="db-eyebrow">Journal</div>
          <h2 className="db-page-title">A page for {isToday(selected) ? "today" : formatShort(selected)}</h2>
        </div>
        <input
          className="db-input" style={{ maxWidth: 170 }} type="date" value={key}
          onChange={(e) => e.target.value && setSelected(parseDateKey(e.target.value))}
        />
      </div>

      <div className="db-journal-strip">
        {strip.map((d, i) => {
          const k = dateKey(d);
          const e = journal[k];
          const active = k === key;
          return (
            <button key={i} className={"db-strip-day" + (active ? " active" : "")} onClick={() => setSelected(d)}>
              <div className="dow">{d.toLocaleDateString(undefined, { weekday: "short" })}</div>
              <div className="dnum">{d.getDate()}</div>
              <div className="mood">{e && e.mood ? e.mood : ""}</div>
            </button>
          );
        })}
      </div>

      <div className="db-grid db-grid--2">
        <div className="db-card">
          <div className="db-mood-row" style={{ marginBottom: 14 }}>
            {MOODS.map((m) => (
              <button key={m.l} type="button" className={"db-mood-btn" + (mood === m.e ? " active" : "")} onClick={() => pickMood(m.e)} title={m.l}>
                {m.e}
              </button>
            ))}
          </div>
          <textarea
            className="db-textarea" style={{ minHeight: 260 }}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => save(text, mood)}
            placeholder="What happened today? What are you carrying, or letting go of?"
          />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
            <span className="db-wordcount">{wordCount} word{wordCount === 1 ? "" : "s"}{savedFlash ? " · saved" : ""}</span>
            <button className="db-btn db-btn--primary db-btn--sm" onClick={() => save(text, mood)}>Save entry</button>
          </div>
        </div>

        <div className="db-card">
          <div className="db-card-head"><h3><BookOpen size={17} /> Recent pages</h3></div>
          {entries.length === 0 ? (
            <EmptyState icon={BookOpen} title="No entries yet" hint="Your written days will collect here." />
          ) : (
            <div>
              {entries.map(([k, v]) => (
                <div key={k} className="db-entry-card" style={{ cursor: "pointer" }} onClick={() => setSelected(parseDateKey(k))}>
                  <div className="db-entry-date">{formatShort(parseDateKey(k))} {v.mood || ""}</div>
                  <div className="db-entry-preview">{v.text.slice(0, 110)}{v.text.length > 110 ? "…" : ""}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* ---------------------------------------------------------
   SETTINGS
--------------------------------------------------------- */
function SettingsView({ profile, settings, habits, userEmail, onUpdateSettings, onUpdateProfile, onDeleteHabit, onLogout, onWipeData, theme, onToggleTheme }) {
  const [waterGoal, setWaterGoal] = useState(settings.waterGoal);
  const [calorieGoal, setCalorieGoal] = useState(settings.calorieGoal);
  const [name, setName] = useState(profile.name);
  const [confirmingWipe, setConfirmingWipe] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [pwStatus, setPwStatus] = useState("");

  function saveGoals() {
    const w = Number(waterGoal), c = Number(calorieGoal);
    if (w > 0 && c > 0) {
      onUpdateSettings({ waterGoal: w, calorieGoal: c });
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1200);
    }
  }

  function saveName() {
    const t = name.trim();
    if (t) onUpdateProfile({ name: t });
    else setName(profile.name);
  }

  async function changePassword() {
    if (newPassword.length < 6) { setPwStatus("Needs at least 6 characters."); return; }
    setPwStatus("Saving…");
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setPwStatus(error ? "Couldn't update — try again." : "Password updated.");
    if (!error) setNewPassword("");
  }

  return (
    <>
      <div className="db-topbar">
        <div>
          <div className="db-eyebrow">Settings</div>
          <h2 className="db-page-title">Tune the ledger</h2>
        </div>
      </div>

      <div className="db-grid db-grid--2">
        <div className="db-stack">
          <div className="db-card">
            <div className="db-card-head"><h3><User size={17} /> Profile</h3></div>
            <Field label="Display name">
              <input className="db-input" value={name} onChange={(e) => setName(e.target.value)} onBlur={saveName} maxLength={24} />
            </Field>
            <Field label="Avatar">
              <div className="db-emoji-pick" style={{ marginTop: 8 }}>
                {EMOJI_CHOICES.map((em) => (
                  <button key={em} type="button" className={"db-emoji-opt" + (profile.emoji === em ? " active" : "")} onClick={() => onUpdateProfile({ emoji: em })}>
                    {em}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Email">
              <input className="db-input" value={userEmail} disabled style={{ opacity: 0.6 }} />
            </Field>
          </div>

          <div className="db-card">
            <div className="db-card-head"><h3><GlassWater size={17} /> Daily goals</h3></div>
            <div className="db-form-row">
              <Field label="Water goal (ml)">
                <input className="db-input" type="number" min="0" value={waterGoal} onChange={(e) => setWaterGoal(e.target.value)} onBlur={saveGoals} />
              </Field>
              <Field label="Calorie goal (kcal)">
                <input className="db-input" type="number" min="0" value={calorieGoal} onChange={(e) => setCalorieGoal(e.target.value)} onBlur={saveGoals} />
              </Field>
            </div>
            {savedFlash && <p style={{ fontSize: 12, color: "var(--sage)", marginTop: 8 }}>Saved.</p>}
          </div>

          <div className="db-card">
            <div className="db-card-head"><h3><Sun size={17} /> Appearance</h3></div>
            <div className="db-settings-row" style={{ padding: 0, border: "none" }}>
              <div>
                <div className="db-settings-label" style={{ fontSize: 14 }}>Dark mode</div>
                <div className="db-settings-hint">Easier on the eyes for late-night planning.</div>
              </div>
              <button className={"db-toggle" + (theme === "dark" ? " on" : "")} onClick={onToggleTheme} aria-pressed={theme === "dark"} aria-label="Toggle dark mode">
                <span className="db-toggle-knob" />
              </button>
            </div>
          </div>
        </div>

        <div className="db-stack">
          <div className="db-card">
            <div className="db-card-head"><h3><Flame size={17} /> Manage habits</h3></div>
            {habits.length === 0 ? (
              <EmptyState icon={Flame} title="No habits yet" />
            ) : (
              habits.map((h) => (
                <div key={h.id} className="db-habit-manage-row">
                  <span style={{ fontSize: 17 }}>{h.icon}</span>
                  <span style={{ flex: 1, fontSize: 13.5 }}>{h.name}</span>
                  <button className="db-icon-btn db-icon-btn--danger" onClick={() => onDeleteHabit(h.id)} aria-label={`Delete ${h.name}`}><Trash2 size={14} /></button>
                </div>
              ))
            )}
          </div>

          <div className="db-card">
            <div className="db-card-head"><h3><Lock size={17} /> Account &amp; security</h3></div>
            <Field label="New password">
              <input className="db-input" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="At least 6 characters" />
            </Field>
            <button className="db-btn db-btn--ghost db-btn--sm" style={{ marginTop: 10 }} onClick={changePassword}>Update password</button>
            {pwStatus && <p style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 8 }}>{pwStatus}</p>}
            <p className="db-settings-hint" style={{ maxWidth: "none", marginTop: 14 }}>
              This account is private — your to-dos, habits, journal, and logs are protected by row-level
              security in the database and only visible when you're signed in.
            </p>
          </div>

          <div className="db-card">
            <div className="db-card-head"><h3>Account</h3></div>
            <button className="db-btn db-btn--ghost" onClick={onLogout} style={{ marginBottom: 14 }}><LogOut size={15} /> Log out</button>
            <div className="db-danger-zone">
              <div className="db-settings-label" style={{ fontSize: 13.5, color: "var(--clay)" }}>Delete my data</div>
              <div className="db-settings-hint">Removes your to-dos, habits, gym log, meals, and journal. This can't be undone. Your login itself stays active, so you can start fresh anytime.</div>
              <button className="db-btn db-btn--danger db-btn--sm" style={{ marginTop: 10 }} onClick={() => setConfirmingWipe(true)}>Delete my data</button>
            </div>
          </div>
        </div>
      </div>

      {confirmingWipe && (
        <ConfirmDialog
          title="Delete all your data?"
          message={`This permanently removes everything in ${profile.name}'s Daybook — to-dos, habits, gym logs, meals, and journal entries. There's no way to undo this.`}
          confirmLabel="Delete forever"
          danger
          onCancel={() => setConfirmingWipe(false)}
          onConfirm={() => { setConfirmingWipe(false); onWipeData(); }}
        />
      )}
    </>
  );
}
/* ---------------------------------------------------------
   APP — Supabase auth, data orchestration, routing
--------------------------------------------------------- */
export default function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [view, setView] = useState("dashboard");
  const [loadingData, setLoadingData] = useState(false);
  const [toast, setToast] = useState(null);

  const [todos, setTodos] = useState([]);
  const [events, setEvents] = useState([]);
  const [habits, setHabits] = useState([]);
  const [habitLogs, setHabitLogs] = useState({});
  const [gym, setGym] = useState([]);
  const [nutrition, setNutrition] = useState({});
  const [journal, setJournal] = useState({});
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);

  function showError(msg) { setToast({ type: "error", message: msg }); }

  useEffect(() => {
    if (!supabaseConfigured) { setAuthLoading(false); return; }
    let mounted = true;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      handleSession(session);
      setAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      handleSession(session);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSession(session) {
    const nextUser = session ? session.user : null;
    setUser(nextUser);
    setCurrentUserId(nextUser ? nextUser.id : null);
    if (nextUser) {
      loadProfileAndData(nextUser.id);
    } else {
      setProfile(null);
      setTodos([]); setEvents([]); setHabits([]); setHabitLogs({});
      setGym([]); setNutrition({}); setJournal({}); setSettings(DEFAULT_SETTINGS);
      setView("dashboard");
    }
  }

  async function loadProfileAndData(userId) {
    setProfileLoading(true);
    try {
      const { data: profileRow, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .maybeSingle();
      if (error) {
        showError("Couldn't load your profile.");
        setProfileLoading(false);
        return;
      }
      if (!profileRow) {
        setProfile(null); // no profile row yet — App will show onboarding
        setProfileLoading(false);
        return;
      }
      setProfile(profileRow);
      setProfileLoading(false);
      await loadPdata();
    } catch (e) {
      showError("Couldn't load your profile.");
      setProfileLoading(false);
    }
  }

  async function loadPdata() {
    setLoadingData(true);
    try {
      const [t, e, h, hl, g, n, j, s] = await Promise.all([
        KV.get("todos"), KV.get("events"), KV.get("habits"), KV.get("habitlogs"),
        KV.get("gym"), KV.get("nutrition"), KV.get("journal"), KV.get("settings"),
      ]);
      setTodos(t || []);
      setEvents(e || []);
      setHabits(h || []);
      setHabitLogs(hl || {});
      setGym(g || []);
      setNutrition(n || {});
      setJournal(j || {});
      setSettings(s || DEFAULT_SETTINGS);
    } catch (e) {
      showError("Some of your data couldn't be loaded. Try refreshing.");
    }
    setLoadingData(false);
  }

  async function completeOnboarding({ name, emoji }) {
    if (!user) return false;
    const { data, error } = await supabase
      .from("profiles")
      .insert({ id: user.id, name, emoji })
      .select()
      .maybeSingle();
    if (error) { console.error(error); return false; }
    setProfile(data);
    await loadPdata();
    return true;
  }

  function logout() {
    supabase.auth.signOut();
  }

  // ---- persistence helpers ----
  function saveTodos(next) { setTodos(next); KV.set("todos", next).then((ok) => !ok && showError("Couldn't save your to-dos.")); }
  function saveEvents(next) { setEvents(next); KV.set("events", next).then((ok) => !ok && showError("Couldn't save your calendar.")); }
  function saveHabits(next) { setHabits(next); KV.set("habits", next).then((ok) => !ok && showError("Couldn't save your habits.")); }
  function saveHabitLogs(next) { setHabitLogs(next); KV.set("habitlogs", next).then((ok) => !ok && showError("Couldn't save your check-ins.")); }
  function saveGym(next) { setGym(next); KV.set("gym", next).then((ok) => !ok && showError("Couldn't save your workout.")); }
  function saveNutrition(next) { setNutrition(next); KV.set("nutrition", next).then((ok) => !ok && showError("Couldn't save your meals or water.")); }
  function saveJournal(next) { setJournal(next); KV.set("journal", next).then((ok) => !ok && showError("Couldn't save your journal entry.")); }
  function saveSettings(next) { setSettings(next); KV.set("settings", next).then((ok) => !ok && showError("Couldn't save your settings.")); }

  // ---- To-dos ----
  function addTodo(text, type, dk) { saveTodos([...todos, { id: uid(), text, type, dateKey: dk, done: false, createdAt: Date.now() }]); }
  function toggleTodo(id) { saveTodos(todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t))); }
  function deleteTodo(id) { saveTodos(todos.filter((t) => t.id !== id)); }
  function quickAddTodayTodo(text) { addTodo(text, "daily", dateKey(new Date())); }

  // ---- Calendar ----
  function addEvent(ev) { saveEvents([...events, ev]); }
  function deleteEvent(id) { saveEvents(events.filter((e) => e.id !== id)); }

  // ---- Habits ----
  function addHabit(h) { saveHabits([...habits, h]); }
  function deleteHabit(id) { saveHabits(habits.filter((h) => h.id !== id)); }
  function toggleHabitOnDate(habitId, dk) {
    const current = habitLogs[dk] || [];
    const has = current.includes(habitId);
    const nextList = has ? current.filter((id) => id !== habitId) : [...current, habitId];
    saveHabitLogs({ ...habitLogs, [dk]: nextList });
  }
  function toggleHabitToday(habitId) { toggleHabitOnDate(habitId, dateKey(new Date())); }

  // ---- Gym ----
  function addWorkout(w) { saveGym([...gym, w]); }
  function deleteWorkout(id) { saveGym(gym.filter((g) => g.id !== id)); }

  // ---- Nutrition ----
  function addWater(ml, dk) {
    const day = nutrition[dk] || { water: 0, meals: [] };
    const nextWater = clamp(day.water + ml, 0, 20000);
    saveNutrition({ ...nutrition, [dk]: { ...day, water: nextWater } });
  }
  function addMeal(dk, meal) {
    const day = nutrition[dk] || { water: 0, meals: [] };
    saveNutrition({ ...nutrition, [dk]: { ...day, meals: [...(day.meals || []), meal] } });
  }
  function deleteMeal(dk, mealId) {
    const day = nutrition[dk] || { water: 0, meals: [] };
    saveNutrition({ ...nutrition, [dk]: { ...day, meals: (day.meals || []).filter((m) => m.id !== mealId) } });
  }

  // ---- Journal ----
  function saveJournalEntry(dk, entry) { saveJournal({ ...journal, [dk]: entry }); }

  // ---- Settings & profile ----
  function updateSettings(partial) { saveSettings({ ...settings, ...partial }); }
  function toggleTheme() { updateSettings({ theme: settings.theme === "dark" ? "light" : "dark" }); }

  async function updateProfile(partial) {
    const next = { ...profile, ...partial };
    setProfile(next);
    const { error } = await supabase.from("profiles").update(partial).eq("id", profile.id);
    if (error) showError("Couldn't save your profile changes.");
  }

  async function wipeData() {
    await KV.clearAll();
    setTodos([]); setEvents([]); setHabits([]); setHabitLogs({});
    setGym([]); setNutrition({}); setJournal({}); setSettings(DEFAULT_SETTINGS);
  }

  const theme = settings.theme === "dark" ? "dark" : "light";

  if (!supabaseConfigured) {
    return (
      <div className="db-root" data-theme="light">
        <GlobalStyles />
        <div className="db-landing">
          <div className="db-landing-inner">
            <div className="db-landing-mark"><div className="db-landing-mark-inner"><BookOpen size={28} /></div></div>
            <h1>Daybook</h1>
            <p className="db-landing-tag">Almost there — this app needs a Supabase project connected before it can run.</p>
            <div className="db-error-banner" style={{ textAlign: "left" }}>
              <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>Copy <code>.env.example</code> to <code>.env</code>, add your Supabase project URL and anon key, then restart the dev server. See README.md for the full setup.</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (authLoading || (user && profileLoading)) {
    return (
      <div className="db-root" data-theme="light">
        <GlobalStyles />
        <div className="db-loading-screen"><div className="db-spin" /><span>Opening the ledger…</span></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="db-root" data-theme="light">
        <GlobalStyles />
        <AuthScreen />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="db-root" data-theme="light">
        <GlobalStyles />
        <OnboardingModal onCreate={completeOnboarding} />
      </div>
    );
  }

  return (
    <div className="db-root" data-theme={theme}>
      <GlobalStyles />
      <div className="db-shell">
        <Sidebar view={view} setView={setView} profile={profile} onLogout={logout} />
        <main className="db-main">
          {loadingData ? (
            <div className="db-loading-screen" style={{ minHeight: "50vh" }}>
              <div className="db-spin" />
              <span>Turning to today's page…</span>
            </div>
          ) : (
            <>
              {view === "dashboard" && (
                <Dashboard
                  profile={profile} todos={todos} habits={habits} habitLogs={habitLogs}
                  events={events} nutrition={nutrition} journal={journal} settings={settings}
                  onToggleTodo={toggleTodo} onQuickAddTodo={quickAddTodayTodo}
                  onToggleHabit={toggleHabitToday} onAddWater={(ml) => addWater(ml, dateKey(new Date()))}
                  setView={setView}
                />
              )}
              {view === "calendar" && (
                <CalendarView events={events} todos={todos} onAddEvent={addEvent} onDeleteEvent={deleteEvent} />
              )}
              {view === "todos" && (
                <TodosView todos={todos} onAddTodo={addTodo} onToggleTodo={toggleTodo} onDeleteTodo={deleteTodo} />
              )}
              {view === "habits" && (
                <HabitsView habits={habits} habitLogs={habitLogs} onAddHabit={addHabit} onToggleHabitToday={toggleHabitToday} onDeleteHabit={deleteHabit} />
              )}
              {view === "gym" && (
                <GymView gym={gym} onAddWorkout={addWorkout} onDeleteWorkout={deleteWorkout} />
              )}
              {view === "nutrition" && (
                <NutritionView nutrition={nutrition} settings={settings} onAddWater={addWater} onAddMeal={addMeal} onDeleteMeal={deleteMeal} />
              )}
              {view === "journal" && (
                <JournalView journal={journal} onSaveEntry={saveJournalEntry} />
              )}
              {view === "settings" && (
                <SettingsView
                  profile={profile} settings={settings} habits={habits} userEmail={user.email}
                  onUpdateSettings={updateSettings} onUpdateProfile={updateProfile}
                  onDeleteHabit={deleteHabit} onLogout={logout}
                  onWipeData={wipeData} theme={theme} onToggleTheme={toggleTheme}
                />
              )}
            </>
          )}
        </main>
      </div>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
