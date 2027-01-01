import {
  STORAGE_KEY,
  LEGACY_V5_STORAGE_KEY,
  LEGACY_STORAGE_KEY,
  LEGACY_SEED_SESSION_IDS,
  LEGACY_SEED_PAY_IDS,
  EXERCISE_NAME_ALIASES,
  CATEGORY_META,
  MUSCLE_META,
  MUSCLE_ORDER,
  DAY_COLORS,
  DAY_COLOR_PALETTE,
  INITIAL_EXERCISES,
  INITIAL_TEMPLATES,
  INITIAL_LIBRARY_PACKS,
  INITIAL_PLAN_PACKS,
  INITIAL_TIMER_PRESETS,
  INITIAL_SESSIONS,
  INITIAL_PAY_ENTRIES,
  INITIAL_SETTINGS,
} from './data.js';
import { calculateMetrics, formatPct, formatKg } from './formulas.js';
import {
  DEFAULT_PENGGE_RULES,
  buildWorkoutFromTemplate,
  getCycleTags,
} from './pengge.js';
import { TimerEngine, formatHMS, formatShortMS } from './timer.js';
import { attachDragReorder, reorderArray } from './drag.js';
import { ICONS } from './icons.js';
import {
  getMonthlyTabName,
  getMonthSessionsSorted,
  monthSessionsToTSV,
  syncFitMonthToGAS,
  syncPayMonthToGAS,
  pullFitMonthFromGAS,
  pullPayMonthFromGAS,
  pullAllFromGAS,
  syncConfigToGAS,
  pullConfigFromGAS,
} from './sync.js';

// ==================== HELPERS ====================
function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// ==================== STATE & DECOUPLED PACKS ====================
const TIMER_PRESETS_BACKUP_KEY = 'syncfit_timer_presets_v1';

function loadBackedUpTimerPresets() {
  try {
    const raw = localStorage.getItem(TIMER_PRESETS_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function backupTimerPresets(presets) {
  if (!Array.isArray(presets)) return;
  try {
    localStorage.setItem(TIMER_PRESETS_BACKUP_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage write errors
  }
}

function inferExerciseMuscle(ex) {
  if (ex?.muscle && MUSCLE_META[ex.muscle]) return ex.muscle;
  const seed = INITIAL_EXERCISES.find((x) => x.id === ex?.id);
  if (seed?.muscle) return seed.muscle;
  const name = String(ex?.name || '').toLowerCase();
  if (/後束|側平舉|推舉|實力推|聳肩|前平舉|肩(?!伸|屈)/.test(name)) return 'shoulders';
  if (/臥推|夾胸|飛鳥|胸|雙槓|俯臥撐/.test(name)) return 'chest';
  if (/划船|引體|下拉|背|面拉|直臂/.test(name)) return 'back';
  if (/蹲|硬拉|rdl|腿|臀|提踵|弓步|箭步/.test(name)) return 'legs';
  if (/臂|彎舉|三頭|二頭|屈伸|錘式|法式|腕/.test(name)) return 'arms';
  if (/腹|捲腹|棒式|平板|核心|舉腿|輪|懸垂/.test(name)) return 'core';
  return '';
}

function backfillTemplateSnapshots(planPacks, libraryPacks) {
  const lookup = {};
  for (const pack of libraryPacks || []) {
    for (const ex of pack.exercises || []) {
      if (ex && ex.id && !lookup[ex.id]) {
        lookup[ex.id] = ex;
      }
    }
  }
  for (const ex of INITIAL_EXERCISES) {
    if (!lookup[ex.id]) lookup[ex.id] = ex;
  }

  // Prefer user's own existing plan pack weights when backfilling missing library workingWeight
  const planWeightMap = {};
  for (const p of planPacks || []) {
    for (const tpl of p.templates || []) {
      for (const item of tpl.items || []) {
        const w = Number(item.workingWeight) || 0;
        if (item.exerciseId && w > 0 && planWeightMap[item.exerciseId] === undefined) {
          planWeightMap[item.exerciseId] = w;
        }
      }
    }
  }
  const seedWeightMap = {};
  for (const ex of INITIAL_EXERCISES) {
    seedWeightMap[ex.id] = Number(ex.workingWeight) || 0;
  }

  // Strictly non-destructive: only fill missing muscle or missing workingWeight
  for (const pack of libraryPacks || []) {
    pack.exercises = (pack.exercises || []).map((ex) => {
      if (!ex) return ex;
      let next = ex;
      if (!next.muscle) {
        const inferred = inferExerciseMuscle(next);
        if (inferred) {
          next = { ...next, muscle: inferred };
        }
      }
      if (typeof next.workingWeight !== 'number') {
        const filled = next.isBodyweight ? 0 : (planWeightMap[next.id] ?? seedWeightMap[next.id] ?? 0);
        next = { ...next, workingWeight: filled };
      }
      return next;
    });
  }
  for (const p of planPacks || []) {
    for (const tpl of p.templates || []) {
      tpl.items = (tpl.items || []).map((item) => {
        const ref = lookup[item.exerciseId];
        const next = { ...item };
        if (ref) {
          next.name = item.name || ref.name;
          next.category = item.category || ref.category;
          if (!next.muscle) {
            next.muscle = ref.muscle || inferExerciseMuscle(next) || '';
          }
          next.isBodyweight =
            typeof item.isBodyweight === 'boolean' ? item.isBodyweight : Boolean(ref.isBodyweight);
          if (typeof next.workingWeight !== 'number') {
            next.workingWeight = Number(ref.workingWeight) || 0;
          }
        } else {
          if (!next.muscle) {
            const inferred = inferExerciseMuscle(next);
            if (inferred) next.muscle = inferred;
          }
          if (typeof next.workingWeight !== 'number') {
            next.workingWeight = Number(item.workingWeight) || 0;
          }
        }
        return next;
      });
    }
  }
}

function normalizeState(parsed = {}) {
  const libraryPacks =
    Array.isArray(parsed.libraryPacks) && parsed.libraryPacks.length > 0
      ? clone(parsed.libraryPacks).map((p, idx) => ({
          id: p.id || `lib_${Date.now()}_${idx}`,
          name: p.name || `動作庫 ${idx + 1}`,
          isDefault: Boolean(p.isDefault),
          exercises: Array.isArray(p.exercises) ? p.exercises : [],
        }))
      : [
          {
            id: 'lib_default',
            name: '推拉二分（預設）',
            isDefault: true,
            exercises: Array.isArray(parsed.exercises)
              ? clone(parsed.exercises)
              : clone(INITIAL_EXERCISES),
          },
        ];

  const planPacks =
    Array.isArray(parsed.planPacks) && parsed.planPacks.length > 0
      ? clone(parsed.planPacks).map((p, idx) => ({
          id: p.id || `plan_${Date.now()}_${idx}`,
          name: p.name || `課表 ${idx + 1}`,
          isDefault: Boolean(p.isDefault),
          templates:
            Array.isArray(p.templates) && p.templates.length > 0
              ? p.templates
              : [{ id: 'Day 1', name: 'Day 1', color: DAY_COLOR_PALETTE[0], items: [] }],
        }))
      : [
          {
            id: 'plan_default',
            name: '推拉二分（預設）',
            isDefault: true,
            templates:
              Array.isArray(parsed.templates) && parsed.templates.length > 0
                ? clone(parsed.templates)
                : clone(INITIAL_TEMPLATES),
          },
        ];

  backfillTemplateSnapshots(planPacks, libraryPacks);

  const activeLibraryPackId = libraryPacks.some((p) => p.id === parsed.activeLibraryPackId)
    ? parsed.activeLibraryPackId
    : libraryPacks[0].id;
  const activePlanPackId = planPacks.some((p) => p.id === parsed.activePlanPackId)
    ? parsed.activePlanPackId
    : planPacks[0].id;

  const activeLib = libraryPacks.find((p) => p.id === activeLibraryPackId) || libraryPacks[0];
  const activePlan = planPacks.find((p) => p.id === activePlanPackId) || planPacks[0];

  const cleanSettings = { ...clone(INITIAL_SETTINGS), ...(parsed.settings || {}) };
  delete cleanSettings.gasWriteKey;

  return {
    libraryPacks,
    activeLibraryPackId: activeLib.id,
    planPacks,
    activePlanPackId: activePlan.id,
    exercises: activeLib.exercises,
    templates: activePlan.templates,
    penggeRules: parsed.penggeRules ? clone(parsed.penggeRules) : clone(DEFAULT_PENGGE_RULES),
    timerPresets: Array.isArray(parsed.timerPresets)
      ? clone(parsed.timerPresets)
      : clone(loadBackedUpTimerPresets() || INITIAL_TIMER_PRESETS),
    sessions: Array.isArray(parsed.sessions) ? clone(parsed.sessions) : clone(INITIAL_SESSIONS),
    payEntries: Array.isArray(parsed.payEntries)
      ? clone(parsed.payEntries)
      : clone(INITIAL_PAY_ENTRIES),
    settings: cleanSettings,
    activeDraft: parsed.activeDraft ? clone(parsed.activeDraft) : null,
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return normalizeState(JSON.parse(raw));
    }

    // Seamless migration from v5: refresh built-in default packs to weight-free library + explicit names/weights, keep all custom packs & real logs
    const v5Raw = localStorage.getItem(LEGACY_V5_STORAGE_KEY);
    if (v5Raw) {
      const v5 = JSON.parse(v5Raw);
      const nextLibPacks = Array.isArray(v5.libraryPacks)
        ? clone(v5.libraryPacks).map((p) =>
            p.id === 'lib_default'
              ? { ...p, exercises: clone(INITIAL_EXERCISES) }
              : p
          )
        : clone(INITIAL_LIBRARY_PACKS);

      const nextPlanPacks = Array.isArray(v5.planPacks)
        ? clone(v5.planPacks).map((p) =>
            p.id === 'plan_default'
              ? { ...p, templates: clone(INITIAL_TEMPLATES) }
              : p
          )
        : clone(INITIAL_PLAN_PACKS);

      // Migrate custom plan pack item weights from legacy v5 library packs BEFORE stripping
      const oldLibWeightMap = {};
      for (const lp of v5.libraryPacks || []) {
        for (const ex of lp.exercises || []) {
          if (ex && ex.id && typeof ex.workingWeight === 'number' && oldLibWeightMap[ex.id] === undefined) {
            oldLibWeightMap[ex.id] = ex.workingWeight;
          }
        }
      }
      for (const pp of nextPlanPacks) {
        if (pp.id === 'plan_default') continue;
        for (const tpl of pp.templates || []) {
          for (const item of tpl.items || []) {
            if (typeof item.workingWeight !== 'number') {
              item.workingWeight = oldLibWeightMap[item.exerciseId] || 0;
            }
          }
        }
      }

      const cleanedSessions = Array.isArray(v5.sessions)
        ? v5.sessions.filter((s) => s && !LEGACY_SEED_SESSION_IDS.has(s.id))
        : [];
      const cleanedPay = Array.isArray(v5.payEntries)
        ? v5.payEntries.filter((p) => p && !LEGACY_SEED_PAY_IDS.has(p.id))
        : [];

      const migrated = normalizeState({
        ...v5,
        libraryPacks: nextLibPacks,
        planPacks: nextPlanPacks,
        sessions: cleanedSessions,
        payEntries: cleanedPay,
      });

      const draftHasDoneSet = (migrated.activeDraft?.exercises || []).some((ex) =>
        (ex.sets || []).some((s) => s.done)
      );
      if (!migrated.activeDraft?.editingSessionId && !draftHasDoneSet) {
        migrated.activeDraft = null;
      }

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        localStorage.removeItem(LEGACY_V5_STORAGE_KEY);
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch {
        // Ignore storage write errors
      }
      return migrated;
    }

    // One-time seamless migration from legacy v4: strip sample logs, keep user settings & real data
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      const cleanedSessions = Array.isArray(legacy.sessions)
        ? legacy.sessions.filter((s) => s && !LEGACY_SEED_SESSION_IDS.has(s.id))
        : [];
      const cleanedPay = Array.isArray(legacy.payEntries)
        ? legacy.payEntries.filter((p) => p && !LEGACY_SEED_PAY_IDS.has(p.id))
        : [];
      const cleanedDraft =
        legacy.activeDraft &&
        legacy.activeDraft.editingSessionId &&
        LEGACY_SEED_SESSION_IDS.has(legacy.activeDraft.editingSessionId)
          ? null
          : legacy.activeDraft || null;

      const migrated = normalizeState({
        ...legacy,
        libraryPacks: clone(INITIAL_LIBRARY_PACKS),
        planPacks: clone(INITIAL_PLAN_PACKS),
        sessions: cleanedSessions,
        payEntries: cleanedPay,
        activeDraft: cleanedDraft,
      });
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch {
        // Ignore storage write errors
      }
      return migrated;
    }
  } catch (e) {
    console.warn('Failed to parse state, resetting:', e);
  }

  return normalizeState({
    libraryPacks: INITIAL_LIBRARY_PACKS,
    activeLibraryPackId: INITIAL_LIBRARY_PACKS[0].id,
    planPacks: INITIAL_PLAN_PACKS,
    activePlanPackId: INITIAL_PLAN_PACKS[0].id,
    sessions: INITIAL_SESSIONS,
    payEntries: INITIAL_PAY_ENTRIES,
    settings: INITIAL_SETTINGS,
    activeDraft: null,
  });
}

let state = loadState();

function getActiveLibraryPack() {
  let pack = state.libraryPacks.find((p) => p.id === state.activeLibraryPackId);
  if (!pack) {
    pack = state.libraryPacks[0];
    if (pack) state.activeLibraryPackId = pack.id;
  }
  return pack;
}

function getActivePlanPack() {
  let pack = state.planPacks.find((p) => p.id === state.activePlanPackId);
  if (!pack) {
    pack = state.planPacks[0];
    if (pack) state.activePlanPackId = pack.id;
  }
  return pack;
}

function syncActivePackPointers() {
  const libPack = getActiveLibraryPack();
  const planPack = getActivePlanPack();
  if (libPack) state.exercises = libPack.exercises;
  if (planPack) state.templates = planPack.templates;
}

function saveState() {
  const libPack = getActiveLibraryPack();
  const planPack = getActivePlanPack();
  if (libPack) libPack.exercises = state.exercises;
  if (planPack) planPack.templates = state.templates;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    backupTimerPresets(state.timerPresets);
  } catch (e) {
    console.warn('Storage save error:', e);
  }
}

function getExercisesById() {
  const map = {};
  for (const pack of state.libraryPacks || []) {
    for (const ex of pack.exercises || []) {
      if (ex && ex.id && !map[ex.id]) map[ex.id] = ex;
    }
  }
  // Active library pack always takes precedence
  for (const ex of state.exercises || []) {
    if (ex && ex.id) map[ex.id] = ex;
  }
  return map;
}

function getDayColor(dayType) {
  const activeTpl = (state.templates || []).find((t) => t.id === dayType || t.name === dayType);
  if (activeTpl?.color) return activeTpl.color;
  for (const pack of state.planPacks || []) {
    const found = (pack.templates || []).find((t) => t.id === dayType || t.name === dayType);
    if (found?.color) return found.color;
  }
  if (DAY_COLORS[dayType]) return DAY_COLORS[dayType];
  let hash = 0;
  const s = String(dayType || '');
  for (let i = 0; i < s.length; i++) {
    hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  }
  return DAY_COLOR_PALETTE[hash % DAY_COLOR_PALETTE.length];
}

function formatShortDayLabel(dayType) {
  const s = String(dayType || '').trim();
  if (!s) return '練';
  if (s.startsWith('PUSH ')) return s.replace('PUSH ', '推');
  if (s.startsWith('PULL ')) return s.replace('PULL ', '拉');
  if (s.startsWith('UPPER ')) return s.replace('UPPER ', '上');
  if (s.startsWith('LOWER ')) return s.replace('LOWER ', '下');
  return s.length > 4 ? s.slice(0, 4) : s;
}

function getPlanWeightsByExId() {
  const map = {};
  for (const tpl of state.templates || []) {
    for (const item of tpl.items || []) {
      const w = Number(item.workingWeight) || 0;
      if (item.exerciseId && w > 0 && map[item.exerciseId] === undefined) {
        map[item.exerciseId] = w;
      }
    }
  }
  return map;
}

function createDraftForDay(dayType, date = todayISO(), week = state.settings.currentWeek, cycleSelection = null) {
  const tpl = state.templates.find((t) => t.id === dayType) || state.templates[0];
  const sel = cycleSelection || {
    bpPhase: 'none',
    bpStageId: 'BP1',
    sqPhase: 'none',
    sqStageId: 'SQ1',
  };
  const exercises = tpl
    ? buildWorkoutFromTemplate(
        tpl,
        getExercisesById(),
        state.penggeRules,
        sel,
        getPlanWeightsByExId()
      )
    : [];
  return {
    editingSessionId: null,
    date,
    week,
    dayType: tpl ? tpl.id : 'Day 1',
    cycleSelection: sel,
    note: '',
    startedAt: null,
    endedAt: null,
    durationSec: 0,
    exercises,
  };
}

const launchToday = todayISO();
if (!state.activeDraft || state.activeDraft.date !== launchToday) {
  const todaySessions = (state.sessions || []).filter((s) => s && s.date === launchToday);
  const todaySession =
    todaySessions.find((s) => s.dayType === state.activeDraft?.dayType) ||
    todaySessions[todaySessions.length - 1] ||
    null;
  if (todaySession) {
    state.activeDraft = {
      editingSessionId: todaySession.id,
      date: todaySession.date,
      week: todaySession.week,
      dayType: todaySession.dayType,
      cycleSelection: todaySession.cycleSelection
        ? clone(todaySession.cycleSelection)
        : { bpPhase: 'none', bpStageId: 'BP1', sqPhase: 'none', sqStageId: 'SQ1' },
      note: todaySession.note || '',
      startedAt: todaySession.startedAt || null,
      endedAt: todaySession.endedAt || null,
      durationSec: Number(todaySession.durationSec) || 0,
      exercises: clone(todaySession.exercises),
    };
  } else {
    state.activeDraft = createDraftForDay(
      state.activeDraft?.dayType || state.templates[0]?.id || 'Day 1',
      launchToday,
      state.settings.currentWeek
    );
  }
  saveState();
}

function createEmptyPayDraft(date = todayISO()) {
  return {
    editingId: null,
    date,
    breakfast: '',
    lunch: '',
    dinner: '',
    items: [],
  };
}

// Support optional sharing query params (?readonly=1&module=pay&gas=...)
try {
  const sp = new URLSearchParams(window.location.search);
  let settingsChanged = false;
  if (sp.get('readonly') === '1') {
    state.settings.readOnlyMode = true;
    settingsChanged = true;
  }
  const qGas = sp.get('gas');
  if (qGas && qGas.startsWith('https://')) {
    state.settings.gasWebAppUrl = qGas.trim();
    settingsChanged = true;
  }
  const qMod = sp.get('module');
  if (qMod === 'pay' || qMod === 'fit') {
    state.settings.lastActiveModule = qMod;
    settingsChanged = true;
  }
  if (settingsChanged) saveState();
} catch {
  // Ignore URL parsing errors
}

const initToday = todayISO();
const [initYear, initMonth] = initToday.split('-').map(Number);

const initTimerPreset =
  (state.settings.lastTimerPresetId &&
    state.timerPresets.find((p) => p.id === state.settings.lastTimerPresetId)) ||
  (state.settings.lastTimerSec == null
    ? state.timerPresets.find((p) => p.id === 'tp_5') ||
      state.timerPresets[state.timerPresets.length - 1] ||
      null
    : null);
const initPickerSec =
  Number(state.settings.lastTimerSec) > 0
    ? Number(state.settings.lastTimerSec)
    : initTimerPreset
      ? initTimerPreset.seconds
      : 180;

// UI transient state
const ui = {
  activeModule: state.settings.lastActiveModule === 'pay' ? 'pay' : 'fit',
  activeTab: 'train',
  expandedWarmupIds: new Set(),
  expandedLibIds: new Set(),
  expandedWorkoutIds: new Set(),
  lastCheckedExId: null,
  // Calendar state
  calMode: 'month',
  calYear: initYear,
  calMonth: initMonth - 1,
  calSelectedDate: initToday,
  // Plan editor state
  planSubTab: 'templates',
  planSelectedDayId: state.templates[0]?.id || 'Day 1',
  planSimBpPhase: 'none',
  planSimBpStage: 'BP1',
  planSimSqPhase: 'none',
  planSimSqStage: 'SQ1',
  ruleLift: 'BP',
  rulePhase: 'volume',
  // Library state
  libFilter: 'all',
  libMuscleFilter: 'all',
  // Timer UI state
  timerSubTab: 'picker',
  pickerSec: initPickerSec,
  selectedPresetId: initTimerPreset ? initTimerPreset.id : null,
  // PAY Calendar state
  payMode: 'month',
  payYear: initYear,
  payMonth: initMonth - 1,
  paySelectedDate: initToday,
};

// ==================== DOM REFS ====================
const mainView = document.getElementById('mainView');
const topBarTitle = document.getElementById('topBarTitle');
const topBarActions = document.getElementById('topBarActions');
const bottomNav = document.getElementById('bottomNav');
const miniTimerBar = document.getElementById('miniTimerBar');
const miniTimerTime = document.getElementById('miniTimerTime');
const miniTimerCtx = document.getElementById('miniTimerCtx');
const miniTimerControls = document.getElementById('miniTimerControls');
const sideDrawer = document.getElementById('sideDrawer');
const drawerBackdrop = document.getElementById('drawerBackdrop');
const drawerBody = document.getElementById('drawerBody');
const modalBackdrop = document.getElementById('modalBackdrop');
const bottomSheet = document.getElementById('bottomSheet');
const sheetTitle = document.getElementById('sheetTitle');
const sheetBody = document.getElementById('sheetBody');
const toastEl = document.getElementById('toast');

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2200);
}

// ==================== TIMER ENGINE ====================
const timer = new TimerEngine(
  (snap) => {
    updateTimerDisplays(snap);
  },
  () => {
    showToast('時間到，請點擊停止');
    updateTimerDisplays(timer.getSnapshot());
    if (ui.activeModule === 'fit' && ui.activeTab === 'timer') {
      ui.timerSubTab = 'running';
      renderMain();
    }
  },
  () => {
    updateTimerDisplays(timer.getSnapshot());
    if (ui.activeModule === 'fit' && ui.activeTab === 'timer') {
      ui.timerSubTab = 'picker';
      renderMain();
    }
  }
);
timer.setAlarmOptions(state.settings.enableSound, state.settings.enableVibrate);
timer.setWebTone(state.settings.webAlarmTone || 'classic');

function startRestTimer(seconds, label, contextText = '') {
  timer.setAlarmOptions(state.settings.enableSound, state.settings.enableVibrate);
  timer.setWebTone(state.settings.webAlarmTone || 'classic');
  timer.start(seconds, label, contextText);
  ui.timerSubTab = 'running';
  updateTimerDisplays(timer.getSnapshot());
  showToast(`開始計時 ${formatShortMS(seconds)}`);
}

let lastMiniMode = '';
function updateTimerDisplays(snap) {
  const isRinging = snap.status === 'ringing';
  const active = snap.status === 'running' || snap.status === 'paused' || isRinging;
  const showMini = active && (ui.activeModule !== 'fit' || ui.activeTab !== 'timer');

  miniTimerBar.classList.toggle('hidden', !showMini);
  miniTimerBar.classList.toggle('ringing', isRinging);

  if (showMini) {
    miniTimerTime.textContent = isRinging ? '時間到' : formatHMS(snap.remainingSec);
    miniTimerCtx.textContent = isRinging
      ? `${snap.contextText || snap.label} · 點擊停止`
      : (snap.status === 'paused' ? '已暫停 · ' : '') + (snap.contextText || snap.label);

    const nextMode = isRinging ? 'ringing' : 'running';
    if (lastMiniMode !== nextMode) {
      lastMiniMode = nextMode;
      if (isRinging) {
        miniTimerControls.innerHTML = `
          <button class="mini-stop-square" id="miniBtnStopRing" aria-label="停止響鈴">
            ${ICONS.stop(16)}
          </button>
        `;
        document.getElementById('miniBtnStopRing').addEventListener('click', () => {
          timer.stop();
          showToast('已停止響鈴');
        });
      } else {
        miniTimerControls.innerHTML = `
          <button class="mini-pill-btn" id="miniBtnPlus30">+30s</button>
          <button class="mini-pill-btn mini-pill-danger" id="miniBtnStop">結束</button>
        `;
        document.getElementById('miniBtnPlus30').addEventListener('click', () => timer.adjust(30));
        document.getElementById('miniBtnStop').addEventListener('click', () => {
          timer.stop();
          showToast('已結束計時');
        });
      }
    }
  } else {
    lastMiniMode = '';
  }

  if (ui.activeModule === 'fit' && ui.activeTab === 'timer' && ui.timerSubTab === 'running') {
    const timeEl = document.getElementById('ringTimeText');
    const fgEl = document.getElementById('ringFgCircle');
    const lblEl = document.getElementById('ringContextLabel');
    if (timeEl) timeEl.textContent = formatHMS(snap.remainingSec);
    if (lblEl) {
      lblEl.textContent = isRinging
        ? '時間到 · 點擊停止'
        : snap.status === 'paused'
          ? `已暫停 · ${snap.contextText || snap.label}`
          : snap.contextText || snap.label;
    }
    if (fgEl) {
      const circ = 2 * Math.PI * 108;
      fgEl.style.strokeDashoffset = String(circ * (1 - snap.progress));
      fgEl.style.stroke = isRinging ? '#F87171' : '#738BFF';
    }
  }
}

document.getElementById('miniTimerClickOpen').addEventListener('click', () => {
  ui.activeModule = 'fit';
  ui.activeTab = 'timer';
  ui.timerSubTab = 'running';
  renderAll();
});

// ==================== DRAWER & BOTTOM SHEET ====================
function openDrawer() {
  renderDrawer();
  sideDrawer.classList.remove('dragging');
  sideDrawer.style.transform = '';
  drawerBackdrop.style.opacity = '';
  drawerBackdrop.style.transition = '';
  drawerBackdrop.classList.remove('hidden');
  sideDrawer.classList.add('open');
  sideDrawer.setAttribute('aria-hidden', 'false');
}
function closeDrawer() {
  sideDrawer.classList.remove('dragging');
  sideDrawer.style.transform = '';
  drawerBackdrop.style.opacity = '';
  drawerBackdrop.style.transition = '';
  drawerBackdrop.classList.add('hidden');
  sideDrawer.classList.remove('open');
  sideDrawer.setAttribute('aria-hidden', 'true');
}
document.getElementById('btnOpenDrawer').addEventListener('click', openDrawer);
document.getElementById('btnCloseDrawer').addEventListener('click', closeDrawer);
drawerBackdrop.addEventListener('click', closeDrawer);

function openSheet(title, htmlContent, onBind) {
  sheetTitle.textContent = title;
  sheetBody.innerHTML = htmlContent;
  modalBackdrop.classList.remove('hidden');
  bottomSheet.classList.remove('hidden');
  if (onBind) onBind(sheetBody);
}
function closeSheet() {
  window.Capacitor?.Plugins?.RestAlarm?.stopPreviewTone?.().catch(() => {});
  modalBackdrop.classList.add('hidden');
  bottomSheet.classList.add('hidden');
}
document.getElementById('btnCloseSheet').addEventListener('click', closeSheet);
modalBackdrop.addEventListener('click', closeSheet);

function openConfirmSheet(title, message, confirmLabel, onConfirm) {
  openSheet(
    title,
    `
      <div style="font-size:14px;color:var(--text-dim);margin-bottom:16px;">${escapeHtml(message)}</div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-secondary" style="flex:1;" id="btnConfirmCancel">取消</button>
        <button class="btn btn-danger" style="flex:1;" id="btnConfirmOk">${escapeHtml(confirmLabel)}</button>
      </div>
    `,
    (body) => {
      body.querySelector('#btnConfirmCancel').addEventListener('click', closeSheet);
      body.querySelector('#btnConfirmOk').addEventListener('click', () => {
        closeSheet();
        onConfirm();
      });
    }
  );
}

// ==================== BOTTOM NAV ====================
bottomNav.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    ui.activeModule = 'fit';
    state.settings.lastActiveModule = 'fit';
    saveState();
    ui.activeTab = btn.dataset.tab;
    mainView.scrollTop = 0;
    renderAll();
  });
});

// ==================== RENDER ORCHESTRATOR ====================
function renderAll() {
  bottomNav.classList.toggle('hidden', ui.activeModule !== 'fit');
  bottomNav.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === ui.activeTab);
  });

  renderTopBar();
  renderMain();
  updateTimerDisplays(timer.getSnapshot());
}

function renderTopBar() {
  const roBadge = state.settings.readOnlyMode
    ? `<span class="badge badge-cycle">唯讀</span>`
    : '';

  if (ui.activeModule === 'pay') {
    topBarTitle.textContent = 'PAY 記帳';
    topBarActions.innerHTML = `${roBadge}<button class="btn btn-sm btn-secondary" id="btnPayToday">今天</button><button class="btn btn-sm btn-secondary" id="btnBackToFit">回訓練</button>`;
    document.getElementById('btnPayToday').addEventListener('click', () => {
      const t = todayISO();
      const [y, m] = t.split('-').map(Number);
      ui.payYear = y;
      ui.payMonth = m - 1;
      ui.paySelectedDate = t;
      ui.payMode = 'month';
      renderAll();
    });
    document.getElementById('btnBackToFit').addEventListener('click', () => {
      ui.activeModule = 'fit';
      state.settings.lastActiveModule = 'fit';
      saveState();
      renderAll();
    });
    return;
  }

  const titles = {
    train: '訓練',
    calendar: '日曆',
    plan: '課表',
    library: '動作庫',
    timer: '計時器',
  };
  topBarTitle.textContent = titles[ui.activeTab] || 'SyncFit';

  if (ui.activeTab === 'train') {
    const tabPreview = getMonthlyTabName(
      state.activeDraft.date,
      'FIT',
      state.settings.tabNamingFormat !== 'MMM'
    );
    topBarActions.innerHTML = `${roBadge}<span class="badge badge-main">${escapeHtml(tabPreview)}</span>`;
  } else if (ui.activeTab === 'library') {
    topBarActions.innerHTML = `${roBadge}<button class="btn btn-sm btn-primary" id="btnAddExTop">${ICONS.plus(14)} 動作</button>`;
    document.getElementById('btnAddExTop').addEventListener('click', () => openExerciseFormSheet(null));
  } else if (ui.activeTab === 'calendar') {
    const calMonthPrefix = `${ui.calYear}-${String(ui.calMonth + 1).padStart(2, '0')}`;
    topBarActions.innerHTML = `
      ${roBadge}
      ${state.settings.readOnlyMode ? '' : `<button class="btn btn-sm btn-secondary" id="btnCalSyncMonth">${ICONS.cloud(14)} 同步本月</button>`}
      <button class="btn btn-sm btn-secondary" id="btnCalToday">今天</button>
    `;
    document.getElementById('btnCalSyncMonth')?.addEventListener('click', () => {
      handleSyncFitMonthFlow(calMonthPrefix);
    });
    document.getElementById('btnCalToday').addEventListener('click', () => {
      const t = todayISO();
      const [y, m] = t.split('-').map(Number);
      ui.calYear = y;
      ui.calMonth = m - 1;
      ui.calSelectedDate = t;
      ui.calMode = 'month';
      renderAll();
    });
  } else {
    topBarActions.innerHTML = roBadge;
  }
}

let workoutClockInterval = null;

function stopWorkoutClockTicker() {
  if (workoutClockInterval) {
    clearInterval(workoutClockInterval);
    workoutClockInterval = null;
  }
}

function formatClockHM(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatElapsedHMS(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function formatDurationZh(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  if (hh > 0) return `${hh} 小時 ${mm} 分`;
  if (mm > 0) return `${mm} 分鐘`;
  return `${s} 秒`;
}

function renderMain() {
  stopWorkoutClockTicker();
  if (ui.activeModule === 'pay') {
    renderPayModule();
    return;
  }
  switch (ui.activeTab) {
    case 'train':
      renderTrainView();
      break;
    case 'calendar':
      renderCalendarView();
      break;
    case 'plan':
      renderPlanView();
      break;
    case 'library':
      renderLibraryView();
      break;
    case 'timer':
      renderTimerView();
      break;
  }
}

// ==================== TAB 1: TRAIN VIEW ====================
function renderTrainView() {
  const draft = state.activeDraft;
  const exLibById = getExercisesById();
  const totalSets = draft.exercises.reduce((acc, ex) => acc + ex.sets.length, 0);
  const doneSets = draft.exercises.reduce(
    (acc, ex) => acc + ex.sets.filter((s) => s.done).length,
    0
  );

  const formatStageOpt = (r, phase) =>
    phase === 'peaking' || r.code.includes('×') || r.code.includes('PR')
      ? r.code
      : `${r.code} · ${r.mainSets}×${r.mainReps}`;

  const bpStageOptions =
    draft.cycleSelection.bpPhase === 'none'
      ? '<option value="">—</option>'
      : (state.penggeRules.BP[draft.cycleSelection.bpPhase] || [])
          .map(
            (r) =>
              `<option value="${r.id}" ${draft.cycleSelection.bpStageId === r.id ? 'selected' : ''}>${escapeHtml(formatStageOpt(r, draft.cycleSelection.bpPhase))}</option>`
          )
          .join('');

  const sqStageOptions =
    draft.cycleSelection.sqPhase === 'none'
      ? '<option value="">—</option>'
      : (state.penggeRules.SQ[draft.cycleSelection.sqPhase] || [])
          .map(
            (r) =>
              `<option value="${r.id}" ${draft.cycleSelection.sqStageId === r.id ? 'selected' : ''}>${escapeHtml(formatStageOpt(r, draft.cycleSelection.sqPhase))}</option>`
          )
          .join('');

  const dayPillsHtml = state.templates
    .map(
      (t) =>
        `<button class="day-pill ${draft.dayType === t.id ? 'active' : ''}" data-day="${escapeHtml(t.id)}">${escapeHtml(t.name)}</button>`
    )
    .join('');

  const exercisesHtml = draft.exercises
    .map((ex, exIdx) => {
      const cat = CATEGORY_META[ex.category] || CATEGORY_META.aux;
      const exDoneCount = ex.sets.filter((s) => s.done).length;
      const allDone = ex.sets.length > 0 && exDoneCount === ex.sets.length;
      const isCollapsed = !ui.expandedWorkoutIds.has(ex.id);
      const lib = exLibById[ex.exerciseId];
      const baseWeight = Number(ex.sets[0]?.weight) || Number(getPlanWeightsByExId()[ex.exerciseId]) || 0;
      const baseSets = Number(lib?.defaultSets) || ex.sets.length;
      const baseReps = Number(lib?.defaultReps) || Number(ex.sets[0]?.reps) || ex.targetReps || 5;
      const metrics = calculateMetrics(baseWeight, baseSets, baseReps, state.settings.plateStep);
      const showWarmup = !isCollapsed && ui.expandedWarmupIds.has(ex.id);
      const isPulse = ui.lastCheckedExId === ex.id;

      const warmupHtml = showWarmup
        ? `<div class="warmup-strip tabular">
            ${
              metrics.e1rm
                ? `
              <div class="warmup-chip"><span>1RM</span><strong>${formatKg(metrics.e1rm)}</strong></div>
              ${metrics.warmups
                .map(
                  (w) =>
                    `<div class="warmup-chip"><span>${w.pct}</span><strong>${formatKg(w.weight)}</strong></div>`
                )
                .join('')}
            `
                : `<div class="warmup-chip">徒手 / 未填重</div>`
            }
          </div>`
        : '';

      const weightStep = Number(state.settings.plateStep) || 2.5;
      const setsHtml = ex.sets
        .map(
          (st, sIdx) => `
          <div class="set-row ${st.done ? 'done' : ''}" data-ex="${exIdx}" data-set="${sIdx}">
            <div class="set-idx">#${sIdx + 1}</div>
            <div class="set-input-wrap">
              <div class="set-input-field">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  class="set-input tabular"
                  data-field="weight"
                  placeholder="${ex.isBodyweight ? '徒手' : 'kg'}"
                  value="${ex.isBodyweight && !st.weight ? '' : st.weight}"
                />
                <span class="set-unit">${ex.isBodyweight && !st.weight ? 'BW' : 'kg'}</span>
              </div>
              <div class="set-step-col">
                <button type="button" class="set-step-btn" data-action="stepWeight" data-delta="${weightStep}" aria-label="增加重量">${ICONS.chevronUp(12)}</button>
                <button type="button" class="set-step-btn" data-action="stepWeight" data-delta="${-weightStep}" aria-label="減少重量">${ICONS.chevronDown(12)}</button>
              </div>
            </div>
            <div class="set-x">×</div>
            <div class="set-input-wrap">
              <div class="set-input-field">
                <input
                  type="number"
                  step="1"
                  min="0"
                  class="set-input tabular"
                  data-field="reps"
                  value="${st.reps}"
                />
                <span class="set-unit">次</span>
              </div>
              <div class="set-step-col">
                <button type="button" class="set-step-btn" data-action="stepReps" data-delta="1" aria-label="增加次數">${ICONS.chevronUp(12)}</button>
                <button type="button" class="set-step-btn" data-action="stepReps" data-delta="-1" aria-label="減少次數">${ICONS.chevronDown(12)}</button>
              </div>
            </div>
            <button class="set-check-btn" data-action="toggleSet" aria-label="完成此組">${ICONS.check(15)}</button>
          </div>`
        )
        .join('');

      const topWeight = ex.isBodyweight ? '徒手' : `${formatKg(ex.sets[0]?.weight || 0)}kg`;

      return `
        <div class="ex-card ${allDone ? 'all-done' : ''} ${isCollapsed ? 'collapsed' : ''}" data-ex-idx="${exIdx}" data-drag-idx="${exIdx}">
          <div class="ex-card-head">
            <div class="ex-head-toggle" data-action="toggleCollapse" data-ex-id="${ex.id}">
              <span class="drag-handle" title="拖動排序">${ICONS.grip(15)}</span>
              <div class="ex-title-wrap">
                <div class="ex-title-line">
                  <span class="badge badge-${ex.category}">${cat.short}</span>
                  <span class="ex-name">${escapeHtml(ex.name)}</span>
                  ${ex.ruleNote ? `<span class="badge badge-cycle">${escapeHtml(ex.ruleNote)}</span>` : ''}
                </div>
                <div class="ex-sub tabular">
                  ${
                    isCollapsed
                      ? `<span>${topWeight}</span><span>·</span><span>${ex.sets.length}×${ex.sets[0]?.reps || ex.targetReps || 8}</span><span>·</span><span>休 ${formatShortMS(ex.restSec)}</span>`
                      : `<span>${ex.sets.length} 組</span><span>·</span><span>休 ${formatShortMS(ex.restSec)}</span>`
                  }
                </div>
              </div>
            </div>
            <div class="ex-actions">
              ${
                isCollapsed
                  ? `<span class="ex-done-pill tabular ${allDone ? 'complete' : ''}">${exDoneCount}/${ex.sets.length}</span>
                     <button class="mini-icon-btn" data-action="toggleCollapse" data-ex-id="${ex.id}" title="展開" aria-label="展開">${ICONS.chevronDown(15)}</button>`
                  : `<button class="mini-icon-btn" data-action="toggleWarmup" data-ex-id="${ex.id}" title="熱身重量" aria-label="熱身重量">${ICONS.warmup(15)}</button>
                     <button class="mini-icon-btn" data-action="swapEx" data-ex-idx="${exIdx}" title="調整動作" aria-label="調整動作">${ICONS.edit(14)}</button>
                     <button class="mini-icon-btn" data-action="removeEx" data-ex-idx="${exIdx}" title="移除" aria-label="移除">${ICONS.close(14)}</button>
                     <button class="mini-icon-btn" data-action="toggleCollapse" data-ex-id="${ex.id}" title="摺疊" aria-label="摺疊">${ICONS.chevronUp(15)}</button>`
              }
            </div>
          </div>
          ${
            isCollapsed
              ? ''
              : `${warmupHtml}
          <div class="set-list">${setsHtml}</div>
          <div class="ex-card-footer">
            <div class="ex-footer-left">
              <button class="btn btn-sm btn-secondary" data-action="addSet" data-ex-idx="${exIdx}">${ICONS.plus(13)} 組</button>
              <button class="btn btn-sm btn-secondary" data-action="delSet" data-ex-idx="${exIdx}">${ICONS.minus(13)} 組</button>
            </div>
            <button class="rest-launch-btn ${isPulse ? 'pulse' : ''}" data-action="startRest" data-ex-idx="${exIdx}">
              ${ICONS.hourglass(13)} ${formatShortMS(ex.restSec)}
            </button>
          </div>`
          }
        </div>
      `;
    })
    .join('');

  const isClockRunning = Boolean(draft.startedAt && !draft.endedAt);
  const isClockFinished = Boolean(draft.startedAt && draft.endedAt);
  const elapsedNowSec = isClockRunning
    ? Math.max(0, Math.floor((Date.now() - draft.startedAt) / 1000))
    : Number(draft.durationSec) || 0;

  let clockBarHtml = '';
  if (isClockRunning) {
    clockBarHtml = `
      <div class="workout-clock-bar running">
        <div class="workout-clock-info">
          <span class="workout-live-dot"></span>
          <div>
            <div class="workout-clock-title tabular">訓練中 · <span id="workoutElapsedText">${formatElapsedHMS(elapsedNowSec)}</span></div>
            <div class="workout-clock-sub tabular">開始於 ${formatClockHM(draft.startedAt)}</div>
          </div>
        </div>
        <div class="workout-clock-actions">
          <button class="btn btn-sm btn-danger" id="btnEndWorkout">${ICONS.stop(13)} 結束訓練</button>
        </div>
      </div>
    `;
  } else if (isClockFinished) {
    clockBarHtml = `
      <div class="workout-clock-bar finished">
        <div class="workout-clock-info">
          ${ICONS.clock(16)}
          <div>
            <div class="workout-clock-title tabular">已完成 · ${formatDurationZh(elapsedNowSec)}</div>
            <div class="workout-clock-sub tabular">${formatClockHM(draft.startedAt)} – ${formatClockHM(draft.endedAt)}</div>
          </div>
        </div>
        <div class="workout-clock-actions">
          <button class="btn btn-sm btn-secondary" id="btnResumeWorkout">繼續</button>
          <button class="mini-icon-btn" id="btnResetWorkoutClock" title="重置計時" aria-label="重置計時">${ICONS.reset(14)}</button>
        </div>
      </div>
    `;
  } else {
    clockBarHtml = `
      <div class="workout-clock-bar">
        <div class="workout-clock-info">
          ${ICONS.clock(16)}
          <div>
            <div class="workout-clock-title">尚未開始計時</div>
            <div class="workout-clock-sub">點擊動作卡片展開組數，按住把手可拖曳排序</div>
          </div>
        </div>
        <div class="workout-clock-actions">
          <button class="btn btn-sm btn-primary" id="btnStartWorkout">${ICONS.play(12)} 開始訓練</button>
        </div>
      </div>
    `;
  }

  mainView.innerHTML = `
    <div class="train-top-grid">
      <div class="card card-compact">
        <div class="session-meta-grid">
          <div>
            <label class="field-label">日期</label>
            <input type="date" id="trainDateInput" value="${draft.date}" />
          </div>
          <div>
            <label class="field-label">週次</label>
            <div class="week-stepper tabular">
              <button id="btnWeekDec" aria-label="減少週次">${ICONS.minus(14)}</button>
              <span class="week-val">W${draft.week}</span>
              <button id="btnWeekInc" aria-label="增加週次">${ICONS.plus(14)}</button>
            </div>
          </div>
        </div>
        <div class="day-pill-row">${dayPillsHtml}</div>
      </div>

      <div class="card card-compact cycle-card">
        <div class="cycle-row">
          <div class="cycle-lift-tag">BP</div>
          <select id="selBpPhase">
            <option value="none" ${draft.cycleSelection.bpPhase === 'none' ? 'selected' : ''}>無</option>
            <option value="volume" ${draft.cycleSelection.bpPhase === 'volume' ? 'selected' : ''}>儲備</option>
            <option value="peaking" ${draft.cycleSelection.bpPhase === 'peaking' ? 'selected' : ''}>轉化</option>
          </select>
          <select id="selBpStage" ${draft.cycleSelection.bpPhase === 'none' ? 'disabled' : ''}>
            ${bpStageOptions}
          </select>
        </div>
        <div class="cycle-row">
          <div class="cycle-lift-tag">SQ</div>
          <select id="selSqPhase">
            <option value="none" ${draft.cycleSelection.sqPhase === 'none' ? 'selected' : ''}>無</option>
            <option value="volume" ${draft.cycleSelection.sqPhase === 'volume' ? 'selected' : ''}>儲備</option>
            <option value="peaking" ${draft.cycleSelection.sqPhase === 'peaking' ? 'selected' : ''}>轉化</option>
          </select>
          <select id="selSqStage" ${draft.cycleSelection.sqPhase === 'none' ? 'disabled' : ''}>
            ${sqStageOptions}
          </select>
        </div>
      </div>
    </div>

    ${clockBarHtml}

    <div class="stats-strip tabular">
      <div class="stat-box">
        <div class="stat-num accent">${totalSets}</div>
        <div class="stat-label">當天組數</div>
      </div>
      <div class="stat-box">
        <div class="stat-num">${doneSets} / ${totalSets}</div>
        <div class="stat-label">已完成</div>
      </div>
      <div class="stat-box">
        <div class="stat-num">${draft.exercises.length}</div>
        <div class="stat-label">動作數</div>
      </div>
    </div>

    <div id="trainExercisesWrap">
      ${exercisesHtml || '<div class="card" style="text-align:center;color:var(--text-dim);">尚未加入動作</div>'}
    </div>

    <button class="btn btn-secondary btn-block" id="btnAddWorkoutEx" style="margin-bottom:10px;">
      ${ICONS.plus(15)} 新增動作
    </button>

    <div class="card card-compact">
      <input type="text" id="trainNoteInput" placeholder="備註（選填）" value="${escapeHtml(draft.note || '')}" />
      <div class="save-bar">
        <button class="btn btn-primary" id="btnSaveSession">${ICONS.save(15)} 儲存</button>
        ${state.settings.readOnlyMode ? '' : `<button class="btn btn-secondary" id="btnSyncSession">${ICONS.cloud(15)} 同步本月</button>`}
      </div>
    </div>
  `;

  bindTrainEvents();
}

function applyCycleAndRebuildDraft() {
  const draft = state.activeDraft;
  const tpl = state.templates.find((t) => t.id === draft.dayType) || state.templates[0];
  draft.exercises = buildWorkoutFromTemplate(
    tpl,
    getExercisesById(),
    state.penggeRules,
    draft.cycleSelection,
    getPlanWeightsByExId()
  );
  saveState();
  renderMain();
}

function bindTrainEvents() {
  const draft = state.activeDraft;

  if (draft.startedAt && !draft.endedAt) {
    workoutClockInterval = setInterval(() => {
      const el = document.getElementById('workoutElapsedText');
      if (!el || !state.activeDraft?.startedAt || state.activeDraft?.endedAt) {
        stopWorkoutClockTicker();
        return;
      }
      el.textContent = formatElapsedHMS(Math.floor((Date.now() - state.activeDraft.startedAt) / 1000));
    }, 1000);
  }

  document.getElementById('btnStartWorkout')?.addEventListener('click', () => {
    draft.startedAt = Date.now();
    draft.endedAt = null;
    draft.durationSec = 0;
    saveState();
    renderMain();
    showToast(`開始訓練（${formatClockHM(draft.startedAt)}）`);
  });

  document.getElementById('btnEndWorkout')?.addEventListener('click', () => {
    draft.endedAt = Date.now();
    draft.durationSec = Math.max(0, Math.floor((draft.endedAt - (draft.startedAt || draft.endedAt)) / 1000));
    const saved = persistActiveDraftToSessions();
    renderMain();
    showToast(`已結束並儲存 ${saved.date}（${formatDurationZh(draft.durationSec)}）`);
  });

  document.getElementById('btnResumeWorkout')?.addEventListener('click', () => {
    draft.endedAt = null;
    saveState();
    renderMain();
    showToast('已繼續訓練計時');
  });

  document.getElementById('btnResetWorkoutClock')?.addEventListener('click', () => {
    openConfirmSheet('重置訓練計時', '清除這次的開始／結束時間紀錄？', '重置', () => {
      draft.startedAt = null;
      draft.endedAt = null;
      draft.durationSec = 0;
      saveState();
      renderMain();
      showToast('已重置訓練計時');
    });
  });

  document.getElementById('trainDateInput').addEventListener('change', (e) => {
    draft.date = e.target.value;
    saveState();
    renderTopBar();
  });

  document.getElementById('btnWeekDec').addEventListener('click', () => {
    draft.week = Math.max(1, (Number(draft.week) || 1) - 1);
    state.settings.currentWeek = draft.week;
    saveState();
    renderMain();
  });

  document.getElementById('btnWeekInc').addEventListener('click', () => {
    draft.week = (Number(draft.week) || 1) + 1;
    state.settings.currentWeek = draft.week;
    saveState();
    renderMain();
  });

  mainView.querySelectorAll('.day-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextDay = btn.dataset.day;
      if (nextDay === draft.dayType) return;
      state.activeDraft = createDraftForDay(
        nextDay,
        draft.date,
        draft.week,
        clone(draft.cycleSelection)
      );
      ui.lastCheckedExId = null;
      ui.expandedWorkoutIds.clear();
      saveState();
      renderMain();
    });
  });

  const selBpPhase = document.getElementById('selBpPhase');
  const selBpStage = document.getElementById('selBpStage');
  const selSqPhase = document.getElementById('selSqPhase');
  const selSqStage = document.getElementById('selSqStage');

  selBpPhase.addEventListener('change', (e) => {
    draft.cycleSelection.bpPhase = e.target.value;
    if (e.target.value !== 'none') {
      draft.cycleSelection.bpStageId = state.penggeRules.BP[e.target.value][0].id;
    }
    applyCycleAndRebuildDraft();
  });
  selBpStage.addEventListener('change', (e) => {
    draft.cycleSelection.bpStageId = e.target.value;
    applyCycleAndRebuildDraft();
  });
  selSqPhase.addEventListener('change', (e) => {
    draft.cycleSelection.sqPhase = e.target.value;
    if (e.target.value !== 'none') {
      draft.cycleSelection.sqStageId = state.penggeRules.SQ[e.target.value][0].id;
    }
    applyCycleAndRebuildDraft();
  });
  selSqStage.addEventListener('change', (e) => {
    draft.cycleSelection.sqStageId = e.target.value;
    applyCycleAndRebuildDraft();
  });

  document.getElementById('trainNoteInput').addEventListener('input', (e) => {
    draft.note = e.target.value;
    saveState();
  });

  const wrap = document.getElementById('trainExercisesWrap');
  attachDragReorder(wrap, {
    itemSelector: '.ex-card[data-drag-idx]',
    onReorder(fromIdx, toIdx) {
      if (reorderArray(draft.exercises, fromIdx, toIdx)) {
        saveState();
        renderMain();
      }
    },
  });

  wrap.addEventListener('input', (e) => {
    const input = e.target.closest('.set-input');
    if (!input) return;
    const row = input.closest('.set-row');
    const exIdx = Number(row.dataset.ex);
    const setIdx = Number(row.dataset.set);
    const field = input.dataset.field;
    draft.exercises[exIdx].sets[setIdx][field] = input.value === '' ? 0 : Number(input.value);
    saveState();
  });

  wrap.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'stepWeight' || action === 'stepReps') {
      const row = btn.closest('.set-row');
      const exIdx = Number(row.dataset.ex);
      const setIdx = Number(row.dataset.set);
      const ex = draft.exercises[exIdx];
      const st = ex?.sets?.[setIdx];
      if (!st) return;
      const delta = Number(btn.dataset.delta) || 0;
      if (action === 'stepWeight') {
        const cur = Number(st.weight) || 0;
        const next = Math.max(0, Math.round((cur + delta) * 100) / 100);
        st.weight = next;
        const input = row.querySelector('.set-input[data-field="weight"]');
        if (input) input.value = ex.isBodyweight && next === 0 ? '' : String(next);
        const unit = row.querySelector('.set-input[data-field="weight"] + .set-unit');
        if (unit) unit.textContent = ex.isBodyweight && next === 0 ? 'BW' : 'kg';
      } else {
        const cur = Number(st.reps) || 0;
        const next = Math.max(0, Math.round(cur + delta));
        st.reps = next;
        const input = row.querySelector('.set-input[data-field="reps"]');
        if (input) input.value = String(next);
      }
      saveState();
      return;
    }

    if (action === 'toggleSet') {
      const row = btn.closest('.set-row');
      const exIdx = Number(row.dataset.ex);
      const setIdx = Number(row.dataset.set);
      const ex = draft.exercises[exIdx];
      const st = ex.sets[setIdx];
      st.done = !st.done;
      if (st.done) {
        ui.lastCheckedExId = ex.id;
        if (state.settings.autoStartRestOnCheck && timer.status === 'idle') {
          startRestTimer(ex.restSec, ex.name, `${ex.name} 第${setIdx + 1}組`);
        }
      }
      saveState();
      renderMain();
      return;
    }

    if (action === 'toggleCollapse') {
      if (e.target.closest('.drag-handle')) return;
      const id = btn.dataset.exId;
      if (ui.expandedWorkoutIds.has(id)) ui.expandedWorkoutIds.delete(id);
      else ui.expandedWorkoutIds.add(id);
      renderMain();
      return;
    }

    if (action === 'toggleWarmup') {
      const id = btn.dataset.exId;
      if (ui.expandedWarmupIds.has(id)) ui.expandedWarmupIds.delete(id);
      else ui.expandedWarmupIds.add(id);
      renderMain();
      return;
    }

    const exIdx = Number(btn.dataset.exIdx);
    const ex = draft.exercises[exIdx];
    if (!ex) return;

    if (action === 'startRest') {
      const completedCount = ex.sets.filter((s) => s.done).length;
      startRestTimer(ex.restSec, ex.name, `${ex.name} 第${Math.max(1, completedCount)}組`);
      ui.lastCheckedExId = null;
      renderMain();
    } else if (action === 'addSet') {
      const last = ex.sets[ex.sets.length - 1] || { weight: 0, reps: 8 };
      ex.sets.push({ weight: last.weight, reps: last.reps, done: false });
      saveState();
      renderMain();
    } else if (action === 'delSet') {
      if (ex.sets.length > 1) {
        ex.sets.pop();
        saveState();
        renderMain();
      }
    } else if (action === 'removeEx') {
      draft.exercises.splice(exIdx, 1);
      saveState();
      renderMain();
    } else if (action === 'swapEx') {
      openEditWorkoutExSheet(exIdx);
    }
  });

  document.getElementById('btnAddWorkoutEx').addEventListener('click', () => {
    openCategoryExercisePicker((libEx) => {
      const initW = libEx.isBodyweight ? 0 : getPlanWeightsByExId()[libEx.id] || Number(libEx.workingWeight) || 0;
      const newEx = {
        id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        exerciseId: libEx.id,
        name: libEx.name,
        category: libEx.category,
        isBodyweight: !!libEx.isBodyweight,
        restSec: libEx.defaultRestSec || 120,
        targetSets: libEx.defaultSets || 3,
        targetReps: libEx.defaultReps || 8,
        ruleNote: '',
        sets: Array.from({ length: libEx.defaultSets || 3 }, () => ({
          weight: initW,
          reps: libEx.defaultReps || 8,
          done: false,
        })),
      };
      draft.exercises.push(newEx);
      ui.expandedWorkoutIds.add(newEx.id);
      saveState();
      closeSheet();
      renderMain();
    });
  });

  document.getElementById('btnSaveSession').addEventListener('click', () => {
    const saved = persistActiveDraftToSessions();
    showToast(`已儲存 ${saved.date} (${saved.dayType})`);
    renderMain();
  });

  document.getElementById('btnSyncSession')?.addEventListener('click', () => {
    const saved = persistActiveDraftToSessions();
    handleSyncFitMonthFlow(saved.date.slice(0, 7));
  });
}

function persistActiveDraftToSessions() {
  const draft = state.activeDraft;
  const cycleTags = getCycleTags(state.penggeRules, draft.cycleSelection);

  const sessionObj = {
    id: draft.editingSessionId || `log_${draft.date}_${draft.dayType.replace(/\s+/g, '')}_${Date.now()}`,
    date: draft.date,
    week: Number(draft.week) || 1,
    dayType: draft.dayType,
    cycleSelection: clone(draft.cycleSelection),
    cycleTags,
    note: draft.note || '',
    startedAt: draft.startedAt || null,
    endedAt: draft.endedAt || null,
    durationSec: Number(draft.durationSec) || (draft.startedAt && draft.endedAt ? Math.max(0, Math.floor((draft.endedAt - draft.startedAt) / 1000)) : 0),
    synced: false,
    exercises: clone(draft.exercises),
  };

  const existingIdx = state.sessions.findIndex(
    (s) =>
      (draft.editingSessionId && s.id === draft.editingSessionId) ||
      (s.date === sessionObj.date && s.dayType === sessionObj.dayType)
  );
  if (existingIdx >= 0) {
    sessionObj.id = state.sessions[existingIdx].id;
    state.sessions[existingIdx] = sessionObj;
  } else {
    state.sessions.push(sessionObj);
  }
  draft.editingSessionId = sessionObj.id;

  ui.calSelectedDate = sessionObj.date;
  const [y, m] = sessionObj.date.split('-').map(Number);
  if (y && m) {
    ui.calYear = y;
    ui.calMonth = m - 1;
  }

  saveState();
  return sessionObj;
}

async function handleSyncFitMonthFlow(monthPrefix) {
  const targetTab = getMonthlyTabName(
    `${monthPrefix}-01`,
    'FIT',
    state.settings.tabNamingFormat !== 'MMM'
  );
  const includeAux = state.settings.syncIncludeAux !== false;
  const monthSessions = getMonthSessionsSorted(state.sessions, monthPrefix);

  if (monthSessions.length === 0) {
    showToast(`${monthPrefix} 尚無可同步紀錄`);
    return;
  }

  if (state.settings.gasWebAppUrl && state.settings.gasWebAppUrl.trim()) {
    showToast(`正在同步整月 (${monthSessions.length} 場) 至 ${targetTab}...`);
    try {
      await syncFitMonthToGAS(
        state.settings.gasWebAppUrl,
        monthPrefix,
        state.sessions,
        state.settings
      );
      monthSessions.forEach((s) => (s.synced = true));
      saveState();
      showToast(`已同步 ${monthSessions.length} 場至 ${targetTab}`);
      renderMain();
      return;
    } catch (err) {
      showToast(`同步失敗：${err.message}`);
    }
  }

  const tsv = monthSessionsToTSV(monthSessions, includeAux);
  openSheet(
    `同步整月 (${targetTab} · ${monthSessions.length} 場)`,
    `
      <div class="field-group">
        <label class="field-label">Apps Script 網址</label>
        <input type="url" id="quickGasUrl" placeholder="https://script.google.com/macros/s/.../exec" value="${escapeHtml(state.settings.gasWebAppUrl || '')}" />
      </div>
      <div style="display:flex;gap:8px;margin-bottom:12px;">
        <button class="btn btn-primary" style="flex:1;" id="btnSaveAndSyncGas">${ICONS.cloud(15)} 儲存並同步本月</button>
        <button class="btn btn-secondary" id="btnCopyTsvNow">${ICONS.copy(14)} 複製整月</button>
      </div>
      <textarea rows="6" readonly style="font-family:monospace;font-size:12px;">${escapeHtml(tsv)}</textarea>
    `,
    (body) => {
      body.querySelector('#btnCopyTsvNow').addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(tsv);
          showToast('已複製整月 TSV');
        } catch {
          showToast('請手動複製');
        }
      });
      body.querySelector('#btnSaveAndSyncGas').addEventListener('click', async () => {
        const url = body.querySelector('#quickGasUrl').value.trim();
        state.settings.gasWebAppUrl = url;
        saveState();
        if (!url) {
          showToast('請輸入部署網址');
          return;
        }
        try {
          await syncFitMonthToGAS(url, monthPrefix, state.sessions, state.settings);
          monthSessions.forEach((s) => (s.synced = true));
          saveState();
          closeSheet();
          renderMain();
          showToast(`已同步 ${monthSessions.length} 場至 ${targetTab}`);
        } catch (err) {
          showToast(`同步錯誤：${err.message}`);
        }
      });
    }
  );
}

function parseCycleCodesToTags(codes) {
  if (!Array.isArray(codes)) return [];
  return codes
    .map((raw) => String(raw || '').trim().toUpperCase())
    .filter(Boolean)
    .map((code) => {
      const m = code.match(/^(BP|SQ|DL)(\d+)$/);
      if (m) {
        const num = Number(m[2]);
        return {
          lift: m[1],
          phase: num <= 3 ? 'intensity' : 'volume',
          code,
        };
      }
      return { lift: '', phase: '', code };
    });
}

function mergePulledFitSessions(pulledSessions) {
  if (!Array.isArray(pulledSessions) || pulledSessions.length === 0) return 0;

  const exByName = {};
  const exById = {};
  for (const ex of state.exercises) {
    exByName[ex.name.trim().toLowerCase()] = ex;
    exById[ex.id] = ex;
  }

  const ordered = [...pulledSessions].sort((a, b) =>
    (a?.date || '') > (b?.date || '') ? 1 : (a?.date || '') < (b?.date || '') ? -1 : 0
  );

  const draftHasDoneSet = (state.activeDraft?.exercises || []).some((ex) =>
    (ex.sets || []).some((s) => s.done)
  );
  const canRefreshDraft = !state.activeDraft?.editingSessionId && !draftHasDoneSet;

  let mergedCount = 0;
  for (const raw of ordered) {
    if (!raw || !raw.date) continue;
    const mappedExercises = (raw.exercises || []).map((rx, idx) => {
      const cleanName = String(rx.name || '').trim();
      const aliasId = EXERCISE_NAME_ALIASES[cleanName];
      const matched = exByName[cleanName.toLowerCase()] || (aliasId ? exById[aliasId] : null);
      const sets = (rx.sets || []).map((st) => ({
        weight: Number(st.weight) || 0,
        reps: Number(st.reps) || 0,
        done: true,
      }));
      return {
        id: `pull_${raw.date}_${idx}_${Date.now()}`,
        exerciseId: matched ? matched.id : `sheet_${cleanName.toLowerCase().replace(/\s+/g, '_')}`,
        name: matched ? matched.name : cleanName,
        category: matched ? matched.category : 'aux',
        isBodyweight: matched ? Boolean(matched.isBodyweight) : Boolean(rx.isBodyweight),
        restSec: matched ? matched.defaultRestSec || 120 : 120,
        sets,
      };
    });

    const sessionObj = {
      id: `log_${raw.date.replaceAll('-', '_')}`,
      date: raw.date,
      week: Number(raw.week) || 1,
      dayType: raw.dayType || state.templates[0]?.id || 'Day 1',
      cycleTags: parseCycleCodesToTags(raw.cycleCodes),
      synced: true,
      note: raw.note || '',
      exercises: mappedExercises,
    };

    const existingIdx = state.sessions.findIndex((s) => s.date === raw.date);
    if (existingIdx >= 0) {
      sessionObj.id = state.sessions[existingIdx].id;
      state.sessions[existingIdx] = sessionObj;
    } else {
      state.sessions.push(sessionObj);
    }

    if (canRefreshDraft && state.activeDraft && state.activeDraft.date === raw.date) {
      state.activeDraft = {
        ...clone(sessionObj),
        editingSessionId: sessionObj.id,
      };
    }
    mergedCount++;
  }

  state.sessions.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  saveState();
  return mergedCount;
}

function mergePulledPayEntries(pulledEntries) {
  if (!Array.isArray(pulledEntries) || pulledEntries.length === 0) return 0;

  let mergedCount = 0;
  for (const raw of pulledEntries) {
    if (!raw || !raw.date) continue;
    const entryObj = {
      id: `pay_${raw.date.replaceAll('-', '_')}`,
      date: raw.date,
      breakfast: Number(raw.breakfast) || 0,
      lunch: Number(raw.lunch) || 0,
      dinner: Number(raw.dinner) || 0,
      items: Array.isArray(raw.items)
        ? raw.items.map((it) => ({
            type: it.type || '購物',
            amount: Number(it.amount) || 0,
            note: String(it.note || '').trim(),
          }))
        : [],
    };

    const existingIdx = state.payEntries.findIndex((p) => p.date === raw.date);
    if (existingIdx >= 0) {
      entryObj.id = state.payEntries[existingIdx].id;
      state.payEntries[existingIdx] = entryObj;
    } else {
      state.payEntries.push(entryObj);
    }
    mergedCount++;
  }

  state.payEntries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  saveState();
  return mergedCount;
}

async function handlePullFitMonthFlow(monthPrefix) {
  if (!state.settings.gasWebAppUrl || !state.settings.gasWebAppUrl.trim()) {
    showToast('請先在側欄填入 Apps Script 網址');
    return;
  }
  const targetTab = getMonthlyTabName(
    `${monthPrefix}-01`,
    'FIT',
    state.settings.tabNamingFormat !== 'MMM'
  );
  showToast(`正在從試算表拉取 ${targetTab}...`);
  try {
    const res = await pullFitMonthFromGAS(
      state.settings.gasWebAppUrl,
      monthPrefix,
      state.settings
    );
    if (!res.found) {
      showToast(`試算表找不到 ${res.tab}`);
      return;
    }
    const count = mergePulledFitSessions(res.sessions);
    renderMain();
    showToast(`已從 ${res.tab} 拉取 ${count} 場訓練`);
  } catch (err) {
    showToast(`拉取失敗：${err.message}`);
  }
}

async function handlePullPayMonthFlow(monthPrefix) {
  if (!state.settings.gasWebAppUrl || !state.settings.gasWebAppUrl.trim()) {
    showToast('請先在側欄填入 Apps Script 網址');
    return;
  }
  const targetTab = getMonthlyTabName(
    `${monthPrefix}-01`,
    'PAY',
    state.settings.tabNamingFormat !== 'MMM'
  );
  showToast(`正在從試算表拉取 ${targetTab}...`);
  try {
    const res = await pullPayMonthFromGAS(
      state.settings.gasWebAppUrl,
      monthPrefix,
      state.settings
    );
    if (!res.found) {
      showToast(`試算表找不到 ${res.tab}`);
      return;
    }
    const count = mergePulledPayEntries(res.entries);
    renderMain();
    showToast(`已從 ${res.tab} 拉取 ${count} 筆記帳`);
  } catch (err) {
    showToast(`拉取失敗：${err.message}`);
  }
}

function handlePullAllFromSheetFlow() {
  if (!state.settings.gasWebAppUrl || !state.settings.gasWebAppUrl.trim()) {
    showToast('請先在側欄填入 Apps Script 網址');
    return;
  }
  openConfirmSheet(
    '從試算表拉取全部月份',
    '會掃描試算表所有月份的 FIT 與 PAY 分頁，並以相同日期合併更新本機資料（其他未出現在試算表的日期會保留）。確定執行？',
    '開始拉取',
    async () => {
      showToast('正在掃描並拉取整份試算表...');
      try {
        const res = await pullAllFromGAS(state.settings.gasWebAppUrl, state.settings);
        const fitCount = mergePulledFitSessions(res.sessions);
        const payCount = mergePulledPayEntries(res.payEntries);
        renderAll();
        showToast(
          `完成！FIT ${res.fitTabs.length} 個分頁(${fitCount}場) · PAY ${res.payTabs.length} 個分頁(${payCount}筆)`
        );
      } catch (err) {
        showToast(`拉取失敗：${err.message}`);
      }
    }
  );
}

function openCategoryExercisePicker(onSelect, initialCat = 'all', options = {}) {
  let activeCat = initialCat || 'all';
  let activeMuscle = options.initialMuscle || 'all';
  const { allowClear = false, onClear = null, title = '選擇動作' } = options;

  function renderPickerBody(body) {
    const cats = ['all', 'main', 'variant', 'aux'];
    const filtered = state.exercises.filter((e) => {
      const catOk = activeCat === 'all' || e.category === activeCat;
      const muscleOk = activeMuscle === 'all' || e.muscle === activeMuscle;
      return catOk && muscleOk;
    });
    const activeLibPack = getActiveLibraryPack();
    body.innerHTML = `
      <div style="font-size:12px;color:var(--text-dim);margin-bottom:8px;">
        目前動作庫：<strong style="color:#B6C4FF;">${escapeHtml(activeLibPack?.name || '')}</strong>
      </div>
      <div class="filter-pills">
        ${cats
          .map(
            (c) =>
              `<button class="filter-pill ${activeCat === c ? 'active' : ''}" data-cat="${c}">${c === 'all' ? '全部' : CATEGORY_META[c].label}</button>`
          )
          .join('')}
        ${allowClear ? `<button class="filter-pill" data-clear-pick="1" style="margin-left:auto;color:var(--red);border-color:rgba(248,113,113,0.35);">清除</button>` : ''}
      </div>
      <div class="filter-pills muscle-pills">
        <button class="filter-pill ${activeMuscle === 'all' ? 'active' : ''}" data-muscle="all">全部部位</button>
        ${MUSCLE_ORDER.map(
          (m) =>
            `<button class="filter-pill ${activeMuscle === m ? 'active' : ''}" data-muscle="${m}">${MUSCLE_META[m].label}</button>`
        ).join('')}
      </div>
      <div>
        ${
          filtered.length > 0
            ? filtered
                .map((ex) => {
                  const cat = CATEGORY_META[ex.category] || CATEGORY_META.aux;
                  const mBadge =
                    ex.muscle && MUSCLE_META[ex.muscle]
                      ? `<span class="badge badge-muscle-${ex.muscle}">${MUSCLE_META[ex.muscle].label}</span>`
                      : '';
                  return `
          <div class="pick-row" data-ex-id="${ex.id}">
            <div style="display:flex;align-items:center;gap:6px;min-width:0;">
              <span class="badge badge-${ex.category}">${cat.short}</span>
              ${mBadge}
              <strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(ex.name)}</strong>
            </div>
            <span class="tabular" style="font-size:12.5px;color:var(--text-dim);flex-shrink:0;">
              ${ex.isBodyweight ? '徒手 · ' : ex.workingWeight ? `${formatKg(ex.workingWeight)}kg · ` : ''}${ex.defaultSets}×${ex.defaultReps} · ${formatShortMS(ex.defaultRestSec)}
            </span>
          </div>`;
                })
                .join('')
            : `<div style="text-align:center;color:var(--text-dim);font-size:13px;padding:18px 8px;">此篩選條件下尚無動作，可切換部位或至「動作庫」新增。</div>`
        }
      </div>
    `;

    body.querySelectorAll('.filter-pill[data-cat]').forEach((p) => {
      p.addEventListener('click', () => {
        activeCat = p.dataset.cat;
        renderPickerBody(body);
      });
    });
    body.querySelectorAll('.filter-pill[data-muscle]').forEach((p) => {
      p.addEventListener('click', () => {
        activeMuscle = p.dataset.muscle;
        renderPickerBody(body);
      });
    });
    const clearBtn = body.querySelector('[data-clear-pick]');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (onClear) onClear();
        closeSheet();
      });
    }
    body.querySelectorAll('.pick-row').forEach((row) => {
      row.addEventListener('click', () => {
        const picked = state.exercises.find((e) => e.id === row.dataset.exId);
        if (picked) onSelect(picked);
      });
    });
  }

  openSheet(title, '', renderPickerBody);
}

function openEditWorkoutExSheet(exIdx) {
  const ex = state.activeDraft.exercises[exIdx];
  openSheet(
    ex.name,
    `
      <div class="field-group">
        <label class="field-label">組間休息（秒）</label>
        <div style="display:flex;gap:6px;margin-bottom:8px;">
          ${[60, 90, 120, 150, 180]
            .map(
              (sec) =>
                `<button class="btn btn-sm ${ex.restSec === sec ? 'btn-primary' : 'btn-secondary'}" data-quick-rest="${sec}">${formatShortMS(sec)}</button>`
            )
            .join('')}
        </div>
        <input type="number" id="editExRestInput" min="15" max="600" step="15" value="${ex.restSec}" />
      </div>
      <div style="display:flex;gap:8px;margin-top:14px;">
        <button class="btn btn-primary" style="flex:1;" id="btnSaveExEdit">套用</button>
        <button class="btn btn-secondary" style="flex:1;" id="btnSwapToAnother">${ICONS.swap(14)} 換動作</button>
      </div>
    `,
    (body) => {
      const restInput = body.querySelector('#editExRestInput');
      body.querySelectorAll('[data-quick-rest]').forEach((b) => {
        b.addEventListener('click', () => {
          restInput.value = b.dataset.quickRest;
        });
      });
      body.querySelector('#btnSaveExEdit').addEventListener('click', () => {
        ex.restSec = Math.max(15, Number(restInput.value) || 120);
        saveState();
        closeSheet();
        renderMain();
      });
      body.querySelector('#btnSwapToAnother').addEventListener('click', () => {
        openCategoryExercisePicker((libEx) => {
          const initW = libEx.isBodyweight ? 0 : getPlanWeightsByExId()[libEx.id] || Number(libEx.workingWeight) || 0;
          state.activeDraft.exercises[exIdx] = {
            ...ex,
            exerciseId: libEx.id,
            name: libEx.name,
            category: libEx.category,
            isBodyweight: !!libEx.isBodyweight,
            restSec: libEx.defaultRestSec || 120,
            sets: Array.from({ length: libEx.defaultSets || 3 }, () => ({
              weight: initW,
              reps: libEx.defaultReps || 8,
              done: false,
            })),
          };
          saveState();
          closeSheet();
          renderMain();
        }, ex.category);
      });
    }
  );
}

// ==================== TAB 2: CALENDAR VIEW ====================
function getSundayWeekRange(isoDate) {
  const [y, m, d] = (isoDate || todayISO()).split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const start = new Date(dt);
  start.setDate(dt.getDate() - dt.getDay());
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const fmt = (dateObj) =>
    `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
  return { startISO: fmt(start), endISO: fmt(end) };
}

function renderCalendarView() {
  const sessionsByDate = {};
  for (const s of state.sessions) {
    if (!sessionsByDate[s.date]) sessionsByDate[s.date] = [];
    sessionsByDate[s.date].push(s);
  }

  let bodyHtml = `
    <div class="segmented">
      <button class="seg-btn ${ui.calMode === 'month' ? 'active' : ''}" data-cal-mode="month">月曆</button>
      <button class="seg-btn ${ui.calMode === 'year' ? 'active' : ''}" data-cal-mode="year">年曆</button>
    </div>
  `;

  if (ui.calMode === 'month') {
    bodyHtml += buildMonthCalendarHtml(sessionsByDate);
  } else {
    bodyHtml += buildYearCalendarHtml(sessionsByDate);
  }

  mainView.innerHTML = bodyHtml;

  mainView.querySelectorAll('[data-cal-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.calMode = btn.dataset.calMode;
      renderMain();
    });
  });

  if (ui.calMode === 'month') bindMonthCalendarEvents();
  else bindYearCalendarEvents();
}

function buildMonthCalendarHtml(sessionsByDate) {
  const year = ui.calYear;
  const month = ui.calMonth;
  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startOffset = firstDay.getDay();
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;

  const monthSessions = state.sessions.filter((s) => s.date.startsWith(monthPrefix));
  const maxWeek = monthSessions.reduce((m, s) => Math.max(m, Number(s.week) || 0), 0);

  const { startISO, endISO } = getSundayWeekRange(ui.calSelectedDate);
  const weekSessions = state.sessions.filter((s) => s.date >= startISO && s.date <= endISO);
  const weekSets = weekSessions.reduce(
    (sum, s) => sum + s.exercises.reduce((a, e) => a + e.sets.length, 0),
    0
  );
  const weekNum = weekSessions.reduce((m, s) => Math.max(m, Number(s.week) || 0), 0);
  const today = todayISO();

  let cellsHtml = '';
  for (let i = 0; i < startOffset; i++) {
    cellsHtml += `<div class="cal-cell empty"></div>`;
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${monthPrefix}-${String(d).padStart(2, '0')}`;
    const logs = sessionsByDate[iso] || [];
    const isSel = ui.calSelectedDate === iso;
    const isToday = iso === today;

    let pills = '';
    if (logs.length > 0) {
      const first = logs[0];
      const c = getDayColor(first.dayType);
      const shortDay = formatShortDayLabel(first.dayType);
      pills += `<span class="cal-pill" style="background:${c}28;color:${c};">${escapeHtml(shortDay)}</span>`;
      const allTags = logs.flatMap((l) => l.cycleTags || []);
      if (allTags.length > 0) {
        pills += `<span class="cal-pill cal-pill-cycle">${escapeHtml(allTags[0].code)}</span>`;
      } else if (logs.length > 1) {
        pills += `<span class="cal-pill" style="background:#282832;color:#C4C4D0;">+${logs.length - 1}</span>`;
      }
    }

    cellsHtml += `
      <div class="cal-cell ${logs.length ? 'has-log' : ''} ${isSel ? 'selected' : ''} ${isToday ? 'today' : ''}" data-date="${iso}">
        <span class="cal-day-num tabular">${d}</span>
        ${pills}
      </div>
    `;
  }

  const selLogs = sessionsByDate[ui.calSelectedDate] || [];
  let detailHtml = '';
  if (selLogs.length === 0) {
    detailHtml = `
      <div class="card" style="text-align:center;">
        <div style="font-weight:700;margin-bottom:8px;">${ui.calSelectedDate}</div>
        <button class="btn btn-primary btn-sm" id="btnBackdateLog">${ICONS.plus(14)} 補登</button>
      </div>
    `;
  } else {
    detailHtml =
      selLogs
        .map((s) => {
          const setsCount = s.exercises.reduce((a, e) => a + e.sets.length, 0);
          return `
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <strong style="font-size:16px;">${escapeHtml(s.dayType)}</strong>
                <span class="badge badge-main">W${s.week}</span>
                ${(s.cycleTags || []).map((t) => `<span class="badge badge-cycle">${escapeHtml(t.code)}</span>`).join('')}
              </div>
              <span class="tabular" style="font-size:12px;color:var(--text-dim);">${setsCount}組</span>
            </div>
            ${
              s.startedAt || s.durationSec
                ? `<div class="cal-duration-row tabular">
                     ${ICONS.clock(12)}
                     <span>${s.startedAt ? `${formatClockHM(s.startedAt)}${s.endedAt ? ` – ${formatClockHM(s.endedAt)}` : ''}` : '訓練時長'}${s.durationSec ? ` · ${formatDurationZh(s.durationSec)}` : ''}</span>
                   </div>`
                : ''
            }
            ${s.exercises
              .map(
                (ex) => `
                <div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid rgba(255,255,255,0.05);font-size:13px;">
                  <span style="font-weight:600;white-space:nowrap;">${escapeHtml(ex.name)}</span>
                  <span class="tabular" style="color:var(--text-dim);text-align:right;">
                    ${ex.sets.map((st) => (ex.isBodyweight && !st.weight ? `${st.reps}下` : `${st.weight}×${st.reps}`)).join(' · ')}
                  </span>
                </div>`
              )
              .join('')}
            ${
              s.note && s.note.trim()
                ? `<div class="cal-note-box"><strong>備註：</strong>${escapeHtml(s.note)}</div>`
                : ''
            }
            <div style="display:flex;gap:6px;margin-top:10px;">
              <button class="btn btn-sm btn-primary" data-cal-edit="${s.id}">${ICONS.edit(13)} 編輯</button>
              ${state.settings.readOnlyMode ? '' : `<button class="btn btn-sm btn-secondary" data-cal-sync="${s.id}">${ICONS.cloud(13)} 同步</button>`}
              <button class="btn btn-sm btn-danger" data-cal-del="${s.id}">${ICONS.trash(13)} 刪除</button>
            </div>
          </div>
        `;
        })
        .join('') +
      `<button class="btn btn-secondary btn-sm btn-block" id="btnBackdateLog">${ICONS.plus(14)} 同日加練</button>`;
  }

  return `
    <div class="stats-strip tabular">
      <div class="stat-box">
        <div class="stat-num">${monthSessions.length}</div>
        <div class="stat-label">本月場次</div>
      </div>
      <div class="stat-box">
        <div class="stat-num accent">${weekSets}</div>
        <div class="stat-label">${weekNum ? `W${weekNum} 週組數` : '當週組數'}</div>
      </div>
      <div class="stat-box">
        <div class="stat-num">${maxWeek ? `W${maxWeek}` : '—'}</div>
        <div class="stat-label">最新週次</div>
      </div>
    </div>

    <div class="cal-split-layout">
      <div class="card card-compact">
        <div class="cal-header">
          <button class="icon-btn" id="btnPrevMonth" aria-label="上個月">${ICONS.chevronLeft(18)}</button>
          <div class="cal-month-title tabular">${year} 年 ${month + 1} 月</div>
          <button class="icon-btn" id="btnNextMonth" aria-label="下個月">${ICONS.chevronRight(18)}</button>
        </div>
        <div class="cal-weekdays">
          <span>日</span><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span>
        </div>
        <div class="cal-grid">${cellsHtml}</div>
      </div>

      <div>${detailHtml}</div>
    </div>
  `;
}

function bindMonthCalendarEvents() {
  document.getElementById('btnPrevMonth').addEventListener('click', () => {
    if (ui.calMonth === 0) {
      ui.calMonth = 11;
      ui.calYear -= 1;
    } else ui.calMonth -= 1;
    renderAll();
  });
  document.getElementById('btnNextMonth').addEventListener('click', () => {
    if (ui.calMonth === 11) {
      ui.calMonth = 0;
      ui.calYear += 1;
    } else ui.calMonth += 1;
    renderAll();
  });

  mainView.querySelectorAll('.cal-cell[data-date]').forEach((cell) => {
    cell.addEventListener('click', () => {
      ui.calSelectedDate = cell.dataset.date;
      renderMain();
    });
  });

  const backdateBtn = document.getElementById('btnBackdateLog');
  if (backdateBtn) {
    backdateBtn.addEventListener('click', () => {
      state.activeDraft = createDraftForDay(
        state.activeDraft.dayType || state.templates[0].id,
        ui.calSelectedDate,
        state.settings.currentWeek
      );
      saveState();
      ui.activeTab = 'train';
      renderAll();
    });
  }

  mainView.querySelectorAll('[data-cal-edit]').forEach((b) => {
    b.addEventListener('click', () => {
      const s = state.sessions.find((x) => x.id === b.dataset.calEdit);
      if (!s) return;
      state.activeDraft = {
        editingSessionId: s.id,
        date: s.date,
        week: s.week,
        dayType: s.dayType,
        cycleSelection: s.cycleSelection || {
          bpPhase: 'none',
          bpStageId: 'BP1',
          sqPhase: 'none',
          sqStageId: 'SQ1',
        },
        note: s.note || '',
        startedAt: s.startedAt || null,
        endedAt: s.endedAt || null,
        durationSec: Number(s.durationSec) || 0,
        exercises: clone(s.exercises),
      };
      saveState();
      ui.activeTab = 'train';
      renderAll();
    });
  });

  mainView.querySelectorAll('[data-cal-sync]').forEach((b) => {
    b.addEventListener('click', () => {
      const s = state.sessions.find((x) => x.id === b.dataset.calSync);
      if (s) handleSyncFitMonthFlow(s.date.slice(0, 7));
    });
  });

  mainView.querySelectorAll('[data-cal-del]').forEach((b) => {
    b.addEventListener('click', () => {
      const s = state.sessions.find((x) => x.id === b.dataset.calDel);
      if (!s) return;
      openConfirmSheet('刪除訓練紀錄', `確定刪除 ${s.date} ${s.dayType}？`, '確定刪除', () => {
        state.sessions = state.sessions.filter((x) => x.id !== s.id);
        saveState();
        renderMain();
        showToast('已刪除');
      });
    });
  });
}

function buildYearCalendarHtml(sessionsByDate) {
  const year = ui.calYear;
  const yearSessions = state.sessions
    .filter((s) => s.date.startsWith(`${year}-`))
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  let monthsHtml = '';
  for (let m = 0; m < 12; m++) {
    const prefix = `${year}-${String(m + 1).padStart(2, '0')}`;
    const daysInMonth = new Date(year, m + 1, 0).getDate();
    let count = 0;
    let dots = '';
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${prefix}-${String(d).padStart(2, '0')}`;
      const logs = sessionsByDate[iso] || [];
      if (logs.length > 0) {
        count += logs.length;
        const c = getDayColor(logs[0].dayType);
        dots += `<span class="mini-dot" style="background:${c};"></span>`;
      } else {
        dots += `<span class="mini-dot"></span>`;
      }
    }
    monthsHtml += `
      <div class="year-month-card ${m === ui.calMonth ? 'active' : ''}" data-jump-month="${m}">
        <div class="year-month-head">
          <span>${m + 1}月</span>
          <span class="year-month-count tabular">${count}</span>
        </div>
        <div class="mini-dots-grid">${dots}</div>
      </div>
    `;
  }

  const timelineHtml = yearSessions.slice(0, 14).map((s) => {
    const tags = (s.cycleTags || [])
      .map((t) => `<span class="badge badge-cycle">${escapeHtml(t.code)}</span>`)
      .join(' ');
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid rgba(255,255,255,0.05);font-size:13px;">
        <div>
          <span class="tabular" style="color:var(--text-dim);margin-right:6px;">${s.date.slice(5)}</span>
          <strong>${escapeHtml(s.dayType)}</strong>
          <span class="badge badge-main" style="margin-left:4px;">W${s.week}</span>
        </div>
        <div>${tags || `<span class="tabular" style="font-size:12px;color:var(--text-muted);">${s.exercises.reduce((a, e) => a + e.sets.length, 0)}組</span>`}</div>
      </div>
    `;
  }).join('');

  return `
    <div class="card card-compact">
      <div class="cal-header" style="margin-bottom:0;">
        <button class="icon-btn" id="btnPrevYear" aria-label="上一年">${ICONS.chevronLeft(18)}</button>
        <div class="cal-month-title tabular">${year} 年 · ${yearSessions.length} 場</div>
        <button class="icon-btn" id="btnNextYear" aria-label="下一年">${ICONS.chevronRight(18)}</button>
      </div>
    </div>
    <div class="year-grid">${monthsHtml}</div>
    <div class="card">
      ${timelineHtml || '<div style="color:var(--text-dim);font-size:13px;">無紀錄</div>'}
    </div>
  `;
}

function bindYearCalendarEvents() {
  document.getElementById('btnPrevYear').addEventListener('click', () => {
    ui.calYear -= 1;
    renderMain();
  });
  document.getElementById('btnNextYear').addEventListener('click', () => {
    ui.calYear += 1;
    renderMain();
  });
  mainView.querySelectorAll('[data-jump-month]').forEach((card) => {
    card.addEventListener('click', () => {
      ui.calMonth = Number(card.dataset.jumpMonth);
      ui.calMode = 'month';
      renderMain();
    });
  });
}

// ==================== TAB 3: PLAN EDITOR VIEW (100% Decoupled!) ====================
function renderPlanView() {
  let html = `
    <div class="segmented">
      <button class="seg-btn ${ui.planSubTab === 'templates' ? 'active' : ''}" data-plan-sub="templates">預設菜單</button>
      <button class="seg-btn ${ui.planSubTab === 'rules' ? 'active' : ''}" data-plan-sub="rules">動態規則</button>
    </div>
  `;

  if (ui.planSubTab === 'templates') {
    html += buildTemplateEditorHtml();
  } else {
    html += buildPenggeRulesEditorHtml();
  }

  mainView.innerHTML = html;

  mainView.querySelectorAll('[data-plan-sub]').forEach((b) => {
    b.addEventListener('click', () => {
      ui.planSubTab = b.dataset.planSub;
      renderMain();
    });
  });

  if (ui.planSubTab === 'templates') bindTemplateEditorEvents();
  else bindPenggeRulesEvents();
}

function buildTemplateEditorHtml() {
  if (!state.templates.find((t) => t.id === ui.planSelectedDayId)) {
    ui.planSelectedDayId = state.templates[0]?.id;
  }
  const tpl = state.templates.find((t) => t.id === ui.planSelectedDayId) || state.templates[0];
  const activePlanPack = getActivePlanPack();
  const byId = getExercisesById();

  const simSel = {
    bpPhase: ui.planSimBpPhase,
    bpStageId: ui.planSimBpStage,
    sqPhase: ui.planSimSqPhase,
    sqStageId: ui.planSimSqStage,
  };
  const simBuilt = tpl
    ? buildWorkoutFromTemplate(tpl, byId, state.penggeRules, simSel, getPlanWeightsByExId())
    : [];
  const simSets = simBuilt.reduce((a, x) => a + x.sets.length, 0);
  const baseSets = (tpl?.items || []).reduce((a, x) => a + (Number(x.sets) || 0), 0);

  const itemsHtml =
    tpl && tpl.items.length > 0
      ? tpl.items
          .map((item, idx) => {
            const lib =
              byId[item.exerciseId] ||
              (item.name
                ? {
                    name: item.name,
                    category: item.category || 'aux',
                    isBodyweight: Boolean(item.isBodyweight),
                    defaultRestSec: item.restSec || 120,
                  }
                : null);
            if (!lib) return '';
            const cat = CATEGORY_META[lib.category] || CATEGORY_META.aux;
            const weightLabel = lib.isBodyweight
              ? '徒手'
              : Number(item.workingWeight) > 0
                ? `${formatKg(item.workingWeight)}kg`
                : '未設重量';
            return `
        <div class="plan-item-card" data-drag-idx="${idx}">
          <span class="drag-handle" title="拖動排序">${ICONS.grip(15)}</span>
          <div class="plan-item-main">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span class="badge badge-${lib.category}">${cat.short}</span>
              <strong>${escapeHtml(lib.name)}</strong>
            </div>
            <div class="plan-item-meta tabular">
              <span style="color:${!lib.isBodyweight && !(Number(item.workingWeight) > 0) ? 'var(--amber)' : 'inherit'};">${weightLabel}</span>
              <span>·</span>
              <span>${item.sets}×${item.reps}</span>
              <span>·</span>
              <span>休 ${formatShortMS(item.restSec || lib.defaultRestSec)}</span>
            </div>
          </div>
          <div style="display:flex;gap:4px;">
            <button class="mini-icon-btn" data-tpl-edit="${idx}" title="編輯" aria-label="編輯">${ICONS.edit(14)}</button>
            <button class="mini-icon-btn" data-tpl-del="${idx}" title="移除" aria-label="移除">${ICONS.close(14)}</button>
          </div>
        </div>
      `;
          })
          .join('')
      : `<div class="card" style="text-align:center;color:var(--text-dim);font-size:13px;">此訓練日尚未加入動作</div>`;

  return `
    <div class="pack-bar">
      <div class="pack-bar-info">
        <div class="pack-bar-title-row">
          <span class="badge badge-main">課表方案</span>
          <span class="pack-bar-name">${escapeHtml(activePlanPack?.name || '課表')}</span>
        </div>
        <div class="pack-bar-meta tabular">${state.templates.length} 個訓練日 · 共 ${state.planPacks.length} 套方案</div>
      </div>
      <div style="display:flex;gap:6px;flex-shrink:0;">
        <button class="btn btn-sm btn-secondary" id="btnSyncPlanConfig" title="同步動作庫與課表">${ICONS.cloud(14)}</button>
        <button class="btn btn-sm btn-secondary" id="btnManagePlanPacks">切換 / 管理</button>
      </div>
    </div>

    <div class="card card-compact">
      <div class="day-pill-row" style="margin-bottom:10px;">
        ${state.templates
          .map(
            (t) =>
              `<button class="day-pill ${tpl.id === t.id ? 'active' : ''}" data-sel-tpl="${escapeHtml(t.id)}">${escapeHtml(t.name)}</button>`
          )
          .join('')}
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px;color:var(--text-dim);gap:6px;">
        <span class="tabular">預設 <strong style="color:var(--text);">${baseSets}</strong> 組</span>
        <div style="display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end;">
          <button class="btn btn-sm btn-secondary" id="btnAddNewTpl">${ICONS.plus(13)} 新增</button>
          <button class="btn btn-sm btn-secondary" id="btnRenameTpl">${ICONS.edit(13)} 改名</button>
          <button class="btn btn-sm btn-danger" id="btnDeleteTpl" ${state.templates.length <= 1 ? 'disabled' : ''}>${ICONS.trash(13)} 刪除</button>
        </div>
      </div>
    </div>

    <div class="card card-compact cycle-card">
      <div class="field-row" style="margin-bottom:0;">
        <select id="simBpSelect">
          <option value="none:">BP 預覽：無</option>
          ${state.penggeRules.BP.volume.map((r) => `<option value="volume:${r.id}" ${ui.planSimBpPhase === 'volume' && ui.planSimBpStage === r.id ? 'selected' : ''}>${r.code} · ${r.mainSets}×${r.mainReps}</option>`).join('')}
          ${state.penggeRules.BP.peaking.map((r) => `<option value="peaking:${r.id}" ${ui.planSimBpPhase === 'peaking' && ui.planSimBpStage === r.id ? 'selected' : ''}>${r.code}</option>`).join('')}
        </select>
        <select id="simSqSelect">
          <option value="none:">SQ 預覽：無</option>
          ${state.penggeRules.SQ.volume.map((r) => `<option value="volume:${r.id}" ${ui.planSimSqPhase === 'volume' && ui.planSimSqStage === r.id ? 'selected' : ''}>${r.code} · ${r.mainSets}×${r.mainReps}</option>`).join('')}
          ${state.penggeRules.SQ.peaking.map((r) => `<option value="peaking:${r.id}" ${ui.planSimSqPhase === 'peaking' && ui.planSimSqStage === r.id ? 'selected' : ''}>${r.code}</option>`).join('')}
        </select>
      </div>
      ${
        ui.planSimBpPhase !== 'none' || ui.planSimSqPhase !== 'none'
          ? `<div class="cycle-tip tabular" style="margin-top:8px;">
              共 ${simSets} 組 · ${simBuilt.map((x) => `${x.name} ${x.sets.length}×${x.targetReps}`).join(' · ')}
            </div>`
          : ''
      }
    </div>

    <div id="planItemsList">${itemsHtml}</div>

    <div style="display:flex;gap:8px;margin-top:6px;">
      <button class="btn btn-primary" style="flex:1;" id="btnAddTplItem">${ICONS.plus(15)} 新增動作</button>
      <button class="btn btn-secondary" id="btnApplyTplToTrain">載入訓練</button>
    </div>
  `;
}

function buildPlanPackTemplatesFromPreset(preset) {
  if (preset === 'clone_current') return clone(state.templates);
  if (preset === 'clone_default') return clone(INITIAL_TEMPLATES);
  if (preset === 'ppl') {
    return [
      { id: 'PUSH', name: 'PUSH', color: DAY_COLOR_PALETTE[0], items: [] },
      { id: 'PULL', name: 'PULL', color: DAY_COLOR_PALETTE[1], items: [] },
      { id: 'LEGS', name: 'LEGS', color: DAY_COLOR_PALETTE[3], items: [] },
    ];
  }
  if (preset === 'ul') {
    return [
      { id: 'UPPER A', name: 'UPPER A', color: DAY_COLOR_PALETTE[0], items: [] },
      { id: 'LOWER A', name: 'LOWER A', color: DAY_COLOR_PALETTE[1], items: [] },
      { id: 'UPPER B', name: 'UPPER B', color: DAY_COLOR_PALETTE[2], items: [] },
      { id: 'LOWER B', name: 'LOWER B', color: DAY_COLOR_PALETTE[3], items: [] },
    ];
  }
  return [{ id: 'Day 1', name: 'Day 1', color: DAY_COLOR_PALETTE[0], items: [] }];
}

function applyPlanPack(packId) {
  const target = state.planPacks.find((p) => p.id === packId);
  if (!target) return;
  state.activePlanPackId = target.id;
  syncActivePackPointers();
  ui.planSelectedDayId = state.templates[0]?.id || 'Day 1';

  // If current draft is untouched (no completed sets & not editing history), sync it to new pack's Day 1
  const draft = state.activeDraft;
  const hasDoneSet = (draft?.exercises || []).some((ex) => (ex.sets || []).some((s) => s.done));
  if (!draft?.editingSessionId && !hasDoneSet) {
    state.activeDraft = createDraftForDay(
      state.templates[0]?.id || 'Day 1',
      draft?.date || todayISO(),
      draft?.week || state.settings.currentWeek
    );
  }
  saveState();
  renderAll();
  showToast(`已套用課表方案「${target.name}」`);
}

function openRenamePackSheet(title, currentName, onSave, onCancel) {
  openSheet(
    title,
    `
      <div class="field-group">
        <label class="field-label">方案名稱</label>
        <input type="text" id="renamePackInput" value="${escapeHtml(currentName)}" />
      </div>
      <div style="display:flex;gap:8px;margin-top:10px;">
        <button class="btn btn-secondary" style="flex:1;" id="btnCancelRenamePack">取消</button>
        <button class="btn btn-primary" style="flex:1;" id="btnSaveRenamePack">儲存名稱</button>
      </div>
    `,
    (body) => {
      body.querySelector('#btnCancelRenamePack').addEventListener('click', () => {
        if (onCancel) onCancel();
        else closeSheet();
      });
      body.querySelector('#btnSaveRenamePack').addEventListener('click', () => {
        const nextName = body.querySelector('#renamePackInput').value.trim();
        if (!nextName) {
          showToast('請輸入方案名稱');
          return;
        }
        onSave(nextName);
      });
    }
  );
}

function openPlanPacksSheet() {
  function renderBody(body) {
    body.innerHTML = `
      <div style="font-size:12px;color:var(--text-dim);margin-bottom:10px;">
        課表方案與動作庫完全獨立，切換時不會更動你的動作庫。
      </div>
      <div>
        ${state.planPacks
          .map((p) => {
            const isActive = p.id === state.activePlanPackId;
            const dayPreview = (p.templates || []).map((t) => t.name).join(' · ') || '空方案';
            return `
              <div class="pack-row ${isActive ? 'active' : ''}">
                <div class="pack-row-main">
                  <div class="pack-row-title">
                    <span>${escapeHtml(p.name)}</span>
                    ${isActive ? `<span class="badge badge-main">使用中</span>` : ''}
                  </div>
                  <div class="pack-row-meta tabular">${(p.templates || []).length} 個訓練日 · ${escapeHtml(dayPreview)}</div>
                </div>
                <div class="pack-row-actions">
                  ${
                    isActive
                      ? ''
                      : `<button class="btn btn-sm btn-primary" data-pp-apply="${p.id}">套用</button>`
                  }
                  <button class="mini-icon-btn" data-pp-dup="${p.id}" title="複製" aria-label="複製">${ICONS.copy(14)}</button>
                  <button class="mini-icon-btn" data-pp-rename="${p.id}" title="改名" aria-label="改名">${ICONS.edit(14)}</button>
                  <button class="mini-icon-btn" data-pp-del="${p.id}" title="刪除" aria-label="刪除" ${state.planPacks.length <= 1 ? 'disabled style="opacity:0.35;"' : ''}>${ICONS.trash(14)}</button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>

      <div class="pack-create-card">
        <div style="font-weight:700;font-size:13.5px;margin-bottom:8px;">新增課表方案</div>
        <div class="field-group">
          <label class="field-label">名稱</label>
          <input type="text" id="newPlanPackName" placeholder="例：推拉腿 PPL / 上下肢 UL" />
        </div>
        <div class="field-group">
          <label class="field-label">起始範本</label>
          <select id="newPlanPackPreset">
            <option value="blank">空白開始（Day 1）</option>
            <option value="clone_current">複製目前課表</option>
            <option value="ppl">推拉腿範本（PUSH / PULL / LEGS）</option>
            <option value="ul">上下肢範本（UPPER A/B / LOWER A/B）</option>
            <option value="clone_default">複製預設課表（推拉二分）</option>
          </select>
        </div>
        <button class="btn btn-primary btn-block" id="btnCreatePlanPack">${ICONS.plus(14)} 建立並套用</button>
      </div>
    `;

    body.querySelectorAll('[data-pp-apply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyPlanPack(btn.dataset.ppApply);
        closeSheet();
      });
    });

    body.querySelectorAll('[data-pp-dup]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const src = state.planPacks.find((p) => p.id === btn.dataset.ppDup);
        if (!src) return;
        const copy = {
          id: `plan_${Date.now()}`,
          name: `${src.name} (複製)`,
          isDefault: false,
          templates: clone(src.templates),
        };
        state.planPacks.push(copy);
        saveState();
        renderBody(body);
        renderMain();
        showToast(`已複製「${copy.name}」`);
      });
    });

    body.querySelectorAll('[data-pp-rename]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const src = state.planPacks.find((p) => p.id === btn.dataset.ppRename);
        if (!src) return;
        openRenamePackSheet(
          '重新命名課表方案',
          src.name,
          (nextName) => {
            src.name = nextName;
            saveState();
            renderMain();
            openPlanPacksSheet();
            showToast('已更新方案名稱');
          },
          () => openPlanPacksSheet()
        );
      });
    });

    body.querySelectorAll('[data-pp-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.planPacks.length <= 1) {
          showToast('至少需保留一套課表方案');
          return;
        }
        const src = state.planPacks.find((p) => p.id === btn.dataset.ppDel);
        if (!src) return;
        openConfirmSheet(
          '刪除課表方案',
          `確定刪除課表方案「${src.name}」？此操作無法復原。`,
          '確定刪除',
          () => {
            state.planPacks = state.planPacks.filter((p) => p.id !== src.id);
            if (state.activePlanPackId === src.id) {
              state.activePlanPackId = state.planPacks[0].id;
              syncActivePackPointers();
              ui.planSelectedDayId = state.templates[0]?.id || 'Day 1';
            }
            saveState();
            renderAll();
            showToast(`已刪除「${src.name}」`);
          }
        );
      });
    });

    body.querySelector('#btnCreatePlanPack').addEventListener('click', () => {
      const name = body.querySelector('#newPlanPackName').value.trim();
      if (!name) {
        showToast('請輸入課表方案名稱');
        return;
      }
      const preset = body.querySelector('#newPlanPackPreset').value;
      const newPack = {
        id: `plan_${Date.now()}`,
        name,
        isDefault: false,
        templates: buildPlanPackTemplatesFromPreset(preset),
      };
      backfillTemplateSnapshots([newPack], state.libraryPacks);
      state.planPacks.push(newPack);
      applyPlanPack(newPack.id);
      closeSheet();
    });
  }

  openSheet('課表方案管理', '', renderBody);
}

function bindTemplateEditorEvents() {
  const tpl = state.templates.find((t) => t.id === ui.planSelectedDayId) || state.templates[0];

  document.getElementById('btnManagePlanPacks').addEventListener('click', () => {
    openPlanPacksSheet();
  });
  document.getElementById('btnSyncPlanConfig')?.addEventListener('click', () => {
    openConfigSyncSheet();
  });

  const listEl = document.getElementById('planItemsList');
  attachDragReorder(listEl, {
    itemSelector: '.plan-item-card[data-drag-idx]',
    onReorder(fromIdx, toIdx) {
      if (reorderArray(tpl.items, fromIdx, toIdx)) {
        saveState();
        renderMain();
      }
    },
  });

  mainView.querySelectorAll('[data-sel-tpl]').forEach((b) => {
    b.addEventListener('click', () => {
      ui.planSelectedDayId = b.dataset.selTpl;
      renderMain();
    });
  });

  document.getElementById('simBpSelect').addEventListener('change', (e) => {
    const [phase, stage] = e.target.value.split(':');
    ui.planSimBpPhase = phase;
    ui.planSimBpStage = stage || 'BP1';
    renderMain();
  });
  document.getElementById('simSqSelect').addEventListener('change', (e) => {
    const [phase, stage] = e.target.value.split(':');
    ui.planSimSqPhase = phase;
    ui.planSimSqStage = stage || 'SQ1';
    renderMain();
  });

  mainView.querySelectorAll('[data-tpl-del]').forEach((b) => {
    b.addEventListener('click', () => {
      tpl.items.splice(Number(b.dataset.tplDel), 1);
      saveState();
      renderMain();
    });
  });

  function openPlanItemEditorSheet({ title, isBodyweight, initial, confirmLabel = '儲存', showSyncToggle = false, onSave }) {
    const initW = Number(initial.workingWeight) || 0;
    const initSets = Math.max(1, Number(initial.sets) || 3);
    const initReps = Math.max(1, Number(initial.reps) || 8);
    const initRest = Math.max(15, Number(initial.restSec) || 120);

    openSheet(
      title || '編輯動作',
      `
        ${
          isBodyweight
            ? `<div style="font-size:12.5px;color:var(--text-dim);margin-bottom:10px;">徒手動作（不需設定重量）</div>`
            : `<div class="field-group">
                <label class="field-label">訓練重量 (kg)</label>
                <input type="number" id="tplItemWeight" step="0.5" min="0" placeholder="請輸入重量" value="${initW > 0 ? initW : ''}" />
              </div>`
        }
        <div class="field-row">
          <div>
            <label class="field-label">組數</label>
            <input type="number" id="tplItemSets" min="1" max="15" value="${initSets}" />
          </div>
          <div>
            <label class="field-label">次數</label>
            <input type="number" id="tplItemReps" min="1" max="30" value="${initReps}" />
          </div>
        </div>
        <div class="field-group">
          <label class="field-label">組休（秒）</label>
          <input type="number" id="tplItemRest" min="15" max="600" step="15" value="${initRest}" />
        </div>
        ${
          showSyncToggle
            ? `<label class="switch-row" style="cursor:pointer;border-bottom:none;padding:2px 0 10px;">
                 <span>同步重量與組次至動作庫與課表內同動作</span>
                 <input type="checkbox" id="tplItemSyncAll" style="width:18px;height:18px;" />
               </label>`
            : ''
        }
        ${isBodyweight ? '' : `<div id="tplItemWarmupPreview" style="margin-bottom:10px;"></div>`}
        <button class="btn btn-primary btn-block" id="btnSaveTplItem">${escapeHtml(confirmLabel)}</button>
      `,
      (body) => {
        const wInput = body.querySelector('#tplItemWeight');
        const sInput = body.querySelector('#tplItemSets');
        const rInput = body.querySelector('#tplItemReps');
        const restInput = body.querySelector('#tplItemRest');
        const previewEl = body.querySelector('#tplItemWarmupPreview');

        function renderPreview() {
          if (!previewEl || !wInput) return;
          const w = Number(wInput.value) || 0;
          const sets = Math.max(1, Number(sInput.value) || 3);
          const reps = Math.max(1, Number(rInput.value) || 8);
          if (w <= 0) {
            previewEl.innerHTML = '';
            return;
          }
          const metrics = calculateMetrics(w, sets, reps, state.settings.plateStep);
          if (!metrics.e1rm) {
            previewEl.innerHTML = '';
            return;
          }
          previewEl.innerHTML = `
            <div class="lib-metrics-bar tabular" style="margin-top:0;">
              <div class="lib-metric">
                <div class="lib-metric-k">單組 %</div>
                <div class="lib-metric-v">${formatPct(metrics.singlePct)}</div>
              </div>
              <div class="lib-metric">
                <div class="lib-metric-k">多組 %</div>
                <div class="lib-metric-v" style="color:var(--cyan);">${formatPct(metrics.multiPct)}</div>
              </div>
              <div class="lib-metric">
                <div class="lib-metric-k">預估 1RM</div>
                <div class="lib-metric-v" style="color:var(--accent);">${formatKg(metrics.e1rm)}</div>
              </div>
            </div>
          `;
        }

        if (wInput) {
          renderPreview();
          wInput.addEventListener('input', renderPreview);
          sInput.addEventListener('input', renderPreview);
          rInput.addEventListener('input', renderPreview);
          if (!initW) {
            setTimeout(() => wInput.focus(), 80);
          }
        }

        body.querySelector('#btnSaveTplItem').addEventListener('click', () => {
          onSave({
            workingWeight: isBodyweight ? 0 : Math.max(0, Number(wInput?.value) || 0),
            sets: Math.max(1, Number(sInput.value) || 3),
            reps: Math.max(1, Number(rInput.value) || 8),
            restSec: Math.max(15, Number(restInput.value) || 120),
            syncAll: Boolean(body.querySelector('#tplItemSyncAll')?.checked),
          });
        });
      }
    );
  }

  mainView.querySelectorAll('[data-tpl-edit]').forEach((b) => {
    b.addEventListener('click', () => {
      const idx = Number(b.dataset.tplEdit);
      const item = tpl.items[idx];
      const libEx = state.exercises.find((x) => x.id === item.exerciseId);
      const lib = libEx || getExercisesById()[item.exerciseId] || item;
      openPlanItemEditorSheet({
        title: lib?.name || '編輯',
        isBodyweight: Boolean(lib?.isBodyweight),
        showSyncToggle: Boolean(libEx),
        initial: {
          workingWeight: item.workingWeight || 0,
          sets: item.sets,
          reps: item.reps,
          restSec: item.restSec || lib?.defaultRestSec || 120,
        },
        confirmLabel: '儲存',
        onSave(vals) {
          item.workingWeight = vals.workingWeight;
          item.sets = vals.sets;
          item.reps = vals.reps;
          item.restSec = vals.restSec;
          let syncMsg = '';
          if (vals.syncAll && libEx) {
            libEx.workingWeight = libEx.isBodyweight ? 0 : vals.workingWeight;
            libEx.defaultSets = vals.sets;
            libEx.defaultReps = vals.reps;
            libEx.defaultRestSec = vals.restSec;
            const res = syncExerciseDefaultsToCurrentPlan(libEx);
            syncMsg = `已同步至動作庫與課表 ${res.count} 處`;
          } else {
            saveState();
          }
          closeSheet();
          renderMain();
          if (syncMsg) showToast(syncMsg);
        },
      });
    });
  });

  document.getElementById('btnAddTplItem').addEventListener('click', () => {
    openCategoryExercisePicker((libEx) => {
      openPlanItemEditorSheet({
        title: libEx.name,
        isBodyweight: Boolean(libEx.isBodyweight),
        initial: {
          workingWeight: libEx.isBodyweight ? 0 : Number(libEx.workingWeight) || 0,
          sets: libEx.defaultSets || 3,
          reps: libEx.defaultReps || 8,
          restSec: libEx.defaultRestSec || 120,
        },
        confirmLabel: '加入課表',
        onSave(vals) {
          tpl.items.push({
            exerciseId: libEx.id,
            name: libEx.name,
            category: libEx.category,
            muscle: libEx.muscle || '',
            isBodyweight: Boolean(libEx.isBodyweight),
            workingWeight: vals.workingWeight,
            sets: vals.sets,
            reps: vals.reps,
            restSec: vals.restSec,
          });
          saveState();
          closeSheet();
          renderMain();
          showToast(`已加入 ${libEx.name}`);
        },
      });
    });
  });

  document.getElementById('btnApplyTplToTrain').addEventListener('click', () => {
    state.activeDraft = createDraftForDay(
      tpl.id,
      state.activeDraft.date,
      state.activeDraft.week,
      {
        bpPhase: ui.planSimBpPhase,
        bpStageId: ui.planSimBpStage,
        sqPhase: ui.planSimSqPhase,
        sqStageId: ui.planSimSqStage,
      }
    );
    ui.expandedWorkoutIds.clear();
    saveState();
    ui.activeTab = 'train';
    renderAll();
  });

  document.getElementById('btnAddNewTpl').addEventListener('click', () => {
    openSheet(
      '新增訓練日',
      `
        <div class="field-group">
          <label class="field-label">名稱</label>
          <input type="text" id="newTplName" placeholder="例：UPPER / LEGS" />
        </div>
        <button class="btn btn-primary btn-block" id="btnCreateTplConfirm">建立</button>
      `,
      (body) => {
        body.querySelector('#btnCreateTplConfirm').addEventListener('click', () => {
          const name = body.querySelector('#newTplName').value.trim();
          if (!name) return;
          if (state.templates.some((t) => t.id === name)) {
            showToast('已有相同名稱');
            return;
          }
          const color = DAY_COLOR_PALETTE[state.templates.length % DAY_COLOR_PALETTE.length];
          state.templates.push({ id: name, name, color, items: [] });
          ui.planSelectedDayId = name;
          saveState();
          closeSheet();
          renderMain();
          showToast(`已建立 ${name}`);
        });
      }
    );
  });

  document.getElementById('btnRenameTpl').addEventListener('click', () => {
    openSheet(
      '重新命名訓練日',
      `
        <div class="field-group">
          <label class="field-label">名稱</label>
          <input type="text" id="renameTplInput" value="${escapeHtml(tpl.name)}" />
        </div>
        <button class="btn btn-primary btn-block" id="btnRenameTplConfirm">儲存</button>
      `,
      (body) => {
        body.querySelector('#btnRenameTplConfirm').addEventListener('click', () => {
          const nextName = body.querySelector('#renameTplInput').value.trim();
          if (!nextName) return;
          if (nextName !== tpl.id && state.templates.some((t) => t.id === nextName)) {
            showToast('已有相同名稱');
            return;
          }
          const oldId = tpl.id;
          tpl.id = nextName;
          tpl.name = nextName;
          ui.planSelectedDayId = nextName;
          if (state.activeDraft?.dayType === oldId) {
            state.activeDraft.dayType = nextName;
          }
          saveState();
          closeSheet();
          renderMain();
          showToast(`已改名為 ${nextName}`);
        });
      }
    );
  });

  document.getElementById('btnDeleteTpl').addEventListener('click', () => {
    if (state.templates.length <= 1) {
      showToast('至少需保留一個訓練日');
      return;
    }
    openConfirmSheet(
      '刪除訓練日',
      `確定要刪除「${tpl.name}」嗎？此操作無法復原。`,
      '確定刪除',
      () => {
        state.templates = state.templates.filter((t) => t.id !== tpl.id);
        ui.planSelectedDayId = state.templates[0].id;
        if (state.activeDraft.dayType === tpl.id) {
          state.activeDraft = createDraftForDay(
            state.templates[0].id,
            state.activeDraft.date,
            state.activeDraft.week
          );
        }
        saveState();
        renderMain();
        showToast(`已刪除 ${tpl.name}`);
      }
    );
  });
}

function renderAuxRowsHtml(auxList, stageIdx, dayKey, byId) {
  if (!auxList || auxList.length === 0) {
    return `<div style="font-size:12px;color:var(--text-muted);margin-bottom:6px;">無輔項</div>`;
  }
  return auxList
    .map((a, aIdx) => {
      const lib = byId[a.exerciseId];
      const name = lib ? lib.name : '選擇動作';
      const catBadge = lib ? `<span class="badge badge-${lib.category}" style="padding:1px 6px;font-size:10px;">${CATEGORY_META[lib.category]?.short || ''}</span>` : '';
      return `
        <div class="rule-aux-row">
          <button class="picker-trigger-btn ${lib ? '' : 'empty'}" data-aux-pick="1" data-sidx="${stageIdx}" data-day="${escapeHtml(dayKey)}" data-aidx="${aIdx}">
            <span style="display:inline-flex;align-items:center;gap:6px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${catBadge}${escapeHtml(name)}</span>
            ${ICONS.chevronRight(14)}
          </button>
          <div class="rule-aux-sets-wrap tabular">
            <input type="number" min="1" max="10" data-aux-sets="1" data-sidx="${stageIdx}" data-day="${escapeHtml(dayKey)}" data-aidx="${aIdx}" value="${a.sets}" />
            <span>組</span>
          </div>
          <button class="mini-icon-btn" data-aux-del="1" data-sidx="${stageIdx}" data-day="${escapeHtml(dayKey)}" data-aidx="${aIdx}" aria-label="移除輔項">${ICONS.close(13)}</button>
        </div>
      `;
    })
    .join('');
}

function buildPenggeRulesEditorHtml() {
  const liftCfg = state.penggeRules[ui.ruleLift];
  const list = liftCfg[ui.rulePhase] || [];
  const byId = getExercisesById();
  const mainEx = byId[liftCfg.mainExerciseId];
  const varEx = byId[liftCfg.variantExerciseId];

  const stagesHtml = list
    .map((r, sIdx) => {
      let auxBodyHtml = '';
      if (r.splitByDay) {
        const dayKeys = Object.keys(r.dayAux || {});
        auxBodyHtml =
          dayKeys
            .map(
              (dk) => `
              <div class="rule-day-block">
                <div class="rule-day-head">
                  <span class="badge badge-main">${escapeHtml(dk)}</span>
                  <div style="display:flex;gap:4px;align-items:center;">
                    <button class="btn btn-sm btn-secondary" style="padding:3px 8px;font-size:11.5px;" data-aux-add="1" data-sidx="${sIdx}" data-day="${escapeHtml(dk)}">${ICONS.plus(12)} 輔項</button>
                    ${dayKeys.length > 1 ? `<button class="mini-icon-btn" style="width:24px;height:24px;" data-day-del="1" data-sidx="${sIdx}" data-day="${escapeHtml(dk)}" aria-label="移除此天">${ICONS.close(12)}</button>` : ''}
                  </div>
                </div>
                ${renderAuxRowsHtml(r.dayAux[dk] || [], sIdx, dk, byId)}
              </div>
            `
            )
            .join('') +
          `<button class="btn btn-sm btn-ghost" style="padding:4px 6px;" data-day-add="1" data-sidx="${sIdx}">${ICONS.plus(12)} 新增訓練日</button>`;
      } else {
        auxBodyHtml = `
          ${renderAuxRowsHtml(r.aux || [], sIdx, '', byId)}
          <button class="btn btn-sm btn-ghost" style="padding:4px 6px;" data-aux-add="1" data-sidx="${sIdx}" data-day="">${ICONS.plus(12)} 新增輔項</button>
        `;
      }

      return `
        <div class="rule-row-card" data-rule-idx="${sIdx}">
          <div class="rule-card-top">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="badge badge-cycle">${escapeHtml(r.code)}</span>
              <div class="rule-main-inline tabular">
                <span>主</span>
                <input type="number" min="1" max="12" data-rfield="mainSets" data-sidx="${sIdx}" value="${r.mainSets}" />
                <span>×</span>
                <input type="number" min="1" max="20" data-rfield="mainReps" data-sidx="${sIdx}" value="${r.mainReps}" />
              </div>
            </div>
            <button class="rule-split-btn ${r.splitByDay ? 'active' : ''}" data-toggle-split="${sIdx}">
              ${r.splitByDay ? '按天分' : '不分天'}
            </button>
          </div>
          <div>${auxBodyHtml}</div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="card card-compact">
      <div class="field-row" style="margin-bottom:0;">
        <select id="ruleLiftSel">
          <option value="BP" ${ui.ruleLift === 'BP' ? 'selected' : ''}>臥推 (BP)</option>
          <option value="SQ" ${ui.ruleLift === 'SQ' ? 'selected' : ''}>深蹲 (SQ)</option>
        </select>
        <select id="rulePhaseSel">
          <option value="volume" ${ui.rulePhase === 'volume' ? 'selected' : ''}>儲備期</option>
          <option value="peaking" ${ui.rulePhase === 'peaking' ? 'selected' : ''}>轉化期</option>
        </select>
      </div>
    </div>

    <div class="card card-compact cycle-card">
      <div class="field-row" style="margin-bottom:0;">
        <div>
          <label class="field-label">對應主項</label>
          <button class="picker-trigger-btn ${mainEx ? '' : 'empty'}" id="btnPickRuleMain">
            <span>${escapeHtml(mainEx ? mainEx.name : '未指定')}</span>
            ${ICONS.chevronRight(14)}
          </button>
        </div>
        <div>
          <label class="field-label">對應變式</label>
          <button class="picker-trigger-btn ${varEx ? '' : 'empty'}" id="btnPickRuleVar">
            <span>${escapeHtml(varEx ? varEx.name : '未指定')}</span>
            ${ICONS.chevronRight(14)}
          </button>
        </div>
      </div>
    </div>

    <div id="rulesListWrap">${stagesHtml}</div>

    <button class="btn btn-secondary btn-sm btn-block" id="btnResetRules">${ICONS.reset(14)} 重置預設</button>
  `;
}

function bindPenggeRulesEvents() {
  const liftCfg = state.penggeRules[ui.ruleLift];
  const stageList = liftCfg[ui.rulePhase];

  document.getElementById('ruleLiftSel').addEventListener('change', (e) => {
    ui.ruleLift = e.target.value;
    renderMain();
  });
  document.getElementById('rulePhaseSel').addEventListener('change', (e) => {
    ui.rulePhase = e.target.value;
    renderMain();
  });

  document.getElementById('btnPickRuleMain').addEventListener('click', () => {
    openCategoryExercisePicker(
      (ex) => {
        liftCfg.mainExerciseId = ex.id;
        saveState();
        closeSheet();
        renderMain();
      },
      'main',
      {
        title: '選擇對應主項',
        allowClear: true,
        onClear: () => {
          liftCfg.mainExerciseId = '';
          saveState();
          renderMain();
        },
      }
    );
  });

  document.getElementById('btnPickRuleVar').addEventListener('click', () => {
    openCategoryExercisePicker(
      (ex) => {
        liftCfg.variantExerciseId = ex.id;
        saveState();
        closeSheet();
        renderMain();
      },
      'variant',
      {
        title: '選擇對應變式',
        allowClear: true,
        onClear: () => {
          liftCfg.variantExerciseId = '';
          saveState();
          renderMain();
        },
      }
    );
  });

  const rulesWrap = document.getElementById('rulesListWrap');

  rulesWrap.addEventListener('change', (e) => {
    const rInp = e.target.closest('input[data-rfield]');
    if (rInp) {
      const sIdx = Number(rInp.dataset.sidx);
      stageList[sIdx][rInp.dataset.rfield] = Math.max(1, Number(rInp.value) || 1);
      saveState();
      return;
    }
    const auxSetInp = e.target.closest('input[data-aux-sets]');
    if (auxSetInp) {
      const sIdx = Number(auxSetInp.dataset.sidx);
      const dayKey = auxSetInp.dataset.day;
      const aIdx = Number(auxSetInp.dataset.aidx);
      const arr = dayKey ? stageList[sIdx].dayAux[dayKey] : stageList[sIdx].aux;
      if (arr && arr[aIdx]) {
        arr[aIdx].sets = Math.max(1, Number(auxSetInp.value) || 1);
        saveState();
      }
    }
  });

  rulesWrap.addEventListener('click', (e) => {
    const splitBtn = e.target.closest('[data-toggle-split]');
    if (splitBtn) {
      const sIdx = Number(splitBtn.dataset.toggleSplit);
      const st = stageList[sIdx];
      st.splitByDay = !st.splitByDay;
      if (st.splitByDay && (!st.dayAux || Object.keys(st.dayAux).length === 0)) {
        const pushDays = state.templates.filter((t) => t.id.includes('PUSH')).map((t) => t.id);
        const seedDays = pushDays.length > 0 ? pushDays : state.templates.slice(0, 2).map((t) => t.id);
        st.dayAux = {};
        seedDays.forEach((d) => {
          st.dayAux[d] = clone(st.aux || []);
        });
      }
      saveState();
      renderMain();
      return;
    }

    const pickBtn = e.target.closest('[data-aux-pick]');
    if (pickBtn) {
      const sIdx = Number(pickBtn.dataset.sidx);
      const dayKey = pickBtn.dataset.day;
      const aIdx = Number(pickBtn.dataset.aidx);
      const arr = dayKey ? stageList[sIdx].dayAux[dayKey] : stageList[sIdx].aux;
      const curEx = getExercisesById()[arr[aIdx]?.exerciseId];
      openCategoryExercisePicker(
        (ex) => {
          arr[aIdx].exerciseId = ex.id;
          saveState();
          closeSheet();
          renderMain();
        },
        curEx ? curEx.category : 'aux',
        { title: '選擇輔項動作' }
      );
      return;
    }

    const addBtn = e.target.closest('[data-aux-add]');
    if (addBtn) {
      const sIdx = Number(addBtn.dataset.sidx);
      const dayKey = addBtn.dataset.day;
      openCategoryExercisePicker(
        (ex) => {
          if (dayKey) {
            if (!stageList[sIdx].dayAux[dayKey]) stageList[sIdx].dayAux[dayKey] = [];
            stageList[sIdx].dayAux[dayKey].push({ exerciseId: ex.id, sets: 2 });
          } else {
            if (!stageList[sIdx].aux) stageList[sIdx].aux = [];
            stageList[sIdx].aux.push({ exerciseId: ex.id, sets: 2 });
          }
          saveState();
          closeSheet();
          renderMain();
        },
        'aux',
        { title: dayKey ? `新增 ${dayKey} 輔項` : '新增輔項' }
      );
      return;
    }

    const delBtn = e.target.closest('[data-aux-del]');
    if (delBtn) {
      const sIdx = Number(delBtn.dataset.sidx);
      const dayKey = delBtn.dataset.day;
      const aIdx = Number(delBtn.dataset.aidx);
      const arr = dayKey ? stageList[sIdx].dayAux[dayKey] : stageList[sIdx].aux;
      if (arr) {
        arr.splice(aIdx, 1);
        saveState();
        renderMain();
      }
      return;
    }

    const delDayBtn = e.target.closest('[data-day-del]');
    if (delDayBtn) {
      const sIdx = Number(delDayBtn.dataset.sidx);
      const dayKey = delDayBtn.dataset.day;
      delete stageList[sIdx].dayAux[dayKey];
      saveState();
      renderMain();
      return;
    }

    const addDayBtn = e.target.closest('[data-day-add]');
    if (addDayBtn) {
      const sIdx = Number(addDayBtn.dataset.sidx);
      const st = stageList[sIdx];
      const existing = new Set(Object.keys(st.dayAux || {}));
      const candidates = state.templates.filter((t) => !existing.has(t.id));
      if (candidates.length === 0) {
        showToast('所有訓練日皆已加入');
        return;
      }
      openSheet(
        '新增訓練日設定',
        candidates
          .map(
            (t) => `<div class="pick-row" data-pick-tpl="${escapeHtml(t.id)}"><strong>${escapeHtml(t.name)}</strong><span class="badge badge-main">加入</span></div>`
          )
          .join(''),
        (body) => {
          body.querySelectorAll('[data-pick-tpl]').forEach((row) => {
            row.addEventListener('click', () => {
              st.dayAux[row.dataset.pickTpl] = clone(st.aux || []);
              saveState();
              closeSheet();
              renderMain();
            });
          });
        }
      );
    }
  });

  document.getElementById('btnResetRules').addEventListener('click', () => {
    state.penggeRules = clone(DEFAULT_PENGGE_RULES);
    saveState();
    renderMain();
    showToast('已重置');
  });
}

function openLibraryPacksSheet() {
  function renderBody(body) {
    body.innerHTML = `
      <div style="font-size:12px;color:var(--text-dim);margin-bottom:10px;">
        動作庫方案與課表完全獨立；畫面與選動作時只會顯示目前套用的一套動作庫。
      </div>
      <div>
        ${state.libraryPacks
          .map((p) => {
            const isActive = p.id === state.activeLibraryPackId;
            return `
              <div class="pack-row ${isActive ? 'active' : ''}">
                <div class="pack-row-main">
                  <div class="pack-row-title">
                    <span>${escapeHtml(p.name)}</span>
                    ${isActive ? `<span class="badge badge-main">使用中</span>` : ''}
                  </div>
                  <div class="pack-row-meta tabular">${(p.exercises || []).length} 個動作</div>
                </div>
                <div class="pack-row-actions">
                  ${
                    isActive
                      ? ''
                      : `<button class="btn btn-sm btn-primary" data-lp-apply="${p.id}">套用</button>`
                  }
                  <button class="mini-icon-btn" data-lp-dup="${p.id}" title="複製" aria-label="複製">${ICONS.copy(14)}</button>
                  <button class="mini-icon-btn" data-lp-rename="${p.id}" title="改名" aria-label="改名">${ICONS.edit(14)}</button>
                  <button class="mini-icon-btn" data-lp-del="${p.id}" title="刪除" aria-label="刪除" ${state.libraryPacks.length <= 1 ? 'disabled style="opacity:0.35;"' : ''}>${ICONS.trash(14)}</button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>

      <div class="pack-create-card">
        <div style="font-weight:700;font-size:13.5px;margin-bottom:8px;">新增動作庫方案</div>
        <div class="field-group">
          <label class="field-label">名稱</label>
          <input type="text" id="newLibPackName" placeholder="例：三分化動作庫 / 居家啞鈴" />
        </div>
        <div class="field-group">
          <label class="field-label">起始內容</label>
          <select id="newLibPackPreset">
            <option value="blank">空白動作庫（0 個動作）</option>
            <option value="clone_current">複製目前動作庫</option>
            <option value="clone_default">複製預設動作庫（推拉二分 23 項）</option>
          </select>
        </div>
        <button class="btn btn-primary btn-block" id="btnCreateLibPack">${ICONS.plus(14)} 建立並套用</button>
      </div>
    `;

    body.querySelectorAll('[data-lp-apply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = state.libraryPacks.find((p) => p.id === btn.dataset.lpApply);
        if (!target) return;
        state.activeLibraryPackId = target.id;
        syncActivePackPointers();
        ui.expandedLibIds.clear();
        saveState();
        closeSheet();
        renderMain();
        showToast(`已套用動作庫「${target.name}」`);
      });
    });

    body.querySelectorAll('[data-lp-dup]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const src = state.libraryPacks.find((p) => p.id === btn.dataset.lpDup);
        if (!src) return;
        const copy = {
          id: `lib_${Date.now()}`,
          name: `${src.name} (複製)`,
          isDefault: false,
          exercises: clone(src.exercises),
        };
        state.libraryPacks.push(copy);
        saveState();
        renderBody(body);
        renderMain();
        showToast(`已複製「${copy.name}」`);
      });
    });

    body.querySelectorAll('[data-lp-rename]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const src = state.libraryPacks.find((p) => p.id === btn.dataset.lpRename);
        if (!src) return;
        openRenamePackSheet(
          '重新命名動作庫方案',
          src.name,
          (nextName) => {
            src.name = nextName;
            saveState();
            renderMain();
            openLibraryPacksSheet();
            showToast('已更新方案名稱');
          },
          () => openLibraryPacksSheet()
        );
      });
    });

    body.querySelectorAll('[data-lp-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.libraryPacks.length <= 1) {
          showToast('至少需保留一套動作庫方案');
          return;
        }
        const src = state.libraryPacks.find((p) => p.id === btn.dataset.lpDel);
        if (!src) return;
        openConfirmSheet(
          '刪除動作庫方案',
          `確定刪除動作庫「${src.name}」？已加入課表的動作仍會保留基本資訊。`,
          '確定刪除',
          () => {
            state.libraryPacks = state.libraryPacks.filter((p) => p.id !== src.id);
            if (state.activeLibraryPackId === src.id) {
              state.activeLibraryPackId = state.libraryPacks[0].id;
              syncActivePackPointers();
              ui.expandedLibIds.clear();
            }
            saveState();
            renderMain();
            showToast(`已刪除「${src.name}」`);
          }
        );
      });
    });

    body.querySelector('#btnCreateLibPack').addEventListener('click', () => {
      const name = body.querySelector('#newLibPackName').value.trim();
      if (!name) {
        showToast('請輸入動作庫名稱');
        return;
      }
      const preset = body.querySelector('#newLibPackPreset').value;
      const exercises =
        preset === 'clone_current'
          ? clone(state.exercises)
          : preset === 'clone_default'
            ? clone(INITIAL_EXERCISES)
            : [];
      const newPack = {
        id: `lib_${Date.now()}`,
        name,
        isDefault: false,
        exercises,
      };
      state.libraryPacks.push(newPack);
      state.activeLibraryPackId = newPack.id;
      syncActivePackPointers();
      ui.expandedLibIds.clear();
      saveState();
      closeSheet();
      renderMain();
      showToast(`已建立並套用「${newPack.name}」`);
    });
  }

  openSheet('動作庫方案管理', '', renderBody);
}

// ==================== TAB 4: LIBRARY VIEW ====================
function countPlanOccurrences(exerciseId) {
  let count = 0;
  const dayNames = [];
  for (const tpl of state.templates || []) {
    let matchedInDay = 0;
    for (const item of tpl.items || []) {
      if (item && item.exerciseId === exerciseId) {
        count++;
        matchedInDay++;
      }
    }
    if (matchedInDay > 0) dayNames.push(tpl.name || tpl.id);
  }
  return { count, dayNames };
}

function syncExerciseDefaultsToCurrentPlan(ex) {
  let count = 0;
  const dayNames = [];
  for (const tpl of state.templates || []) {
    let matchedInDay = 0;
    for (const item of tpl.items || []) {
      if (item && item.exerciseId === ex.id) {
        item.workingWeight = ex.isBodyweight ? 0 : Math.max(0, Number(ex.workingWeight) || 0);
        item.sets = ex.defaultSets;
        item.reps = ex.defaultReps;
        item.restSec = ex.defaultRestSec;
        item.name = ex.name;
        item.category = ex.category;
        item.muscle = ex.muscle || '';
        item.isBodyweight = Boolean(ex.isBodyweight);
        count++;
        matchedInDay++;
      }
    }
    if (matchedInDay > 0) dayNames.push(tpl.name || tpl.id);
  }
  saveState();
  return { count, dayNames };
}

function renderLibraryView() {
  const activeLibPack = getActiveLibraryPack();
  const filtered = state.exercises.filter((e) => {
    const catOk = ui.libFilter === 'all' || e.category === ui.libFilter;
    const muscleOk = ui.libMuscleFilter === 'all' || e.muscle === ui.libMuscleFilter;
    return catOk && muscleOk;
  });

  const cardsHtml =
    filtered.length > 0
      ? filtered
          .map((ex, idx) => {
            const cat = CATEGORY_META[ex.category] || CATEGORY_META.aux;
            const muscleBadge =
              ex.muscle && MUSCLE_META[ex.muscle]
                ? `<span class="badge badge-muscle-${ex.muscle}">${MUSCLE_META[ex.muscle].label}</span>`
                : '';
            const expanded = ui.expandedLibIds.has(ex.id);
            const typeLabel = ex.isBodyweight ? '徒手' : '負重';

            let detailHtml = '';
            if (expanded) {
              const occ = countPlanOccurrences(ex.id);
              const wDisp = ex.isBodyweight ? '徒手' : `${formatKg(ex.workingWeight || 0)}kg`;
              detailHtml = `
          <div class="lib-detail-pane" data-no-drag>
            <div class="lib-metrics-bar tabular" style="margin-top:0;">
              <div class="lib-metric">
                <div class="lib-metric-k">預設重量</div>
                <div class="lib-metric-v">${wDisp}</div>
              </div>
              <div class="lib-metric">
                <div class="lib-metric-k">預設組次</div>
                <div class="lib-metric-v" style="color:var(--cyan);">${ex.defaultSets}×${ex.defaultReps}</div>
              </div>
              <div class="lib-metric">
                <div class="lib-metric-k">預設組休</div>
                <div class="lib-metric-v" style="color:var(--accent);">${formatShortMS(ex.defaultRestSec)}</div>
              </div>
            </div>
            <div style="font-size:11.5px;color:var(--text-dim);margin-top:8px;">
              可按下方按鈕將此動作的預設重量、組次與組休同步到目前課表方案。${occ.count > 0 ? `目前課表出現 ${occ.count} 處（${escapeHtml(occ.dayNames.join('、'))}）。` : ''}
            </div>
            <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:8px;flex-wrap:wrap;">
              <button class="btn btn-sm btn-secondary" data-lib-sync-plan="${ex.id}">${ICONS.swap(13)} 同步到課表${occ.count > 0 ? ` (${occ.count})` : ''}</button>
              <button class="btn btn-sm btn-secondary" data-lib-edit="${ex.id}">${ICONS.edit(13)} 編輯</button>
            </div>
          </div>
        `;
            }

            return `
        <div class="lib-card ${expanded ? 'expanded' : ''}" data-lib-id="${ex.id}" data-drag-idx="${idx}">
          <div class="lib-summary-row">
            <div class="lib-summary-left">
              <span class="drag-handle" title="拖動排序">${ICONS.grip(15)}</span>
              <span class="badge badge-${ex.category}">${cat.short}</span>
              ${muscleBadge}
              <strong style="font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(ex.name)}</strong>
            </div>
            <div class="lib-summary-right tabular">
              <span>${ex.isBodyweight ? '徒手 · ' : ex.workingWeight ? `${formatKg(ex.workingWeight)}kg · ` : ''}<strong style="color:var(--text);">${ex.defaultSets}×${ex.defaultReps}</strong></span>
              <span class="badge badge-unsync">${ICONS.hourglass(11)} ${formatShortMS(ex.defaultRestSec)}</span>
            </div>
          </div>
          ${detailHtml}
        </div>
      `;
          })
          .join('')
      : `<div class="card" style="text-align:center;color:var(--text-dim);font-size:13px;">此篩選條件下目前無動作，可切換部位或點右上角「+ 動作」新增。</div>`;

  mainView.innerHTML = `
    <div class="pack-bar">
      <div class="pack-bar-info">
        <div class="pack-bar-title-row">
          <span class="badge badge-main">動作庫方案</span>
          <span class="pack-bar-name">${escapeHtml(activeLibPack?.name || '動作庫')}</span>
        </div>
        <div class="pack-bar-meta tabular">${state.exercises.length} 個動作 · 共 ${state.libraryPacks.length} 套方案</div>
      </div>
      <div style="display:flex;gap:6px;flex-shrink:0;">
        <button class="btn btn-sm btn-secondary" id="btnSyncLibConfig" title="同步動作庫與課表">${ICONS.cloud(14)}</button>
        <button class="btn btn-sm btn-secondary" id="btnManageLibPacks">切換 / 管理</button>
      </div>
    </div>

    <div class="filter-pills">
      <button class="filter-pill ${ui.libFilter === 'all' ? 'active' : ''}" data-lf="all">全部</button>
      <button class="filter-pill ${ui.libFilter === 'main' ? 'active' : ''}" data-lf="main">主項</button>
      <button class="filter-pill ${ui.libFilter === 'variant' ? 'active' : ''}" data-lf="variant">變式</button>
      <button class="filter-pill ${ui.libFilter === 'aux' ? 'active' : ''}" data-lf="aux">輔項</button>
    </div>

    <div class="filter-pills muscle-pills">
      <button class="filter-pill ${ui.libMuscleFilter === 'all' ? 'active' : ''}" data-lmf="all">全部部位</button>
      ${MUSCLE_ORDER.map(
        (m) =>
          `<button class="filter-pill ${ui.libMuscleFilter === m ? 'active' : ''}" data-lmf="${m}">${MUSCLE_META[m].label}</button>`
      ).join('')}
    </div>

    <div id="libListWrap">${cardsHtml}</div>
  `;

  document.getElementById('btnManageLibPacks').addEventListener('click', () => {
    openLibraryPacksSheet();
  });
  document.getElementById('btnSyncLibConfig')?.addEventListener('click', () => {
    openConfigSyncSheet();
  });

  mainView.querySelectorAll('[data-lf]').forEach((p) => {
    p.addEventListener('click', () => {
      ui.libFilter = p.dataset.lf;
      renderMain();
    });
  });

  mainView.querySelectorAll('[data-lmf]').forEach((p) => {
    p.addEventListener('click', () => {
      ui.libMuscleFilter = p.dataset.lmf;
      renderMain();
    });
  });

  const listWrap = document.getElementById('libListWrap');
  attachDragReorder(listWrap, {
    itemSelector: '.lib-card[data-drag-idx]',
    onReorder(fromIdx, toIdx) {
      if (ui.libFilter === 'all' && ui.libMuscleFilter === 'all') {
        if (reorderArray(state.exercises, fromIdx, toIdx)) {
          saveState();
          renderMain();
        }
      } else {
        const indices = [];
        state.exercises.forEach((ex, i) => {
          const catOk = ui.libFilter === 'all' || ex.category === ui.libFilter;
          const muscleOk = ui.libMuscleFilter === 'all' || ex.muscle === ui.libMuscleFilter;
          if (catOk && muscleOk) indices.push(i);
        });
        const subset = indices.map((i) => state.exercises[i]);
        if (reorderArray(subset, fromIdx, toIdx)) {
          indices.forEach((globalIdx, k) => {
            state.exercises[globalIdx] = subset[k];
          });
          saveState();
          renderMain();
        }
      }
    },
  });

  listWrap.addEventListener('click', (e) => {
    const syncBtn = e.target.closest('[data-lib-sync-plan]');
    if (syncBtn) {
      e.stopPropagation();
      const ex = state.exercises.find((x) => x.id === syncBtn.dataset.libSyncPlan);
      if (!ex) return;
      const res = syncExerciseDefaultsToCurrentPlan(ex);
      renderMain();
      if (res.count > 0) {
        showToast(`已同步「${ex.name}」(${ex.defaultSets}×${ex.defaultReps}) 至課表 ${res.count} 處（${res.dayNames.join('、')}）`);
      } else {
        showToast(`目前課表中尚無「${ex.name}」`);
      }
      return;
    }
    const editBtn = e.target.closest('[data-lib-edit]');
    if (editBtn) {
      e.stopPropagation();
      const ex = state.exercises.find((x) => x.id === editBtn.dataset.libEdit);
      if (ex) openExerciseFormSheet(ex);
      return;
    }
    const card = e.target.closest('.lib-card');
    if (!card) return;
    if (e.target.closest('.drag-handle')) return;
    const id = card.dataset.libId;
    if (ui.expandedLibIds.has(id)) ui.expandedLibIds.delete(id);
    else ui.expandedLibIds.add(id);
    renderMain();
  });
}

function openExerciseFormSheet(ex) {
  const isNew = !ex;
  const data = ex || {
    name: '',
    category: 'main',
    muscle: ui.libMuscleFilter !== 'all' ? ui.libMuscleFilter : 'chest',
    workingWeight: 0,
    defaultSets: 5,
    defaultReps: 5,
    defaultRestSec: 180,
    isBodyweight: false,
  };
  const planOcc = !isNew ? countPlanOccurrences(ex.id) : { count: 0, dayNames: [] };

  openSheet(
    isNew ? '新增動作' : data.name,
    `
      <div class="field-group">
        <label class="field-label">動作名稱</label>
        <input type="text" id="exFormName" value="${escapeHtml(data.name)}" />
      </div>
      <div class="field-row">
        <div>
          <label class="field-label">分類</label>
          <select id="exFormCat">
            <option value="main" ${data.category === 'main' ? 'selected' : ''}>主項</option>
            <option value="variant" ${data.category === 'variant' ? 'selected' : ''}>變式</option>
            <option value="aux" ${data.category === 'aux' ? 'selected' : ''}>輔項</option>
          </select>
        </div>
        <div>
          <label class="field-label">部位</label>
          <select id="exFormMuscle">
            <option value="" ${!data.muscle ? 'selected' : ''}>未分類</option>
            ${MUSCLE_ORDER.map(
              (m) =>
                `<option value="${m}" ${data.muscle === m ? 'selected' : ''}>${MUSCLE_META[m].label}</option>`
            ).join('')}
          </select>
        </div>
      </div>
      <div class="field-row">
        <div>
          <label class="field-label">負重</label>
          <select id="exFormBw">
            <option value="0" ${!data.isBodyweight ? 'selected' : ''}>負重</option>
            <option value="1" ${data.isBodyweight ? 'selected' : ''}>徒手</option>
          </select>
        </div>
      </div>
      <div class="field-row">
        <div>
          <label class="field-label">預設重量 (kg)</label>
          <input type="number" id="exFormWeight" step="0.5" min="0" placeholder="0" value="${data.isBodyweight ? '' : (Number(data.workingWeight) || '')}" ${data.isBodyweight ? 'disabled' : ''} />
        </div>
        <div>
          <label class="field-label">預設組休（秒）</label>
          <input type="number" id="exFormRest" min="15" max="600" step="15" value="${data.defaultRestSec}" />
        </div>
      </div>
      <div class="field-row">
        <div>
          <label class="field-label">預設組數</label>
          <input type="number" id="exFormSets" min="1" max="15" value="${data.defaultSets}" />
        </div>
        <div>
          <label class="field-label">預設次數</label>
          <input type="number" id="exFormReps" min="1" max="30" value="${data.defaultReps}" />
        </div>
      </div>
      <div style="font-size:12px;color:var(--text-dim);margin-bottom:4px;">
        提示：儲存後可點「同步到課表」將重量、組次與組休套用到目前課表方案。
      </div>
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;">
        <button class="btn btn-primary" style="flex:1;" id="btnSaveExForm">儲存</button>
        ${!isNew && planOcc.count > 0 ? `<button class="btn btn-secondary" style="flex:1;" id="btnSaveAndSyncExForm">儲存並同步課表 (${planOcc.count})</button>` : ''}
        ${!isNew ? `<button class="btn btn-danger" id="btnDelExForm">刪除</button>` : ''}
      </div>
    `,
    (body) => {
      const bwSelect = body.querySelector('#exFormBw');
      const wInput = body.querySelector('#exFormWeight');
      bwSelect.addEventListener('change', () => {
        const isBw = bwSelect.value === '1';
        wInput.disabled = isBw;
        if (isBw) wInput.value = '';
      });

      function persistExercise(syncToPlan) {
        const name = body.querySelector('#exFormName').value.trim();
        if (!name) return;
        const isBw = bwSelect.value === '1';
        const updated = {
          id: isNew ? `ex_${Date.now()}` : ex.id,
          name,
          category: body.querySelector('#exFormCat').value,
          muscle: body.querySelector('#exFormMuscle').value,
          workingWeight: isBw ? 0 : Math.max(0, Number(wInput.value) || 0),
          defaultRestSec: Math.max(15, Number(body.querySelector('#exFormRest').value) || 120),
          defaultSets: Math.max(1, Number(body.querySelector('#exFormSets').value) || 3),
          defaultReps: Math.max(1, Number(body.querySelector('#exFormReps').value) || 8),
          isBodyweight: isBw,
        };
        let targetEx = updated;
        if (isNew) {
          state.exercises.push(updated);
        } else {
          Object.assign(ex, updated);
          targetEx = ex;
        }
        let toastMsg = '';
        if (syncToPlan) {
          const res = syncExerciseDefaultsToCurrentPlan(targetEx);
          toastMsg = res.count > 0 ? `已儲存並同步至課表 ${res.count} 處` : '已儲存（目前課表無此動作）';
        } else {
          saveState();
        }
        closeSheet();
        renderMain();
        if (toastMsg) showToast(toastMsg);
      }

      body.querySelector('#btnSaveExForm').addEventListener('click', () => persistExercise(false));
      body.querySelector('#btnSaveAndSyncExForm')?.addEventListener('click', () => persistExercise(true));

      const delBtn = body.querySelector('#btnDelExForm');
      if (delBtn) {
        delBtn.addEventListener('click', () => {
          openConfirmSheet('刪除動作', `確定刪除「${ex.name}」？`, '確定刪除', () => {
            state.exercises = state.exercises.filter((x) => x.id !== ex.id);
            saveState();
            renderMain();
          });
        });
      }
    }
  );
}

// ==================== TAB 5: TIMER VIEW ====================
function renderTimerView() {
  const snap = timer.getSnapshot();
  const isRinging = snap.status === 'ringing';
  const isLive = snap.status === 'running' || snap.status === 'paused' || isRinging;

  const topTabsHtml = `
    <div class="timer-top-tabs">
      <button class="timer-mode-tab ${ui.timerSubTab === 'picker' ? 'active' : ''}" data-tmode="picker">計時器</button>
      <button class="timer-mode-tab ${ui.timerSubTab === 'running' ? 'active' : ''}" data-tmode="running">
        正在計時 ${isLive ? '<span class="timer-live-badge"></span>' : ''}
      </button>
      <button class="btn btn-sm btn-secondary" id="btnTimerAlarmTone" style="margin-left:auto;">${ICONS.bell(13)} 鈴聲</button>
    </div>
  `;

  if (ui.timerSubTab === 'running') {
    const circ = 2 * Math.PI * 108;
    const offset = circ * (1 - snap.progress);
    const hasActive = snap.status !== 'idle';

    mainView.innerHTML = `
      ${topTabsHtml}
      <div class="countdown-stage">
        <div class="ring-wrap">
          <svg class="ring-svg" viewBox="0 0 248 248">
            <circle class="ring-bg" cx="124" cy="124" r="108"></circle>
            <circle class="ring-fg" id="ringFgCircle" cx="124" cy="124" r="108"
              style="stroke:${isRinging ? '#F87171' : '#738BFF'};"
              stroke-dasharray="${circ}" stroke-dashoffset="${hasActive ? offset : 0}"></circle>
          </svg>
          <div class="ring-center">
            <div class="ring-time tabular" id="ringTimeText">${formatHMS(hasActive ? snap.remainingSec : ui.pickerSec)}</div>
            <div class="ring-label" id="ringContextLabel">${
              isRinging
                ? '時間到 · 點擊停止'
                : hasActive
                  ? escapeHtml(snap.contextText || snap.label)
                  : '尚未啟動'
            }</div>
          </div>
        </div>

        ${
          !isRinging
            ? `<div class="countdown-adjust-row">
                <button class="btn btn-secondary btn-sm" id="btnTimerMinus15">-15 秒</button>
                <button class="btn btn-secondary btn-sm" id="btnTimerPlus15">+15 秒</button>
                <button class="btn btn-secondary btn-sm" id="btnTimerPlus30">+30 秒</button>
              </div>`
            : `<div style="height:36px;"></div>`
        }

        <div class="countdown-ctrl-row">
          ${
            isRinging
              ? `<button class="timer-stop-fab" id="btnTimerStopSquare" aria-label="停止響鈴">
                  ${ICONS.stop(26)}
                </button>`
              : `
                <button class="btn btn-secondary" id="btnTimerStopReset" style="border-radius:999px;padding:12px 20px;">重置</button>
                <button class="timer-play-fab" id="btnTimerTogglePlay" aria-label="播放或暫停">
                  ${snap.status === 'running' ? ICONS.pause(26) : ICONS.play(26)}
                </button>
                <button class="btn btn-secondary" id="btnBackToPicker" style="border-radius:999px;padding:12px 20px;">捷徑</button>
              `
          }
        </div>
      </div>
    `;

    bindTimerTopTabs();
    if (isRinging) {
      document.getElementById('btnTimerStopSquare').addEventListener('click', () => {
        timer.stop();
        ui.timerSubTab = 'picker';
        renderMain();
        showToast('已停止響鈴');
      });
    } else {
      document.getElementById('btnTimerMinus15').addEventListener('click', () => timer.adjust(-15));
      document.getElementById('btnTimerPlus15').addEventListener('click', () => timer.adjust(15));
      document.getElementById('btnTimerPlus30').addEventListener('click', () => timer.adjust(30));
      document.getElementById('btnTimerStopReset').addEventListener('click', () => {
        timer.stop();
        ui.timerSubTab = 'picker';
        renderMain();
      });
      document.getElementById('btnBackToPicker').addEventListener('click', () => {
        ui.timerSubTab = 'picker';
        renderMain();
      });
      document.getElementById('btnTimerTogglePlay').addEventListener('click', () => {
        if (snap.status === 'running') timer.pause();
        else if (snap.status === 'paused') timer.resume();
        else {
          timer.setAlarmOptions(state.settings.enableSound, state.settings.enableVibrate);
          timer.setWebTone(state.settings.webAlarmTone || 'classic');
          const p = state.timerPresets.find((x) => x.id === ui.selectedPresetId);
          timer.start(ui.pickerSec, p ? p.label : '計時', p ? p.label : '');
        }
        renderMain();
      });
    }
    return;
  }

  const hh = Math.floor(ui.pickerSec / 3600);
  const mm = Math.floor((ui.pickerSec % 3600) / 60);
  const ss = ui.pickerSec % 60;
  const ITEM_H = 54;
  const CYCLES = 3;

  function buildWheelColumn(unit, max, currentVal) {
    const count = max + 1;
    const midIdx = count + currentVal;
    const items = [];
    for (let i = 0; i < count * CYCLES; i++) {
      const val = i % count;
      items.push(
        `<div class="wheel-item ${i === midIdx ? 'active' : ''}" data-idx="${i}" data-val="${val}">${String(val).padStart(2, '0')}</div>`
      );
    }
    return `
      <div class="wheel-col" data-unit="${unit}" data-max="${max}">
        <div class="wheel-spacer"></div>
        ${items.join('')}
        <div class="wheel-spacer"></div>
      </div>
    `;
  }

  const presetsHtml = state.timerPresets
    .map(
      (p, idx) => `
      <div class="preset-card ${ui.selectedPresetId === p.id ? 'selected' : ''}" data-preset-id="${p.id}" data-drag-idx="${idx}">
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="drag-handle" title="拖動排序">${ICONS.grip(15)}</span>
          <div class="preset-label">${escapeHtml(p.label)}</div>
        </div>
        <div class="preset-right">
          <span class="preset-time tabular">${formatHMS(p.seconds)}</span>
          <button class="mini-icon-btn" data-preset-edit="${p.id}" title="編輯" aria-label="編輯">${ICONS.more(15)}</button>
        </div>
      </div>
    `
    )
    .join('');

  mainView.innerHTML = `
    ${topTabsHtml}

    <div class="wheel-picker-wrap tabular" id="wheelPicker">
      <div class="wheel-highlight"></div>
      ${buildWheelColumn('h', 99, hh)}
      <div class="wheel-colon">:</div>
      ${buildWheelColumn('m', 59, mm)}
      <div class="wheel-colon">:</div>
      ${buildWheelColumn('s', 59, ss)}
    </div>

    <div class="section-header">
      <span class="section-title" style="font-size:15px;color:#E4E4EA;">計時器捷徑</span>
      <button class="icon-btn" id="btnAddTimerPreset" aria-label="新增計時捷徑">${ICONS.plus(22)}</button>
    </div>

    <div id="presetListWrap">${presetsHtml}</div>

    <div class="timer-fab-wrap">
      <button class="timer-play-fab" id="btnStartPickerTimer" aria-label="開始計時">
        ${ICONS.play(26)}
      </button>
    </div>
  `;

  bindTimerTopTabs();

  const wheelEl = document.getElementById('wheelPicker');
  const colMap = {
    h: wheelEl.querySelector('.wheel-col[data-unit="h"]'),
    m: wheelEl.querySelector('.wheel-col[data-unit="m"]'),
    s: wheelEl.querySelector('.wheel-col[data-unit="s"]'),
  };
  const wheelState = { h: hh, m: mm, s: ss };
  let programmaticScrollUntil = 0;

  function setActiveItem(col, idx) {
    const prev = col.querySelector('.wheel-item.active');
    const next = col.querySelector(`.wheel-item[data-idx="${idx}"]`);
    if (prev && prev !== next) prev.classList.remove('active');
    if (next && !next.classList.contains('active')) next.classList.add('active');
  }

  function silentSetScrollTop(col, top) {
    col.style.scrollSnapType = 'none';
    col.scrollTop = top;
    // Force reflow so browser applies scrollTop without snap animation
    void col.offsetHeight;
    col.style.scrollSnapType = '';
  }

  function scrollColumnsTo(sec, smooth = true) {
    const hVal = Math.max(0, Math.min(99, Math.floor(sec / 3600)));
    const mVal = Math.floor((sec % 3600) / 60);
    const sVal = sec % 60;
    programmaticScrollUntil = Date.now() + 500;
    const targets = { h: hVal, m: mVal, s: sVal };
    Object.keys(targets).forEach((unit) => {
      const col = colMap[unit];
      const count = Number(col.dataset.max) + 1;
      const val = targets[unit];
      const curRaw = Math.round(col.scrollTop / ITEM_H);
      const curCycle = Math.floor(curRaw / count);
      let bestIdx = count + val;
      let bestDist = Infinity;
      for (const c of [curCycle - 1, curCycle, curCycle + 1]) {
        if (c < 0 || c >= CYCLES) continue;
        const cand = c * count + val;
        const dist = Math.abs(cand - curRaw);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = cand;
        }
      }
      wheelState[unit] = val;
      setActiveItem(col, bestIdx);
      if (smooth) {
        col.scrollTo({ top: bestIdx * ITEM_H, behavior: 'smooth' });
      } else {
        silentSetScrollTop(col, (count + val) * ITEM_H);
      }
    });
  }

  // Synchronously position initial scroll offsets in middle cycle (no flicker)
  programmaticScrollUntil = Date.now() + 300;
  silentSetScrollTop(colMap.h, (100 + hh) * ITEM_H);
  silentSetScrollTop(colMap.m, (60 + mm) * ITEM_H);
  silentSetScrollTop(colMap.s, (60 + ss) * ITEM_H);

  const presetListWrap = document.getElementById('presetListWrap');

  Object.entries(colMap).forEach(([unit, col]) => {
    const max = Number(col.dataset.max);
    const count = max + 1;
    const cyclePx = count * ITEM_H;
    const totalItems = count * CYCLES;
    let rafId = null;
    let settleTimer = null;
    let suppressClickUntil = 0;

    let mouseDragging = false;
    let moved = false;
    let startY = 0;
    let startScroll = 0;

    function recenterToMiddle(val) {
      const targetIdx = count + val;
      const targetScroll = targetIdx * ITEM_H;
      if (Math.abs(col.scrollTop - targetScroll) > 1) {
        silentSetScrollTop(col, targetScroll);
        if (mouseDragging) startScroll = targetScroll + (startY - lastClientY);
      }
      setActiveItem(col, targetIdx);
    }

    let lastClientY = 0;

    col.addEventListener(
      'scroll',
      () => {
        if (rafId !== null) return;
        rafId = requestAnimationFrame(() => {
          rafId = null;
          let st = col.scrollTop;
          let shifted = 0;
          if (st < 0.4 * cyclePx) {
            shifted = cyclePx;
          } else if (st > 2.6 * cyclePx) {
            shifted = -cyclePx;
          }
          if (shifted !== 0) {
            silentSetScrollTop(col, st + shifted);
            if (mouseDragging) startScroll += shifted;
            st = col.scrollTop;
          }

          const rawIdx = Math.max(0, Math.min(totalItems - 1, Math.round(st / ITEM_H)));
          const val = ((rawIdx % count) + count) % count;
          setActiveItem(col, rawIdx);
          if (val !== wheelState[unit]) {
            wheelState[unit] = val;
            ui.pickerSec = wheelState.h * 3600 + wheelState.m * 60 + wheelState.s;
            if (Date.now() > programmaticScrollUntil && ui.selectedPresetId !== null) {
              ui.selectedPresetId = null;
              presetListWrap
                .querySelectorAll('.preset-card.selected')
                .forEach((el) => el.classList.remove('selected'));
            }
          }

          clearTimeout(settleTimer);
          if (!mouseDragging) {
            settleTimer = setTimeout(() => {
              const curRaw = Math.max(0, Math.min(totalItems - 1, Math.round(col.scrollTop / ITEM_H)));
              const curVal = ((curRaw % count) + count) % count;
              recenterToMiddle(curVal);
              if (
                Date.now() > programmaticScrollUntil &&
                (state.settings.lastTimerSec !== ui.pickerSec ||
                  state.settings.lastTimerPresetId !== ui.selectedPresetId)
              ) {
                state.settings.lastTimerSec = ui.pickerSec;
                state.settings.lastTimerPresetId = ui.selectedPresetId;
                saveState();
              }
            }, 160);
          }
        });
      },
      { passive: true }
    );

    // Click any visible number to center it
    col.addEventListener('click', (e) => {
      if (Date.now() < suppressClickUntil) return;
      const item = e.target.closest('.wheel-item');
      if (!item) return;
      const idx = Number(item.dataset.idx);
      col.scrollTo({ top: idx * ITEM_H, behavior: 'smooth' });
    });

    // Desktop mouse drag support (touch uses 100% native momentum scrolling)
    col.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      clearTimeout(settleTimer);
      mouseDragging = true;
      moved = false;
      startY = e.clientY;
      lastClientY = e.clientY;
      startScroll = col.scrollTop;
      col.classList.add('dragging');
      col.setPointerCapture?.(e.pointerId);
    });

    col.addEventListener('pointermove', (e) => {
      if (!mouseDragging) return;
      lastClientY = e.clientY;
      const delta = e.clientY - startY;
      if (Math.abs(delta) > 3) moved = true;
      col.scrollTop = startScroll - delta;
    });

    function endMouseDrag(e) {
      if (!mouseDragging) return;
      mouseDragging = false;
      col.classList.remove('dragging');
      if (col.hasPointerCapture?.(e.pointerId)) {
        col.releasePointerCapture(e.pointerId);
      }
      if (moved) {
        suppressClickUntil = Date.now() + 200;
        const idx = Math.max(0, Math.min(totalItems - 1, Math.round(col.scrollTop / ITEM_H)));
        col.scrollTo({ top: idx * ITEM_H, behavior: 'smooth' });
        clearTimeout(settleTimer);
        settleTimer = setTimeout(() => {
          const curRaw = Math.max(0, Math.min(totalItems - 1, Math.round(col.scrollTop / ITEM_H)));
          const curVal = ((curRaw % count) + count) % count;
          recenterToMiddle(curVal);
          if (
            Date.now() > programmaticScrollUntil &&
            (state.settings.lastTimerSec !== ui.pickerSec ||
              state.settings.lastTimerPresetId !== ui.selectedPresetId)
          ) {
            state.settings.lastTimerSec = ui.pickerSec;
            state.settings.lastTimerPresetId = ui.selectedPresetId;
            saveState();
          }
        }, 200);
      }
    }

    col.addEventListener('pointerup', endMouseDrag);
    col.addEventListener('pointercancel', endMouseDrag);
  });

  attachDragReorder(presetListWrap, {
    itemSelector: '.preset-card[data-drag-idx]',
    onReorder(fromIdx, toIdx) {
      if (reorderArray(state.timerPresets, fromIdx, toIdx)) {
        saveState();
        renderMain();
      }
    },
  });

  presetListWrap.addEventListener('click', (e) => {
    const editBtn = e.target.closest('[data-preset-edit]');
    if (editBtn) {
      e.stopPropagation();
      const preset = state.timerPresets.find((p) => p.id === editBtn.dataset.presetEdit);
      if (preset) openTimerPresetSheet(preset);
      return;
    }
    if (e.target.closest('.drag-handle')) return;
    const card = e.target.closest('.preset-card');
    if (!card) return;
    const preset = state.timerPresets.find((p) => p.id === card.dataset.presetId);
    if (!preset) return;
    ui.selectedPresetId = preset.id;
    ui.pickerSec = preset.seconds;
    state.settings.lastTimerPresetId = preset.id;
    state.settings.lastTimerSec = preset.seconds;
    saveState();
    presetListWrap.querySelectorAll('.preset-card').forEach((el) => {
      el.classList.toggle('selected', el.dataset.presetId === preset.id);
    });
    scrollColumnsTo(preset.seconds, true);
  });

  document.getElementById('btnAddTimerPreset').addEventListener('click', () => openTimerPresetSheet(null));

  document.getElementById('btnStartPickerTimer').addEventListener('click', () => {
    if (ui.pickerSec < 1) {
      showToast('請設定大於 0 秒');
      return;
    }
    const p = state.timerPresets.find((x) => x.id === ui.selectedPresetId);
    startRestTimer(ui.pickerSec, p ? p.label : '計時', p ? p.label : '');
    renderMain();
  });
}

const WEB_ALARM_TONES = [
  { id: 'classic', label: '清脆雙音', desc: '明亮三角波雙音提醒（預設）' },
  { id: 'bell', label: '鐘聲和弦', desc: '清晰柔和的三音和弦鐘聲' },
  { id: 'pulse', label: '節奏提示', desc: '高穿透力方波節奏提示' },
  { id: 'soft', label: '柔和漸強', desc: '平緩上升的正弦波提醒' },
];

function getWebAlarmToneLabel(toneId) {
  return (WEB_ALARM_TONES.find((t) => t.id === toneId) || WEB_ALARM_TONES[0]).label;
}

function getNativeAlarmPlugin() {
  return window.Capacitor?.isNativePlatform?.() ? window.Capacitor?.Plugins?.RestAlarm || null : null;
}

async function openAlarmToneSheet() {
  const nativeAlarm = getNativeAlarmPlugin();

  if (nativeAlarm && typeof nativeAlarm.getAlarmTone === 'function') {
    let info = { toneType: 'default', toneTitle: '系統預設鬧鐘' };
    try {
      const res = await nativeAlarm.getAlarmTone();
      if (res) info = res;
    } catch {
      // Use fallback
    }
    let previewPlaying = false;

    function renderNativeSheet(body) {
      const typeLabels = { default: '系統預設', system: '系統鈴聲', custom: '自訂音檔' };
      const typeBadge = typeLabels[info.toneType] || '系統預設';
      body.innerHTML = `
        <div class="tone-current-card">
          <div class="tone-current-meta">
            <span class="badge badge-main">${typeBadge}</span>
            <div class="tone-current-title">${escapeHtml(info.toneTitle || '系統預設鬧鐘')}</div>
          </div>
          <button type="button" class="btn btn-sm ${previewPlaying ? 'btn-danger' : 'btn-secondary'}" id="btnTonePreview">
            ${previewPlaying ? `${ICONS.stop(13)} 停止` : `${ICONS.volume(14)} 試聽`}
          </button>
        </div>
        <button type="button" class="btn btn-primary btn-block" id="btnPickSysTone" style="margin-bottom:8px;">
          ${ICONS.bell(15)} 選擇手機鈴聲 / 鬧鐘
        </button>
        <button type="button" class="btn btn-secondary btn-block" id="btnPickCustomTone" style="margin-bottom:8px;">
          ${ICONS.upload(15)} 選擇自訂音檔 (MP3 / WAV / M4A)
        </button>
        ${
          info.toneType !== 'default'
            ? `<button type="button" class="btn btn-secondary btn-block" id="btnResetTone">${ICONS.reset(14)} 恢復系統預設鬧鐘</button>`
            : ''
        }
        <div style="font-size:12px;color:var(--text-dim);margin-top:10px;line-height:1.5;">
          鬧鐘透過手機鬧鐘通道播放，鎖屏與靜音狀態仍可提醒；自訂音檔上限 20MB，會自動複製到 App 內部空間避免遺失。
        </div>
      `;

      body.querySelector('#btnTonePreview').addEventListener('click', async () => {
        if (previewPlaying) {
          await nativeAlarm.stopPreviewTone?.().catch(() => {});
          previewPlaying = false;
          renderNativeSheet(body);
          return;
        }
        try {
          await nativeAlarm.previewAlarmTone?.();
          previewPlaying = true;
          renderNativeSheet(body);
          setTimeout(() => {
            if (previewPlaying) {
              previewPlaying = false;
              if (!bottomSheet.classList.contains('hidden')) renderNativeSheet(body);
            }
          }, 4600);
        } catch (err) {
          showToast(err?.message || '無法試聽');
        }
      });

      body.querySelector('#btnPickSysTone').addEventListener('click', async () => {
        previewPlaying = false;
        try {
          const res = await nativeAlarm.pickSystemRingtone?.();
          if (res && !res.cancelled) {
            info = { toneType: res.toneType || 'system', toneTitle: res.toneTitle || '系統鈴聲' };
            renderNativeSheet(body);
            const lbl = document.getElementById('drAlarmToneLabel');
            if (lbl) lbl.textContent = info.toneTitle;
            showToast(`已設定：${info.toneTitle}`);
          }
        } catch (err) {
          showToast(err?.message || '選擇鈴聲失敗');
        }
      });

      body.querySelector('#btnPickCustomTone').addEventListener('click', async () => {
        previewPlaying = false;
        try {
          const res = await nativeAlarm.pickCustomAudio?.();
          if (res && !res.cancelled) {
            info = { toneType: res.toneType || 'custom', toneTitle: res.toneTitle || '自訂鈴聲' };
            renderNativeSheet(body);
            const lbl = document.getElementById('drAlarmToneLabel');
            if (lbl) lbl.textContent = info.toneTitle;
            showToast(`已匯入：${info.toneTitle}`);
          }
        } catch (err) {
          showToast(err?.message || '匯入音檔失敗');
        }
      });

      body.querySelector('#btnResetTone')?.addEventListener('click', async () => {
        previewPlaying = false;
        try {
          const res = await nativeAlarm.resetAlarmTone?.();
          info = res || { toneType: 'default', toneTitle: '系統預設鬧鐘' };
          renderNativeSheet(body);
          const lbl = document.getElementById('drAlarmToneLabel');
          if (lbl) lbl.textContent = info.toneTitle;
          showToast('已恢復系統預設鬧鐘');
        } catch (err) {
          showToast(err?.message || '重設失敗');
        }
      });
    }

    openSheet('鬧鐘鈴聲設定', '', renderNativeSheet);
    return;
  }

  // Web / PWA chime tone picker
  let current = state.settings.webAlarmTone || 'classic';
  function renderWebToneSheet(body) {
    body.innerHTML = `
      <div style="font-size:12px;color:var(--text-dim);margin-bottom:10px;">
        網頁版使用 Web Audio 合成提示音，若需系統鬧鐘鈴聲或自訂音檔請使用 Android App。
      </div>
      ${WEB_ALARM_TONES.map(
        (t) => `
        <div class="tone-option-row ${current === t.id ? 'active' : ''}" data-tone-id="${t.id}">
          <div style="min-width:0;flex:1;">
            <div style="font-size:14px;font-weight:700;color:var(--text);">${t.label}</div>
            <div style="font-size:12px;color:var(--text-dim);margin-top:2px;">${t.desc}</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" data-tone-preview="${t.id}">${ICONS.volume(13)} 試聽</button>
        </div>
      `
      ).join('')}
    `;
    body.querySelectorAll('[data-tone-preview]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        timer.previewWebTone(btn.dataset.tonePreview);
      });
    });
    body.querySelectorAll('.tone-option-row').forEach((row) => {
      row.addEventListener('click', () => {
        current = row.dataset.toneId;
        state.settings.webAlarmTone = current;
        timer.setWebTone(current);
        saveState();
        const lbl = document.getElementById('drAlarmToneLabel');
        if (lbl) lbl.textContent = getWebAlarmToneLabel(current);
        renderWebToneSheet(body);
        showToast(`已切換提示音：${getWebAlarmToneLabel(current)}`);
      });
    });
  }
  openSheet('網頁版提示音設定', '', renderWebToneSheet);
}

function bindTimerTopTabs() {
  mainView.querySelectorAll('[data-tmode]').forEach((b) => {
    b.addEventListener('click', () => {
      ui.timerSubTab = b.dataset.tmode;
      renderMain();
    });
  });
  document.getElementById('btnTimerAlarmTone')?.addEventListener('click', () => {
    openAlarmToneSheet();
  });
}

function openTimerPresetSheet(preset) {
  const isNew = !preset;
  const totalSec = preset ? preset.seconds : ui.pickerSec;
  const initMin = Math.floor(totalSec / 60);
  const initSec = totalSec % 60;

  openSheet(
    isNew ? '新增捷徑' : '編輯捷徑',
    `
      <div class="field-group">
        <label class="field-label">名稱</label>
        <input type="text" id="tpLabel" value="${escapeHtml(preset ? preset.label : '計時')}" />
      </div>
      <div class="field-row">
        <div>
          <label class="field-label">分</label>
          <input type="number" id="tpMin" min="0" max="99" value="${initMin}" />
        </div>
        <div>
          <label class="field-label">秒</label>
          <input type="number" id="tpSec" min="0" max="59" value="${initSec}" />
        </div>
      </div>
      <div style="display:flex;gap:8px;margin-top:12px;">
        <button class="btn btn-primary" style="flex:1;" id="btnSaveTp">儲存</button>
        ${!isNew ? `<button class="btn btn-danger" id="btnDelTp">刪除</button>` : ''}
      </div>
    `,
    (body) => {
      body.querySelector('#btnSaveTp').addEventListener('click', () => {
        const label = body.querySelector('#tpLabel').value.trim() || '計時';
        const sec = Math.max(
          5,
          (Number(body.querySelector('#tpMin').value) || 0) * 60 +
            (Number(body.querySelector('#tpSec').value) || 0)
        );
        if (isNew) {
          const item = { id: `tp_${Date.now()}`, label, seconds: sec };
          state.timerPresets.push(item);
          ui.selectedPresetId = item.id;
          ui.pickerSec = sec;
        } else {
          const target = state.timerPresets.find((x) => x.id === preset.id) || preset;
          target.label = label;
          target.seconds = sec;
          ui.selectedPresetId = target.id;
          ui.pickerSec = sec;
        }
        state.settings.lastTimerPresetId = ui.selectedPresetId;
        state.settings.lastTimerSec = sec;
        saveState();
        closeSheet();
        renderMain();
        showToast('已儲存捷徑');
      });

      const delBtn = body.querySelector('#btnDelTp');
      if (delBtn) {
        delBtn.addEventListener('click', () => {
          state.timerPresets = state.timerPresets.filter((x) => x.id !== preset.id);
          if (ui.selectedPresetId === preset.id) {
            ui.selectedPresetId = null;
            state.settings.lastTimerPresetId = null;
          }
          saveState();
          closeSheet();
          renderMain();
          showToast('已刪除捷徑');
        });
      }
    }
  );
}

// ==================== SIDEBAR MODULE: PAY ====================
function getActivePayMonthPrefix() {
  return `${ui.payYear}-${String(ui.payMonth + 1).padStart(2, '0')}`;
}

function selectDefaultPayDateForMonth(year, month) {
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  const today = todayISO();
  if (today.startsWith(monthPrefix)) return today;
  const monthEntries = state.payEntries
    .filter((e) => (e.date || '').startsWith(monthPrefix))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  if (monthEntries.length > 0) return monthEntries[0].date;
  return `${monthPrefix}-01`;
}

function formatWeekdayZh(isoDate) {
  const [y, m, d] = (isoDate || todayISO()).split('-').map(Number);
  return '日一二三四五六'[new Date(y, m - 1, d).getDay()];
}

function formatPayCellAmt(total) {
  const val = Number(total) || 0;
  if (val >= 100000) return `$${(val / 1000).toFixed(0)}k`;
  if (val >= 10000) return `$${(val / 1000).toFixed(1)}k`;
  return `$${Math.round(val)}`;
}

function getPayEntryBreakdown(entry) {
  const meals = (Number(entry.breakfast) || 0) + (Number(entry.lunch) || 0) + (Number(entry.dinner) || 0);
  let shopping = 0;
  let bills = 0;
  let other = 0;
  for (const it of entry.items || []) {
    const amt = Number(it.amount) || 0;
    if (it.type === '購物') shopping += amt;
    else if (it.type === '繳費') bills += amt;
    else other += amt;
  }
  const extras = shopping + bills + other;
  return { meals, shopping, bills, other, extras, total: meals + extras };
}

function aggregatePayEntries(entries) {
  let total = 0;
  let meals = 0;
  let shopping = 0;
  let bills = 0;
  let other = 0;
  let count = 0;
  for (const e of entries || []) {
    const b = getPayEntryBreakdown(e);
    total += b.total;
    meals += b.meals;
    shopping += b.shopping;
    bills += b.bills;
    other += b.other;
    if (b.total > 0 || (e.items && e.items.length > 0)) count++;
  }
  return { total, meals, shopping, bills, other, extras: shopping + bills + other, count };
}

function getPayTypeBadgeClass(type) {
  if (type === '購物') return 'badge-pay-shop';
  if (type === '繳費') return 'badge-pay-bill';
  return 'badge-pay-other';
}

function renderPayCatGridHtml(agg) {
  return `
    <div class="pay-cat-grid tabular">
      <div class="pay-cat-box">
        <div class="pay-cat-label"><span class="pay-cat-dot pay-dot-meals"></span>餐飲</div>
        <div class="pay-cat-val">$${agg.meals.toLocaleString()}</div>
      </div>
      <div class="pay-cat-box">
        <div class="pay-cat-label"><span class="pay-cat-dot pay-dot-shopping"></span>購物</div>
        <div class="pay-cat-val">$${agg.shopping.toLocaleString()}</div>
      </div>
      <div class="pay-cat-box">
        <div class="pay-cat-label"><span class="pay-cat-dot pay-dot-bills"></span>繳費</div>
        <div class="pay-cat-val">$${agg.bills.toLocaleString()}</div>
      </div>
      <div class="pay-cat-box">
        <div class="pay-cat-label"><span class="pay-cat-dot pay-dot-other"></span>其他</div>
        <div class="pay-cat-val">$${agg.other.toLocaleString()}</div>
      </div>
    </div>
  `;
}

async function handleSyncPayMonthFlow(monthPrefix) {
  if (!state.settings.gasWebAppUrl || !state.settings.gasWebAppUrl.trim()) {
    showToast('請先在側欄填入 Apps Script 網址');
    return;
  }
  try {
    showToast('正在同步本月記帳...');
    const res = await syncPayMonthToGAS(
      state.settings.gasWebAppUrl,
      monthPrefix,
      state.payEntries,
      state.settings
    );
    showToast(`已同步 ${res.count} 筆至 ${res.targetTab}`);
  } catch (err) {
    showToast(`記帳上傳失敗：${err.message}`);
  }
}

function renderPayModule() {
  const entriesByDate = {};
  for (const e of state.payEntries) {
    if (e && e.date) entriesByDate[e.date] = e;
  }

  let bodyHtml = `
    <div class="segmented">
      <button class="seg-btn ${ui.payMode === 'month' ? 'active' : ''}" data-pay-mode="month">月曆</button>
      <button class="seg-btn ${ui.payMode === 'year' ? 'active' : ''}" data-pay-mode="year">年曆</button>
    </div>
  `;

  if (ui.payMode === 'month') {
    bodyHtml += buildPayMonthViewHtml(entriesByDate);
  } else {
    bodyHtml += buildPayYearViewHtml();
  }

  mainView.innerHTML = bodyHtml;

  mainView.querySelectorAll('[data-pay-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.payMode = btn.dataset.payMode;
      renderMain();
    });
  });

  if (ui.payMode === 'month') bindPayMonthEvents();
  else bindPayYearEvents();
}

function buildPayMonthViewHtml(entriesByDate) {
  const year = ui.payYear;
  const month = ui.payMonth;
  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startOffset = firstDay.getDay();
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  const today = todayISO();

  const monthEntries = state.payEntries.filter((e) => (e.date || '').startsWith(monthPrefix));
  const monthAgg = aggregatePayEntries(monthEntries);
  const payTabName = getMonthlyTabName(
    `${monthPrefix}-01`,
    'PAY',
    state.settings.tabNamingFormat !== 'MMM'
  );

  let cellsHtml = '';
  for (let i = 0; i < startOffset; i++) {
    cellsHtml += `<div class="cal-cell empty"></div>`;
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${monthPrefix}-${String(d).padStart(2, '0')}`;
    const entry = entriesByDate[iso];
    const isSel = ui.paySelectedDate === iso;
    const isToday = iso === today;
    let hasData = false;
    let innerHtml = '';

    if (entry) {
      const b = getPayEntryBreakdown(entry);
      if (b.total > 0 || (entry.items && entry.items.length > 0)) {
        hasData = true;
        const dots = [];
        if (b.meals > 0) dots.push('<span class="pay-cat-dot pay-dot-meals"></span>');
        if (b.shopping > 0) dots.push('<span class="pay-cat-dot pay-dot-shopping"></span>');
        if (b.bills > 0) dots.push('<span class="pay-cat-dot pay-dot-bills"></span>');
        if (b.other > 0) dots.push('<span class="pay-cat-dot pay-dot-other"></span>');
        innerHtml = `
          <span class="pay-cal-amt tabular">${formatPayCellAmt(b.total)}</span>
          ${dots.length > 0 ? `<div class="pay-cal-dots">${dots.join('')}</div>` : ''}
        `;
      }
    }

    cellsHtml += `
      <div class="cal-cell ${hasData ? 'has-log' : ''} ${isSel ? 'selected' : ''} ${isToday ? 'today' : ''}" data-pay-date="${iso}">
        <span class="cal-day-num tabular">${d}</span>
        ${innerHtml}
      </div>
    `;
  }

  const selEntry = entriesByDate[ui.paySelectedDate];
  const wk = formatWeekdayZh(ui.paySelectedDate);
  let detailHtml = '';

  if (!selEntry) {
    detailHtml = `
      <div class="card" style="text-align:center;">
        <div style="font-weight:700;margin-bottom:4px;" class="tabular">${ui.paySelectedDate} (週${wk})</div>
        <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:${state.settings.readOnlyMode ? '0' : '10px'};">當日尚無消費紀錄</div>
        ${state.settings.readOnlyMode ? '' : `<button class="btn btn-primary btn-sm" id="btnPayEditSelected">${ICONS.plus(14)} 登記消費</button>`}
      </div>
    `;
  } else {
    const b = getPayEntryBreakdown(selEntry);
    const items = selEntry.items || [];
    const mealsHtml =
      b.meals > 0
        ? `
          <div class="pay-detail-meals tabular">
            <div class="pay-meal-chip">早餐<strong>${selEntry.breakfast ? `$${Number(selEntry.breakfast).toLocaleString()}` : '—'}</strong></div>
            <div class="pay-meal-chip">午餐<strong>${selEntry.lunch ? `$${Number(selEntry.lunch).toLocaleString()}` : '—'}</strong></div>
            <div class="pay-meal-chip">晚餐<strong>${selEntry.dinner ? `$${Number(selEntry.dinner).toLocaleString()}` : '—'}</strong></div>
          </div>
        `
        : '';

    const itemsHtml = items
      .map(
        (it) => `
        <div class="pay-detail-row">
          <div style="display:flex;align-items:center;gap:7px;min-width:0;">
            <span class="badge ${getPayTypeBadgeClass(it.type)}">${escapeHtml(it.type || '其他')}</span>
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(it.note || it.type || '其他')}</span>
          </div>
          <strong class="tabular" style="flex-shrink:0;">$${(Number(it.amount) || 0).toLocaleString()}</strong>
        </div>
      `
      )
      .join('');

    detailHtml = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong class="tabular">${selEntry.date} (週${wk})</strong>
          <strong class="tabular" style="font-size:17px;color:var(--accent);">$${b.total.toLocaleString()}</strong>
        </div>
        ${mealsHtml}
        ${itemsHtml}
        ${b.meals === 0 && items.length === 0 ? `<div style="font-size:12.5px;color:var(--text-muted);text-align:center;padding:4px 0;">金額為 $0</div>` : ''}
        ${
          state.settings.readOnlyMode
            ? ''
            : `<div style="display:flex;gap:6px;margin-top:10px;">
                 <button class="btn btn-sm btn-primary" id="btnPayEditSelected">${ICONS.edit(13)} 編輯</button>
                 <button class="btn btn-sm btn-danger" id="btnPayDelSelected">${ICONS.trash(13)} 刪除</button>
               </div>`
        }
      </div>
    `;
  }

  return `
    <div class="card card-compact pay-summary-card">
      <div class="pay-summary-head">
        <div>
          <div class="field-label" style="margin-bottom:2px;">本月總花費</div>
          <div class="pay-summary-total tabular">$${monthAgg.total.toLocaleString()}</div>
          <div class="pay-summary-sub tabular">${monthAgg.count} 天有紀錄</div>
        </div>
        <span class="badge badge-cycle">${escapeHtml(payTabName)}</span>
      </div>
      ${renderPayCatGridHtml(monthAgg)}
      <div class="pay-summary-actions">
        ${state.settings.readOnlyMode ? '' : `<button class="btn btn-sm btn-primary" style="flex:1;" id="btnPayQuickAdd">${ICONS.plus(13)} 記帳</button>`}
        ${state.settings.readOnlyMode ? '' : `<button class="btn btn-sm btn-secondary" id="btnPaySyncMonth">${ICONS.cloud(13)} 同步本月</button>`}
        <button class="btn btn-sm btn-secondary" id="btnPayPullMonth">${ICONS.download(13)} 拉取本月</button>
      </div>
    </div>

    <div class="cal-split-layout">
      <div class="card card-compact">
        <div class="cal-header">
          <button class="icon-btn" id="btnPayPrevMonth" aria-label="上個月">${ICONS.chevronLeft(18)}</button>
          <div class="cal-month-title tabular">${year} 年 ${month + 1} 月</div>
          <button class="icon-btn" id="btnPayNextMonth" aria-label="下個月">${ICONS.chevronRight(18)}</button>
        </div>
        <div class="cal-weekdays">
          <span>日</span><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span>
        </div>
        <div class="cal-grid">${cellsHtml}</div>
      </div>

      <div>${detailHtml}</div>
    </div>
  `;
}

function bindPayMonthEvents() {
  document.getElementById('btnPayPrevMonth').addEventListener('click', () => {
    if (ui.payMonth === 0) {
      ui.payMonth = 11;
      ui.payYear -= 1;
    } else ui.payMonth -= 1;
    ui.paySelectedDate = selectDefaultPayDateForMonth(ui.payYear, ui.payMonth);
    renderMain();
  });

  document.getElementById('btnPayNextMonth').addEventListener('click', () => {
    if (ui.payMonth === 11) {
      ui.payMonth = 0;
      ui.payYear += 1;
    } else ui.payMonth += 1;
    ui.paySelectedDate = selectDefaultPayDateForMonth(ui.payYear, ui.payMonth);
    renderMain();
  });

  mainView.querySelectorAll('.cal-cell[data-pay-date]').forEach((cell) => {
    cell.addEventListener('click', () => {
      ui.paySelectedDate = cell.dataset.payDate;
      renderMain();
    });
  });

  document.getElementById('btnPayQuickAdd')?.addEventListener('click', () => {
    openPayEditorSheet(ui.paySelectedDate);
  });

  document.getElementById('btnPayEditSelected')?.addEventListener('click', () => {
    openPayEditorSheet(ui.paySelectedDate);
  });

  document.getElementById('btnPaySyncMonth')?.addEventListener('click', () => {
    handleSyncPayMonthFlow(getActivePayMonthPrefix());
  });

  document.getElementById('btnPayPullMonth')?.addEventListener('click', () => {
    handlePullPayMonthFlow(getActivePayMonthPrefix());
  });

  document.getElementById('btnPayDelSelected')?.addEventListener('click', () => {
    const target = state.payEntries.find((p) => p.date === ui.paySelectedDate);
    if (!target) return;
    openConfirmSheet('刪除消費紀錄', `確定刪除 ${target.date} 的紀錄？`, '確定刪除', () => {
      state.payEntries = state.payEntries.filter((p) => p.id !== target.id);
      saveState();
      renderMain();
      showToast('已刪除');
    });
  });
}

function buildPayYearViewHtml() {
  const year = ui.payYear;
  const yearEntries = state.payEntries.filter((e) => (e.date || '').startsWith(`${year}-`));
  const yearAgg = aggregatePayEntries(yearEntries);

  let monthsHtml = '';
  for (let m = 0; m < 12; m++) {
    const prefix = `${year}-${String(m + 1).padStart(2, '0')}`;
    const mAgg = aggregatePayEntries(yearEntries.filter((e) => (e.date || '').startsWith(prefix)));
    const hasSpend = mAgg.total > 0 || mAgg.count > 0;
    const catRows = [
      { label: '餐飲', dot: 'pay-dot-meals', val: mAgg.meals },
      { label: '購物', dot: 'pay-dot-shopping', val: mAgg.shopping },
      { label: '繳費', dot: 'pay-dot-bills', val: mAgg.bills },
      { label: '其他', dot: 'pay-dot-other', val: mAgg.other },
    ]
      .map(
        (c) => `
        <div class="pay-year-cat-row ${c.val === 0 ? 'dim' : ''}">
          <span style="display:inline-flex;align-items:center;gap:5px;"><span class="pay-cat-dot ${c.dot}"></span>${c.label}</span>
          <span class="tabular">$${c.val.toLocaleString()}</span>
        </div>
      `
      )
      .join('');

    monthsHtml += `
      <div class="pay-year-card ${m === ui.payMonth ? 'active' : ''} ${hasSpend ? '' : 'empty'}" data-pay-jump-month="${m}">
        <div class="pay-year-head">
          <span style="font-size:13px;font-weight:700;">${m + 1}月</span>
          <strong class="tabular" style="font-size:14px;color:${hasSpend ? 'var(--accent)' : 'var(--text-muted)'};">$${mAgg.total.toLocaleString()}</strong>
        </div>
        ${hasSpend ? `<div class="pay-year-cats">${catRows}</div>` : `<div class="pay-year-empty">尚無紀錄</div>`}
      </div>
    `;
  }

  return `
    <div class="card card-compact">
      <div class="cal-header" style="margin-bottom:0;">
        <button class="icon-btn" id="btnPayPrevYear" aria-label="上一年">${ICONS.chevronLeft(18)}</button>
        <div class="cal-month-title tabular">${year} 年</div>
        <button class="icon-btn" id="btnPayNextYear" aria-label="下一年">${ICONS.chevronRight(18)}</button>
      </div>
    </div>

    <div class="card card-compact pay-summary-card">
      <div class="pay-summary-head">
        <div>
          <div class="field-label" style="margin-bottom:2px;">年度總花費</div>
          <div class="pay-summary-total tabular">$${yearAgg.total.toLocaleString()}</div>
          <div class="pay-summary-sub tabular">${yearAgg.count} 天有紀錄</div>
        </div>
      </div>
      ${renderPayCatGridHtml(yearAgg)}
    </div>

    <div class="pay-year-grid">${monthsHtml}</div>
  `;
}

function bindPayYearEvents() {
  document.getElementById('btnPayPrevYear').addEventListener('click', () => {
    ui.payYear -= 1;
    renderMain();
  });
  document.getElementById('btnPayNextYear').addEventListener('click', () => {
    ui.payYear += 1;
    renderMain();
  });
  mainView.querySelectorAll('[data-pay-jump-month]').forEach((card) => {
    card.addEventListener('click', () => {
      ui.payMonth = Number(card.dataset.payJumpMonth);
      ui.paySelectedDate = selectDefaultPayDateForMonth(ui.payYear, ui.payMonth);
      ui.payMode = 'month';
      renderMain();
    });
  });
}

function openPayEditorSheet(dateIso) {
  const existing = state.payEntries.find((p) => p.date === dateIso);
  const draft = existing
    ? {
        editingId: existing.id,
        date: existing.date,
        breakfast: existing.breakfast || '',
        lunch: existing.lunch || '',
        dinner: existing.dinner || '',
        items: clone(existing.items || []),
      }
    : createEmptyPayDraft(dateIso || todayISO());

  function hasDraftInput() {
    const hasMeals =
      (draft.breakfast !== '' && draft.breakfast != null && Number(draft.breakfast) > 0) ||
      (draft.lunch !== '' && draft.lunch != null && Number(draft.lunch) > 0) ||
      (draft.dinner !== '' && draft.dinner != null && Number(draft.dinner) > 0);
    const hasItems = (draft.items || []).some(
      (it) =>
        (it.amount !== '' && it.amount != null && Number(it.amount) > 0) ||
        (it.note && it.note.trim() !== '')
    );
    return hasMeals || hasItems;
  }

  function computeDraftTotal() {
    const meals =
      (Number(draft.breakfast) || 0) +
      (Number(draft.lunch) || 0) +
      (Number(draft.dinner) || 0);
    const extras = (draft.items || []).reduce((acc, it) => acc + (Number(it.amount) || 0), 0);
    return meals + extras;
  }

  openSheet(
    existing ? `編輯 ${draft.date}` : `登記消費 · ${draft.date}`,
    `
      <div class="field-group">
        <label class="field-label">日期</label>
        <input type="date" id="paySheetDate" value="${draft.date}" />
      </div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px;">
        <div><label class="field-label">早餐</label><input type="number" inputmode="numeric" min="0" id="paySheetB" placeholder="0" value="${draft.breakfast}" /></div>
        <div><label class="field-label">午餐</label><input type="number" inputmode="numeric" min="0" id="paySheetL" placeholder="0" value="${draft.lunch}" /></div>
        <div><label class="field-label">晚餐</label><input type="number" inputmode="numeric" min="0" id="paySheetD" placeholder="0" value="${draft.dinner}" /></div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:7px;">
        <span class="field-label" style="margin:0;">消費項目</span>
        <button type="button" class="btn btn-sm btn-secondary" id="btnPaySheetAddItem">${ICONS.plus(13)} 新增項目</button>
      </div>
      <div id="paySheetItemsWrap"></div>

      <div class="pay-sheet-total-bar">
        <span>當日合計</span>
        <strong class="tabular" id="paySheetTotal">$0</strong>
      </div>

      <div style="display:flex;gap:8px;">
        <button type="button" class="btn btn-secondary" id="btnPaySheetCancel">取消</button>
        <button type="button" class="btn btn-primary" style="flex:1;" id="btnPaySheetSave">${ICONS.save(14)} ${existing ? '更新紀錄' : '儲存'}</button>
      </div>
    `,
    (body) => {
      const itemsWrap = body.querySelector('#paySheetItemsWrap');
      const totalEl = body.querySelector('#paySheetTotal');

      function updateSheetTotal() {
        totalEl.textContent = `$${computeDraftTotal().toLocaleString()}`;
      }

      function renderSheetItems() {
        const list = draft.items || [];
        if (list.length === 0) {
          itemsWrap.innerHTML = `<div style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">無額外項目</div>`;
          return;
        }
        itemsWrap.innerHTML = list
          .map(
            (it, idx) => `
            <div class="pay-item-row" data-pidx="${idx}">
              <select data-pfield="type">
                <option value="購物" ${it.type === '購物' ? 'selected' : ''}>購物</option>
                <option value="繳費" ${it.type === '繳費' ? 'selected' : ''}>繳費</option>
                <option value="其他" ${it.type === '其他' ? 'selected' : ''}>其他</option>
              </select>
              <input type="number" inputmode="numeric" min="0" class="tabular" data-pfield="amount" placeholder="金額" value="${it.amount === 0 ? 0 : it.amount || ''}" />
              <input type="text" data-pfield="note" placeholder="備註" value="${escapeHtml(it.note || '')}" />
              <button type="button" class="mini-icon-btn" data-pdel="${idx}" aria-label="刪除">${ICONS.close(13)}</button>
            </div>
          `
          )
          .join('');
      }

      renderSheetItems();
      updateSheetTotal();

      body.querySelector('#paySheetDate').addEventListener('change', (e) => {
        const newDate = e.target.value;
        if (!newDate) return;
        const other = state.payEntries.find((p) => p.date === newDate);
        if (other && other.id !== draft.editingId) {
          openPayEditorSheet(newDate);
          showToast(`已載入 ${newDate}`);
          return;
        }
        draft.date = newDate;
        sheetTitle.textContent = draft.editingId ? `編輯 ${newDate}` : `登記消費 · ${newDate}`;
      });

      body.querySelector('#paySheetB').addEventListener('input', (e) => {
        draft.breakfast = e.target.value;
        updateSheetTotal();
      });
      body.querySelector('#paySheetL').addEventListener('input', (e) => {
        draft.lunch = e.target.value;
        updateSheetTotal();
      });
      body.querySelector('#paySheetD').addEventListener('input', (e) => {
        draft.dinner = e.target.value;
        updateSheetTotal();
      });

      body.querySelector('#btnPaySheetAddItem').addEventListener('click', () => {
        draft.items.push({ type: '購物', amount: '', note: '' });
        renderSheetItems();
      });

      itemsWrap.addEventListener('input', (e) => {
        const row = e.target.closest('.pay-item-row');
        if (!row) return;
        const idx = Number(row.dataset.pidx);
        const field = e.target.dataset.pfield;
        draft.items[idx][field] =
          field === 'amount' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value;
        updateSheetTotal();
      });

      itemsWrap.addEventListener('change', (e) => {
        const row = e.target.closest('.pay-item-row');
        if (!row) return;
        const idx = Number(row.dataset.pidx);
        const field = e.target.dataset.pfield;
        if (field === 'type') draft.items[idx].type = e.target.value;
      });

      itemsWrap.addEventListener('click', (e) => {
        const delBtn = e.target.closest('[data-pdel]');
        if (!delBtn) return;
        draft.items.splice(Number(delBtn.dataset.pdel), 1);
        renderSheetItems();
        updateSheetTotal();
      });

      body.querySelector('#btnPaySheetCancel').addEventListener('click', closeSheet);

      body.querySelector('#btnPaySheetSave').addEventListener('click', () => {
        if (!hasDraftInput() && !draft.editingId) {
          showToast('請先輸入金額或消費項目');
          return;
        }
        const cleanedItems = (draft.items || [])
          .filter((it) => Number(it.amount) > 0 || (it.note && it.note.trim() !== ''))
          .map((it) => ({
            type: it.type || '購物',
            amount: Number(it.amount) || 0,
            note: (it.note || '').trim(),
          }));

        const record = {
          id: draft.editingId || `pay_${draft.date}_${Date.now()}`,
          date: draft.date,
          breakfast: Number(draft.breakfast) || 0,
          lunch: Number(draft.lunch) || 0,
          dinner: Number(draft.dinner) || 0,
          items: cleanedItems,
        };

        const idx = state.payEntries.findIndex(
          (p) => (draft.editingId && p.id === draft.editingId) || p.date === record.date
        );
        if (idx >= 0) {
          record.id = state.payEntries[idx].id;
          state.payEntries[idx] = record;
        } else {
          state.payEntries.push(record);
        }
        state.payEntries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
        saveState();

        const [y, m] = record.date.split('-').map(Number);
        ui.payYear = y;
        ui.payMonth = m - 1;
        ui.paySelectedDate = record.date;
        ui.payMode = 'month';

        closeSheet();
        renderMain();
        showToast(`已儲存 ${record.date}`);
      });
    }
  );
}

// ==================== SIDE DRAWER (Zero Emojis!) ====================
function renderDrawer() {
  const s = state.settings;
  const minProt = (s.bodyWeight * 1.6).toFixed(1);
  const recProt = (s.bodyWeight * 2.0).toFixed(1);
  const sampleTab = getMonthlyTabName(state.activeDraft.date, 'FIT', s.tabNamingFormat !== 'MMM');

  drawerBody.innerHTML = `
    <button class="drawer-nav-btn ${ui.activeModule === 'fit' ? 'active' : ''}" id="drModFit">
      <span class="inline-icon-label">${ICONS.dumbbell(17)} FIT 訓練</span>
    </button>
    <button class="drawer-nav-btn ${ui.activeModule === 'pay' ? 'active' : ''}" id="drModPay">
      <span class="inline-icon-label">${ICONS.wallet(17)} PAY 記帳</span>
    </button>

    <div class="card card-compact" style="margin-top:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <span class="inline-icon-label" style="font-weight:700;font-size:13.5px;">${ICONS.cloud(15)} 試算表同步</span>
        <span class="badge badge-main">${escapeHtml(sampleTab)}</span>
      </div>
      <div class="field-group">
        <label class="field-label">分頁格式</label>
        <select id="drTabFmt">
          <option value="YYMMM" ${s.tabNamingFormat === 'YYMMM' ? 'selected' : ''}>27JAN FIT（含年份）</option>
          <option value="MMM" ${s.tabNamingFormat === 'MMM' ? 'selected' : ''}>DEC FIT（僅月份）</option>
        </select>
      </div>
      <div class="field-group">
        <label class="field-label">Apps Script 網址</label>
        <input type="url" id="drGasUrl" placeholder="https://script.google.com/macros/s/.../exec" value="${escapeHtml(s.gasWebAppUrl || '')}" />
      </div>
      <label class="switch-row" style="cursor:pointer;padding-top:2px;">
        <span>開啟時自動拉取本月 (FIT + PAY)</span>
        <input type="checkbox" id="drAutoPull" ${s.autoPullOnLaunch !== false ? 'checked' : ''} style="width:18px;height:18px;" />
      </label>
      <label class="switch-row" style="cursor:pointer;">
        <span>唯讀檢視模式（僅拉取不上傳）</span>
        <input type="checkbox" id="drReadOnly" ${s.readOnlyMode ? 'checked' : ''} style="width:18px;height:18px;" />
      </label>
      <label class="switch-row" style="cursor:pointer;margin-bottom:8px;">
        <span>同步包含輔項</span>
        <input type="checkbox" id="drSyncAux" ${s.syncIncludeAux !== false ? 'checked' : ''} style="width:18px;height:18px;" />
      </label>
      <div style="display:flex;gap:6px;margin-bottom:6px;">
        <button class="btn btn-sm btn-primary" style="flex:1;" id="drSaveSync">${ICONS.save(13)} 儲存設定</button>
        <button class="btn btn-sm btn-secondary" id="drExportJson" title="下載本機資料備份">${ICONS.download(13)} 備份</button>
        <button class="btn btn-sm btn-secondary" id="drImportJson" title="從備份檔還原">${ICONS.upload(13)} 還原</button>
      </div>
      <div style="display:grid;grid-template-columns:${s.readOnlyMode ? '1fr' : '1fr 1fr'};gap:6px;margin-bottom:6px;">
        ${s.readOnlyMode ? '' : `<button class="btn btn-sm btn-secondary" id="drSyncMonthNow">${ICONS.upload(13)} 上傳本月訓練</button>`}
        <button class="btn btn-sm btn-secondary" id="drPullFitMonthNow">${ICONS.download(13)} 拉取本月訓練</button>
      </div>
      <div style="display:grid;grid-template-columns:${s.readOnlyMode ? '1fr' : '1fr 1fr'};gap:6px;margin-bottom:6px;">
        ${s.readOnlyMode ? '' : `<button class="btn btn-sm btn-secondary" id="drSyncPayMonthNow">${ICONS.upload(13)} 上傳本月記帳</button>`}
        <button class="btn btn-sm btn-secondary" id="drPullPayMonthNow">${ICONS.download(13)} 拉取本月記帳</button>
      </div>
      <div style="display:grid;grid-template-columns:${s.readOnlyMode ? '1fr' : '1fr 1fr'};gap:6px;margin-bottom:6px;">
        ${s.readOnlyMode ? '' : `<button class="btn btn-sm btn-secondary" id="drSyncConfigNow">${ICONS.upload(13)} 上傳動作庫／課表</button>`}
        <button class="btn btn-sm btn-secondary" id="drPullConfigNow">${ICONS.download(13)} 拉取動作庫／課表</button>
      </div>
      <button class="btn btn-sm btn-secondary btn-block" id="drPullAllSheet">${ICONS.cloud(14)} 從試算表拉取全部月份 (FIT + PAY)</button>
      <input type="file" id="drImportFile" accept="application/json,.json" class="hidden" />
    </div>

    <div class="card card-compact">
      <div class="inline-icon-label" style="font-weight:700;font-size:13.5px;margin-bottom:8px;">
        ${ICONS.body(15)} 身體數據
      </div>
      <div class="field-row">
        <div><label class="field-label">體重 (kg)</label><input type="number" step="0.1" id="drBw" value="${s.bodyWeight}" /></div>
        <div><label class="field-label">腰圍 (cm)</label><input type="number" step="0.1" id="drWaist" value="${s.waistCm}" /></div>
      </div>
      <div style="font-size:12px;color:#A5B6FF;background:var(--accent-soft);padding:7px 10px;border-radius:10px;" class="tabular">
        蛋白質：${minProt}g ~ ${recProt}g / 日
      </div>
    </div>

    <div class="card card-compact">
      <div class="switch-row">
        <span>槓片步進</span>
        <select id="drPlate" style="width:auto;padding:5px 8px;font-size:12px;">
          <option value="2.5" ${s.plateStep === 2.5 ? 'selected' : ''}>2.5 kg</option>
          <option value="1.25" ${s.plateStep === 1.25 ? 'selected' : ''}>1.25 kg</option>
        </select>
      </div>
      <label class="switch-row" style="cursor:pointer;">
        <span>打勾自動計時</span>
        <input type="checkbox" id="drAutoRest" ${s.autoStartRestOnCheck ? 'checked' : ''} style="width:18px;height:18px;" />
      </label>
      <label class="switch-row" style="cursor:pointer;">
        <span>持續響鈴與震動</span>
        <input type="checkbox" id="drSound" ${s.enableSound ? 'checked' : ''} style="width:18px;height:18px;" />
      </label>
      <div class="switch-row">
        <span>鬧鐘鈴聲</span>
        <button class="btn btn-sm btn-secondary" id="drAlarmTone" style="max-width:190px;">
          ${ICONS.bell(13)} <span id="drAlarmToneLabel" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">設定</span>
        </button>
      </div>
    </div>

    <div style="display:flex;gap:8px;">
      <button class="btn btn-secondary btn-sm" style="flex:1;" id="drClearLogs">${ICONS.trash(14)} 清空本機紀錄</button>
      <button class="btn btn-danger btn-sm" style="flex:1;" id="drResetAll">${ICONS.reset(14)} 重置全部</button>
    </div>

    <div style="display:flex;align-items:center;justify-content:space-between;margin-top:12px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.06);font-size:12px;color:var(--text-dim);">
      <span id="drAppVersionText" class="tabular">SyncFit</span>
      <button class="btn btn-sm btn-secondary" id="drCheckUpdate">檢查更新</button>
    </div>
  `;

  getInstalledVersion().then((v) => {
    const el = document.getElementById('drAppVersionText');
    if (el) el.textContent = v ? `SyncFit v${v.versionName}` : 'SyncFit Web / PWA';
  });

  const toneLabelEl = document.getElementById('drAlarmToneLabel');
  const nativeAlarmDr = getNativeAlarmPlugin();
  if (toneLabelEl) {
    if (nativeAlarmDr && typeof nativeAlarmDr.getAlarmTone === 'function') {
      nativeAlarmDr
        .getAlarmTone()
        .then((res) => {
          const el = document.getElementById('drAlarmToneLabel');
          if (el && res?.toneTitle) el.textContent = res.toneTitle;
        })
        .catch(() => {});
    } else {
      toneLabelEl.textContent = getWebAlarmToneLabel(state.settings.webAlarmTone || 'classic');
    }
  }
  document.getElementById('drAlarmTone')?.addEventListener('click', () => {
    openAlarmToneSheet();
  });

  document.getElementById('drCheckUpdate').addEventListener('click', () => {
    checkForAppUpdate({ silent: false });
  });

  document.getElementById('drModFit').addEventListener('click', () => {
    ui.activeModule = 'fit';
    state.settings.lastActiveModule = 'fit';
    saveState();
    closeDrawer();
    renderAll();
  });
  document.getElementById('drModPay').addEventListener('click', () => {
    ui.activeModule = 'pay';
    state.settings.lastActiveModule = 'pay';
    saveState();
    closeDrawer();
    renderAll();
  });

  function persistDrawerSyncInputs() {
    state.settings.tabNamingFormat = document.getElementById('drTabFmt').value;
    state.settings.gasWebAppUrl = document.getElementById('drGasUrl').value.trim();
    state.settings.autoPullOnLaunch = document.getElementById('drAutoPull').checked;
    state.settings.readOnlyMode = document.getElementById('drReadOnly').checked;
    state.settings.syncIncludeAux = document.getElementById('drSyncAux').checked;
    saveState();
  }

  document.getElementById('drSaveSync').addEventListener('click', () => {
    persistDrawerSyncInputs();
    state.settings.bodyWeight = Number(document.getElementById('drBw').value) || 57.5;
    state.settings.waistCm = Number(document.getElementById('drWaist').value) || 72.0;
    saveState();
    renderDrawer();
    renderAll();
    showToast('設定已儲存');
  });

  document.getElementById('drAutoPull').addEventListener('change', (e) => {
    state.settings.autoPullOnLaunch = e.target.checked;
    saveState();
  });

  document.getElementById('drReadOnly').addEventListener('change', (e) => {
    state.settings.readOnlyMode = e.target.checked;
    saveState();
    renderDrawer();
    renderAll();
    showToast(e.target.checked ? '已切換為唯讀檢視模式' : '已關閉唯讀模式');
  });

  document.getElementById('drSyncMonthNow')?.addEventListener('click', () => {
    persistDrawerSyncInputs();
    closeDrawer();
    handleSyncFitMonthFlow(state.activeDraft.date.slice(0, 7));
  });

  document.getElementById('drPullFitMonthNow').addEventListener('click', () => {
    persistDrawerSyncInputs();
    closeDrawer();
    handlePullFitMonthFlow(state.activeDraft.date.slice(0, 7));
  });

  document.getElementById('drSyncPayMonthNow')?.addEventListener('click', () => {
    persistDrawerSyncInputs();
    closeDrawer();
    handleSyncPayMonthFlow(getActivePayMonthPrefix());
  });

  document.getElementById('drPullPayMonthNow').addEventListener('click', () => {
    persistDrawerSyncInputs();
    closeDrawer();
    handlePullPayMonthFlow(getActivePayMonthPrefix());
  });

  document.getElementById('drSyncConfigNow')?.addEventListener('click', () => {
    persistDrawerSyncInputs();
    closeDrawer();
    handleSyncConfigFlow();
  });

  document.getElementById('drPullConfigNow').addEventListener('click', () => {
    persistDrawerSyncInputs();
    closeDrawer();
    handlePullConfigFlow();
  });

  document.getElementById('drPullAllSheet').addEventListener('click', () => {
    persistDrawerSyncInputs();
    closeDrawer();
    handlePullAllFromSheetFlow();
  });

  document.getElementById('drSyncAux').addEventListener('change', (e) => {
    state.settings.syncIncludeAux = e.target.checked;
    saveState();
  });

  document.getElementById('drPlate').addEventListener('change', (e) => {
    state.settings.plateStep = Number(e.target.value) || 2.5;
    saveState();
    renderMain();
  });
  document.getElementById('drAutoRest').addEventListener('change', (e) => {
    state.settings.autoStartRestOnCheck = e.target.checked;
    saveState();
  });
  document.getElementById('drSound').addEventListener('change', (e) => {
    state.settings.enableSound = e.target.checked;
    state.settings.enableVibrate = e.target.checked;
    timer.setAlarmOptions(state.settings.enableSound, state.settings.enableVibrate);
    timer.setWebTone(state.settings.webAlarmTone || 'classic');
    saveState();
  });

  document.getElementById('drExportJson').addEventListener('click', async () => {
    const filename = `syncfit-backup-${todayISO()}.json`;
    const content = JSON.stringify(state, null, 2);
    const nativeBackup =
      window.Capacitor?.isNativePlatform?.() && window.Capacitor?.Plugins?.BackupFile;
    if (nativeBackup) {
      try {
        const res = await nativeBackup.saveJson({ filename, content });
        showToast(`已儲存至 ${res?.location || `Download/SyncFit/${filename}`}`);
      } catch (err) {
        showToast(`備份失敗：${err?.message || err}`);
      }
      return;
    }
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已下載至「下載」資料夾');
  });

  const fileInput = document.getElementById('drImportFile');
  document.getElementById('drImportJson').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const hasV4 = parsed.exercises && parsed.templates;
        const hasV5 = Array.isArray(parsed.libraryPacks) && Array.isArray(parsed.planPacks);
        if (!hasV4 && !hasV5) throw new Error('格式不符');
        state = normalizeState(parsed);
        ui.planSelectedDayId = state.templates[0]?.id || 'Day 1';
        ui.expandedLibIds.clear();
        if (!state.activeDraft) {
          state.activeDraft = createDraftForDay(
            state.templates[0]?.id || 'Day 1',
            todayISO(),
            state.settings.currentWeek
          );
        }
        saveState();
        closeDrawer();
        renderAll();
        showToast('已從備份還原');
      } catch {
        showToast('備份檔格式錯誤');
      }
    };
    reader.readAsText(file);
  });

  document.getElementById('drClearLogs').addEventListener('click', () => {
    openConfirmSheet(
      '清空本機紀錄',
      '僅清空本機的訓練與記帳紀錄，會保留網址、課表方案與動作庫設定（不影響 Google 試算表）。確定清空？',
      '確定清空',
      () => {
        state.sessions = [];
        state.payEntries = [];
        state.activeDraft = createDraftForDay(
          state.templates[0]?.id || 'Day 1',
          todayISO(),
          state.settings.currentWeek
        );
        const t = todayISO();
        const [y, m] = t.split('-').map(Number);
        ui.payYear = y;
        ui.payMonth = m - 1;
        ui.paySelectedDate = t;
        ui.payMode = 'month';
        saveState();
        closeDrawer();
        renderAll();
        showToast('已清空本機紀錄');
      }
    );
  });

  document.getElementById('drResetAll').addEventListener('click', () => {
    openConfirmSheet('重置資料', '確定重置回初始預設設定並清空紀錄？', '確定重置', () => {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(LEGACY_V5_STORAGE_KEY);
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      localStorage.removeItem(TIMER_PRESETS_BACKUP_KEY);
      state = loadState();
      ui.planSelectedDayId = state.templates[0]?.id || 'Day 1';
      ui.expandedLibIds.clear();
      state.activeDraft = createDraftForDay(
        state.templates[0]?.id || 'Day 1',
        todayISO(),
        state.settings.currentWeek
      );
      const t = todayISO();
      const [y, m] = t.split('-').map(Number);
      ui.payYear = y;
      ui.payMonth = m - 1;
      ui.paySelectedDate = t;
      ui.payMode = 'month';
      saveState();
      closeDrawer();
      renderAll();
      showToast('已重置');
    });
  });
}

// ==================== SPLASH, KEYBOARD, AUTO-PULL & UPDATE CHECK ====================
const GITHUB_RELEASE_API = 'https://api.github.com/repos/shawnho1029/SyncFit/releases/latest';
const LATEST_APK_URL = 'https://github.com/shawnho1029/SyncFit/releases/latest/download/SyncFit.apk';

const splashOverlay = document.getElementById('splashOverlay');
const splashDonePromise = new Promise((resolve) => {
  if (!splashOverlay) {
    resolve();
    return;
  }
  let finished = false;
  function dismissSplash() {
    if (finished) return;
    finished = true;
    splashOverlay.classList.add('fade-out');
    setTimeout(() => {
      splashOverlay.remove();
      resolve();
    }, 360);
  }
  const timerId = setTimeout(dismissSplash, 3000);
  splashOverlay.addEventListener('click', () => {
    clearTimeout(timerId);
    dismissSplash();
  });
});

// Keyboard-safe viewport adjustment & automatic scrollIntoView for focused inputs
function updateKeyboardState() {
  const vv = window.visualViewport;
  if (!vv) return;
  const kbHeight = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
  document.documentElement.style.setProperty('--kb-inset', `${kbHeight}px`);
  document.body.classList.toggle('kb-open', kbHeight > 100);
}
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', updateKeyboardState);
  window.visualViewport.addEventListener('scroll', updateKeyboardState);
}
document.addEventListener('focusin', (e) => {
  const target = e.target;
  if (!(target instanceof HTMLElement)) return;
  const tag = target.tagName;
  const isTextInput =
    tag === 'TEXTAREA' ||
    (tag === 'INPUT' && !['checkbox', 'radio', 'file', 'button', 'submit'].includes(target.type));
  if (!isTextInput) return;
  setTimeout(() => {
    try {
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch {
      // Ignore
    }
  }, 120);
  setTimeout(() => {
    try {
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch {
      // Ignore
    }
  }, 320);
});
document.addEventListener('focusout', () => {
  setTimeout(() => {
    const active = document.activeElement;
    if (!active || (active.tagName !== 'INPUT' && active.tagName !== 'TEXTAREA')) {
      document.body.classList.remove('kb-open');
      document.documentElement.style.setProperty('--kb-inset', '0px');
    }
  }, 120);
});

async function getInstalledVersion() {
  const plugin = window.Capacitor?.isNativePlatform?.() && window.Capacitor?.Plugins?.BackupFile;
  if (!plugin || typeof plugin.getAppVersion !== 'function') return null;
  try {
    return await plugin.getAppVersion();
  } catch {
    return null;
  }
}

async function openExternalUrl(url) {
  const plugin = window.Capacitor?.isNativePlatform?.() && window.Capacitor?.Plugins?.BackupFile;
  if (plugin && typeof plugin.openExternalUrl === 'function') {
    try {
      await plugin.openExternalUrl({ url });
      return;
    } catch {
      // Fallback below
    }
  }
  window.open(url, '_blank', 'noopener');
}

function compareSemver(a, b) {
  const parse = (s) =>
    String(s || '0')
      .trim()
      .replace(/^v/i, '')
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

async function checkForAppUpdate({ silent = true } = {}) {
  const current = await getInstalledVersion();
  if (!current && !silent) {
    showToast('網頁版會自動更新，無需下載 APK');
    return;
  }
  const ctrl = new AbortController();
  const timeoutId = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(GITHUB_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: ctrl.signal,
    });
    clearTimeout(timeoutId);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const latestTag = String(data.tag_name || '').trim();
    if (!latestTag) return;

    if (!current) {
      return;
    }

    if (compareSemver(latestTag, current.versionName) > 0) {
      if (silent && state.settings.dismissedUpdateVersion === latestTag) return;
      await splashDonePromise;
      const releaseUrl = data.html_url || 'https://github.com/shawnho1029/SyncFit/releases/latest';
      const notes = String(data.body || '').trim();
      openSheet(
        `發現新版本 ${latestTag}`,
        `
          <div style="font-size:13px;color:var(--text-dim);margin-bottom:10px;" class="tabular">
            目前版本：<strong style="color:var(--text);">v${escapeHtml(current.versionName)}</strong>
            <span style="margin:0 6px;">→</span>
            最新版本：<strong style="color:var(--accent);">${escapeHtml(latestTag)}</strong>
          </div>
          ${
            notes
              ? `<div class="cal-note-box" style="margin-bottom:12px;">${escapeHtml(notes)}</div>`
              : ''
          }
          <button class="btn btn-primary btn-block" id="btnUpdateDownloadApk" style="margin-bottom:8px;">
            ${ICONS.download(15)} 下載新版 APK
          </button>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-secondary" style="flex:1;" id="btnUpdateOpenPage">查看更新頁</button>
            <button class="btn btn-secondary" style="flex:1;" id="btnUpdateSkipVer">略過此版本</button>
          </div>
        `,
        (body) => {
          body.querySelector('#btnUpdateDownloadApk').addEventListener('click', () => {
            openExternalUrl(LATEST_APK_URL);
            closeSheet();
          });
          body.querySelector('#btnUpdateOpenPage').addEventListener('click', () => {
            openExternalUrl(releaseUrl);
            closeSheet();
          });
          body.querySelector('#btnUpdateSkipVer').addEventListener('click', () => {
            state.settings.dismissedUpdateVersion = latestTag;
            saveState();
            closeSheet();
          });
        }
      );
    } else if (!silent) {
      showToast(`目前已是最新版本 (v${current.versionName})`);
    }
  } catch (err) {
    clearTimeout(timeoutId);
    if (!silent) {
      showToast(`檢查更新失敗：${err?.name === 'AbortError' ? '連線逾時' : err?.message || '網路異常'}`);
    }
  }
}

async function runAutoPullOnLaunch() {
  if (state.settings.autoPullOnLaunch === false) return;
  const gasUrl = (state.settings.gasWebAppUrl || '').trim();
  if (!gasUrl) return;
  const monthPrefix = todayISO().slice(0, 7);

  try {
    const [fitRes, payRes] = await Promise.allSettled([
      pullFitMonthFromGAS(gasUrl, monthPrefix, state.settings),
      pullPayMonthFromGAS(gasUrl, monthPrefix, state.settings),
    ]);

    let fitCount = 0;
    let payCount = 0;

    if (fitRes.status === 'fulfilled' && fitRes.value.found) {
      fitCount = mergePulledFitSessions(fitRes.value.sessions);
    }
    if (payRes.status === 'fulfilled' && payRes.value.found) {
      payCount = mergePulledPayEntries(payRes.value.entries);
    }

    if (fitCount > 0 || payCount > 0) {
      renderAll();
      await splashDonePromise;
      const parts = [];
      if (fitCount > 0) parts.push(`FIT ${fitCount} 場`);
      if (payCount > 0) parts.push(`PAY ${payCount} 筆`);
      showToast(`已自動同步本月：${parts.join(' · ')}`);
    }
  } catch {
    // Silent when offline on launch
  }
}

// ==================== PWA SERVICE WORKER & INIT ====================
const isNativeApp = Boolean(window.Capacitor?.isNativePlatform?.());

if (!isNativeApp && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

if (isNativeApp) {
  timer.requestNativePermission();
  timer.syncFromNative();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) timer.syncFromNative();
  });
  window.addEventListener('focus', () => timer.syncFromNative());
}

// ==================== HORIZONTAL SWIPE NAVIGATION & DRAWER GESTURE ====================
const FIT_TAB_ORDER = ['train', 'calendar', 'plan', 'library', 'timer'];

function applyMainSlideAnim(direction) {
  const cls = direction === 'left' ? 'slide-from-right' : 'slide-from-left';
  mainView.classList.remove('slide-from-right', 'slide-from-left');
  void mainView.offsetWidth;
  mainView.classList.add(cls);
  const clear = () => {
    mainView.classList.remove('slide-from-right', 'slide-from-left');
    mainView.removeEventListener('animationend', clear);
  };
  mainView.addEventListener('animationend', clear);
}

function switchFitTab(nextTab, direction = null) {
  ui.activeTab = nextTab;
  mainView.scrollTop = 0;
  renderAll();
  if (direction === 'left' || direction === 'right') {
    applyMainSlideAnim(direction);
  }
}

function isInsideHorizScroller(target) {
  let el = target instanceof Element ? target : null;
  while (el && el !== mainView && el !== document.body) {
    if (
      (el.classList.contains('filter-pills') || el.classList.contains('warmup-strip')) &&
      el.scrollWidth > el.clientWidth + 2
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

function initSwipeNavigation() {
  const shell = document.getElementById('appShell');
  if (!shell) return;

  let gesture = null;

  function resetDragStyles() {
    mainView.style.transform = '';
    mainView.style.transition = '';
    sideDrawer.classList.remove('dragging');
    sideDrawer.style.transform = '';
    drawerBackdrop.style.opacity = '';
    drawerBackdrop.style.transition = '';
  }

  shell.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) {
        gesture = null;
        return;
      }
      if (!bottomSheet.classList.contains('hidden')) return;
      if (document.getElementById('splashOverlay')) return;
      if (document.querySelector('.is-reordering')) return;

      const touch = e.touches[0];
      const drawerOpen = sideDrawer.classList.contains('open');

      if (!drawerOpen) {
        const target = e.target;
        if (
          target instanceof Element &&
          target.closest('.drag-handle, .wheel-picker-wrap, input, textarea, select')
        ) {
          return;
        }
        if (isInsideHorizScroller(target)) return;
      }

      const shellRect = shell.getBoundingClientRect();
      gesture = {
        startX: touch.clientX,
        startY: touch.clientY,
        relStartX: touch.clientX - shellRect.left,
        startTime: Date.now(),
        mode: drawerOpen ? 'pending-drawer-close' : 'pending',
        drawerWidth: sideDrawer.offsetWidth || Math.min(330, shellRect.width * 0.84),
        lastDx: 0,
      };
    },
    { passive: true }
  );

  shell.addEventListener(
    'touchmove',
    (e) => {
      if (!gesture || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = touch.clientX - gesture.startX;
      const dy = touch.clientY - gesture.startY;
      gesture.lastDx = dx;

      if (gesture.mode === 'pending' || gesture.mode === 'pending-drawer-close') {
        if (Math.abs(dy) > 14 && Math.abs(dy) >= Math.abs(dx)) {
          gesture = null;
          return;
        }
        if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.45) {
          if (gesture.mode === 'pending-drawer-close') {
            if (dx < 0) {
              gesture.mode = 'drawer-close';
              sideDrawer.classList.add('dragging');
              drawerBackdrop.style.transition = 'none';
            } else {
              gesture = null;
              return;
            }
          } else {
            const canOpenDrawer =
              dx > 0 &&
              (gesture.relStartX <= 40 ||
                (ui.activeModule === 'fit' && ui.activeTab === 'train') ||
                (ui.activeModule === 'pay' && ui.payMode === 'month'));
            if (canOpenDrawer) {
              gesture.mode = 'drawer-open';
              renderDrawer();
              drawerBackdrop.classList.remove('hidden');
              drawerBackdrop.style.transition = 'none';
              drawerBackdrop.style.opacity = '0';
              sideDrawer.classList.add('dragging');
            } else {
              gesture.mode = 'tab';
              mainView.style.transition = 'none';
            }
          }
        } else {
          return;
        }
      }

      if (gesture.mode === 'drawer-open') {
        const tx = Math.min(0, -gesture.drawerWidth + Math.max(0, dx));
        const ratio = Math.max(0, Math.min(1, dx / gesture.drawerWidth));
        sideDrawer.style.transform = `translateX(${tx}px)`;
        drawerBackdrop.style.opacity = String(ratio);
      } else if (gesture.mode === 'drawer-close') {
        const tx = Math.min(0, Math.max(-gesture.drawerWidth, dx));
        const ratio = Math.max(0, Math.min(1, 1 + tx / gesture.drawerWidth));
        sideDrawer.style.transform = `translateX(${tx}px)`;
        drawerBackdrop.style.opacity = String(ratio);
      } else if (gesture.mode === 'tab') {
        const damped = Math.max(-42, Math.min(42, dx * 0.32));
        mainView.style.transform = `translateX(${damped}px)`;
      }
    },
    { passive: true }
  );

  function finishGesture() {
    if (!gesture) return;
    const g = gesture;
    gesture = null;
    const dx = g.lastDx;
    const dt = Date.now() - g.startTime;

    if (g.mode === 'drawer-open') {
      resetDragStyles();
      if (dx > g.drawerWidth * 0.28 || (dx > 40 && dt < 220)) {
        openDrawer();
      } else {
        closeDrawer();
      }
      return;
    }

    if (g.mode === 'drawer-close') {
      resetDragStyles();
      if (dx < -60 || (dx < -30 && dt < 220)) {
        closeDrawer();
      } else {
        openDrawer();
      }
      return;
    }

    if (g.mode === 'tab') {
      resetDragStyles();
      const triggered = Math.abs(dx) >= 62 || (Math.abs(dx) >= 36 && dt < 220);
      if (!triggered) return;

      if (ui.activeModule === 'fit') {
        const idx = FIT_TAB_ORDER.indexOf(ui.activeTab);
        if (dx < 0 && idx >= 0 && idx < FIT_TAB_ORDER.length - 1) {
          switchFitTab(FIT_TAB_ORDER[idx + 1], 'left');
        } else if (dx > 0 && idx > 0) {
          switchFitTab(FIT_TAB_ORDER[idx - 1], 'right');
        }
      } else if (ui.activeModule === 'pay') {
        if (dx < 0 && ui.payMode === 'month') {
          ui.payMode = 'year';
          renderMain();
          applyMainSlideAnim('left');
        } else if (dx > 0 && ui.payMode === 'year') {
          ui.payMode = 'month';
          renderMain();
          applyMainSlideAnim('right');
        }
      }
    }
  }

  shell.addEventListener('touchend', finishGesture, { passive: true });
  shell.addEventListener('touchcancel', () => {
    if (!gesture) return;
    const mode = gesture.mode;
    gesture = null;
    resetDragStyles();
    if (mode === 'drawer-open') closeDrawer();
    else if (mode === 'drawer-close') openDrawer();
  }, { passive: true });
}

async function handleSyncConfigFlow() {
  if (!state.settings.gasWebAppUrl || !state.settings.gasWebAppUrl.trim()) {
    showToast('請先在側欄填入 Apps Script 網址');
    return;
  }
  const config = {
    libraryPacks: state.libraryPacks,
    activeLibraryPackId: state.activeLibraryPackId,
    planPacks: state.planPacks,
    activePlanPackId: state.activePlanPackId,
    penggeRules: state.penggeRules,
    timerPresets: state.timerPresets,
    updatedAt: new Date().toISOString(),
  };
  showToast('正在上傳動作庫、課表與規則...');
  try {
    const res = await syncConfigToGAS(state.settings.gasWebAppUrl, config, state.settings);
    showToast(`已同步至 ${res.tab || 'SYNCFIT CONFIG'}（動作庫 ${state.libraryPacks.length} · 課表 ${state.planPacks.length}）`);
  } catch (err) {
    showToast(`設定同步失敗：${err.message}`);
  }
}

function handlePullConfigFlow() {
  if (!state.settings.gasWebAppUrl || !state.settings.gasWebAppUrl.trim()) {
    showToast('請先在側欄填入 Apps Script 網址');
    return;
  }
  openConfirmSheet(
    '從試算表拉取動作庫與課表',
    '會用試算表「SYNCFIT CONFIG」分頁裡的動作庫、課表方案、動態規則與計時器捷徑覆蓋本機設定（訓練與記帳歷史紀錄不會被影響）。確定拉取？',
    '開始拉取',
    async () => {
      showToast('正在拉取動作庫與課表...');
      try {
        const res = await pullConfigFromGAS(state.settings.gasWebAppUrl, state.settings);
        if (!res.found || !res.config) {
          showToast('試算表尚無 SYNCFIT CONFIG 設定資料，請先上傳一次');
          return;
        }
        const cfg = res.config;
        if (Array.isArray(cfg.libraryPacks) && cfg.libraryPacks.length > 0) {
          state.libraryPacks = clone(cfg.libraryPacks);
          state.activeLibraryPackId = state.libraryPacks.some((p) => p.id === cfg.activeLibraryPackId)
            ? cfg.activeLibraryPackId
            : state.libraryPacks[0].id;
        }
        if (Array.isArray(cfg.planPacks) && cfg.planPacks.length > 0) {
          state.planPacks = clone(cfg.planPacks);
          state.activePlanPackId = state.planPacks.some((p) => p.id === cfg.activePlanPackId)
            ? cfg.activePlanPackId
            : state.planPacks[0].id;
        }
        if (cfg.penggeRules && typeof cfg.penggeRules === 'object') {
          state.penggeRules = clone(cfg.penggeRules);
        }
        if (Array.isArray(cfg.timerPresets) && cfg.timerPresets.length > 0) {
          state.timerPresets = clone(cfg.timerPresets);
        }
        backfillTemplateSnapshots(state.planPacks, state.libraryPacks);
        syncActivePackPointers();
        ui.planSelectedDayId = state.templates[0]?.id || 'Day 1';
        ui.expandedLibIds.clear();
        saveState();
        renderAll();
        showToast(`已拉取動作庫 ${state.libraryPacks.length} 套 · 課表 ${state.planPacks.length} 套`);
      } catch (err) {
        showToast(`拉取失敗：${err.message}`);
      }
    }
  );
}

function openConfigSyncSheet() {
  openSheet(
    '同步動作庫與課表（雲端）',
    `
      <div style="font-size:13px;color:var(--text-dim);margin-bottom:12px;line-height:1.5;">
        將目前所有的<strong style="color:var(--text);">動作庫方案、課表方案、動態規則與計時器捷徑</strong>同步至試算表的 <span class="badge badge-main">SYNCFIT CONFIG</span> 分頁，換手機或用電腦／iPad 瀏覽網頁就能一鍵拉取。
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${
          state.settings.readOnlyMode
            ? ''
            : `<button class="btn btn-primary btn-block" id="btnSheetSyncCfgUp">${ICONS.upload(15)} 上傳至試算表</button>`
        }
        <button class="btn btn-secondary btn-block" id="btnSheetSyncCfgDown">${ICONS.download(15)} 從試算表拉取</button>
      </div>
    `,
    (body) => {
      body.querySelector('#btnSheetSyncCfgUp')?.addEventListener('click', () => {
        closeSheet();
        handleSyncConfigFlow();
      });
      body.querySelector('#btnSheetSyncCfgDown').addEventListener('click', () => {
        closeSheet();
        handlePullConfigFlow();
      });
    }
  );
}

renderAll();
initSwipeNavigation();
if (isNativeApp) {
  timer.bindNativeListeners();
}
runAutoPullOnLaunch();
checkForAppUpdate({ silent: true });
