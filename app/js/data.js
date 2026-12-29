/**
 * Seed Data — Standalone Clean App Defaults
 * - Keeps the user's Push/Pull split and 23-exercise library as the built-in default packs
 * - Ships with NO historical FIT/PAY logs (clean slate)
 * - Exports legacy v4 seed IDs so upgrading users have sample logs cleanly stripped
 */

export const STORAGE_KEY = 'fitapp_state_v5';
export const LEGACY_STORAGE_KEY = 'fitapp_state_v4';

export const LEGACY_SEED_SESSION_IDS = new Set([
  'log_2026_11_30',
  'log_2026_12_01',
  'log_2026_12_03',
  'log_2026_12_07',
  'log_2026_12_08',
  'log_2026_12_10',
  'log_2026_12_11',
  'log_2026_12_14',
  'log_2026_12_15',
  'log_2026_12_17',
  'log_2026_12_18',
  'log_2026_12_21',
  'log_2026_12_22',
  'log_2026_12_24_push',
  'log_2026_12_28',
]);

export const LEGACY_SEED_PAY_IDS = new Set([
  'pay_2026_12_20',
  'pay_2026_12_19',
  'pay_2026_12_18',
  'pay_2026_12_16',
  'pay_2026_12_12',
  'pay_2026_12_08',
]);

export const CATEGORY_META = {
  main: { id: 'main', label: '主項', short: '主', color: '#738BFF', bg: 'rgba(115, 139, 255, 0.16)' },
  variant: { id: 'variant', label: '變式', short: '變', color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.16)' },
  aux: { id: 'aux', label: '輔項', short: '輔', color: '#34D399', bg: 'rgba(52, 211, 153, 0.16)' },
};

export const DAY_COLOR_PALETTE = [
  '#738BFF',
  '#34D399',
  '#A78BFA',
  '#38BDF8',
  '#FBBF24',
  '#F87171',
  '#FB923C',
  '#2DD4BF',
];

export const DAY_COLORS = {
  'PUSH A': '#738BFF',
  'PULL A': '#34D399',
  'PUSH B': '#A78BFA',
  'PULL B': '#38BDF8',
};

export const INITIAL_EXERCISES = [
  // 主項
  { id: 'ex_bench', name: '臥推', category: 'main', defaultSets: 5, defaultReps: 5, workingWeight: 47.5, defaultRestSec: 180, isBodyweight: false },
  { id: 'ex_squat', name: '深蹲', category: 'main', defaultSets: 6, defaultReps: 6, workingWeight: 60.0, defaultRestSec: 180, isBodyweight: false },
  { id: 'ex_deadlift', name: '傳統硬拉', category: 'main', defaultSets: 3, defaultReps: 5, workingWeight: 75.0, defaultRestSec: 180, isBodyweight: false },
  { id: 'ex_ohp', name: '實力推', category: 'main', defaultSets: 4, defaultReps: 7, workingWeight: 22.5, defaultRestSec: 180, isBodyweight: false },
  { id: 'ex_row_sup', name: '反握划船', category: 'main', defaultSets: 5, defaultReps: 8, workingWeight: 60.0, defaultRestSec: 150, isBodyweight: false },
  { id: 'ex_pullup_pro', name: '正握引體', category: 'main', defaultSets: 5, defaultReps: 6, workingWeight: 0, defaultRestSec: 180, isBodyweight: true },

  // 變式
  { id: 'ex_cgbp', name: '窄推', category: 'variant', defaultSets: 5, defaultReps: 5, workingWeight: 45.0, defaultRestSec: 180, isBodyweight: false },
  { id: 'ex_pause_sq', name: '暫停深蹲', category: 'variant', defaultSets: 6, defaultReps: 6, workingWeight: 57.5, defaultRestSec: 180, isBodyweight: false },
  { id: 'ex_rdl', name: 'RDL', category: 'variant', defaultSets: 3, defaultReps: 8, workingWeight: 67.5, defaultRestSec: 180, isBodyweight: false },
  { id: 'ex_row_pro', name: '正握划船', category: 'variant', defaultSets: 5, defaultReps: 8, workingWeight: 52.5, defaultRestSec: 150, isBodyweight: false },
  { id: 'ex_pullup_neu', name: '對握引體', category: 'variant', defaultSets: 5, defaultReps: 5, workingWeight: 0, defaultRestSec: 180, isBodyweight: true },

  // 輔項
  { id: 'ex_inc_bench', name: '上斜臥推', category: 'aux', defaultSets: 3, defaultReps: 10, workingWeight: 15.0, defaultRestSec: 150, isBodyweight: false },
  { id: 'ex_fly', name: '夾胸', category: 'aux', defaultSets: 3, defaultReps: 12, workingWeight: 25.0, defaultRestSec: 90, isBodyweight: false },
  { id: 'ex_bulgarian', name: '保加利亞蹲', category: 'aux', defaultSets: 2, defaultReps: 10, workingWeight: 12.5, defaultRestSec: 120, isBodyweight: false },
  { id: 'ex_leg_ext', name: '腿屈伸', category: 'aux', defaultSets: 2, defaultReps: 12, workingWeight: 35.0, defaultRestSec: 90, isBodyweight: false },
  { id: 'ex_lat_raise', name: '側平舉', category: 'aux', defaultSets: 3, defaultReps: 12, workingWeight: 7.5, defaultRestSec: 90, isBodyweight: false },
  { id: 'ex_oh_tri', name: '過頭臂屈伸', category: 'aux', defaultSets: 3, defaultReps: 12, workingWeight: 15.0, defaultRestSec: 90, isBodyweight: false },
  { id: 'ex_kickback', name: '俯身臂屈伸', category: 'aux', defaultSets: 3, defaultReps: 12, workingWeight: 15.0, defaultRestSec: 90, isBodyweight: false },
  { id: 'ex_sa_pulldown', name: '單臂下拉', category: 'aux', defaultSets: 3, defaultReps: 12, workingWeight: 20.0, defaultRestSec: 60, isBodyweight: false },
  { id: 'ex_lat_pulldown', name: '高位下拉', category: 'aux', defaultSets: 4, defaultReps: 12, workingWeight: 40.0, defaultRestSec: 120, isBodyweight: false },
  { id: 'ex_rear_delt', name: '後束飛鳥', category: 'aux', defaultSets: 3, defaultReps: 12, workingWeight: 20.0, defaultRestSec: 90, isBodyweight: false },
  { id: 'ex_ext_curl', name: '肩伸彎舉', category: 'aux', defaultSets: 3, defaultReps: 12, workingWeight: 10.0, defaultRestSec: 90, isBodyweight: false },
  { id: 'ex_flex_curl', name: '肩屈彎舉', category: 'aux', defaultSets: 3, defaultReps: 12, workingWeight: 10.0, defaultRestSec: 90, isBodyweight: false },
];

// Default training menu (decoupled from dynamic rules & exercise library packs)
export const INITIAL_TEMPLATES = [
  {
    id: 'PUSH A',
    name: 'PUSH A',
    color: '#738BFF',
    items: [
      { exerciseId: 'ex_bench', sets: 5, reps: 5, restSec: 180 },
      { exerciseId: 'ex_squat', sets: 6, reps: 6, restSec: 180 },
      { exerciseId: 'ex_ohp', sets: 4, reps: 8, restSec: 180 },
      { exerciseId: 'ex_inc_bench', sets: 3, reps: 10, restSec: 150 },
      { exerciseId: 'ex_lat_raise', sets: 3, reps: 12, restSec: 90 },
      { exerciseId: 'ex_oh_tri', sets: 3, reps: 12, restSec: 90 },
    ],
  },
  {
    id: 'PULL A',
    name: 'PULL A',
    color: '#34D399',
    items: [
      { exerciseId: 'ex_row_sup', sets: 5, reps: 8, restSec: 150 },
      { exerciseId: 'ex_pullup_neu', sets: 5, reps: 5, restSec: 180 },
      { exerciseId: 'ex_rdl', sets: 3, reps: 8, restSec: 180 },
      { exerciseId: 'ex_sa_pulldown', sets: 3, reps: 12, restSec: 60 },
      { exerciseId: 'ex_rear_delt', sets: 3, reps: 12, restSec: 90 },
      { exerciseId: 'ex_ext_curl', sets: 3, reps: 12, restSec: 90 },
    ],
  },
  {
    id: 'PUSH B',
    name: 'PUSH B',
    color: '#A78BFA',
    items: [
      { exerciseId: 'ex_cgbp', sets: 5, reps: 5, restSec: 180 },
      { exerciseId: 'ex_pause_sq', sets: 6, reps: 6, restSec: 180 },
      { exerciseId: 'ex_ohp', sets: 4, reps: 8, restSec: 180 },
      { exerciseId: 'ex_fly', sets: 3, reps: 12, restSec: 90 },
      { exerciseId: 'ex_lat_raise', sets: 3, reps: 12, restSec: 90 },
      { exerciseId: 'ex_kickback', sets: 3, reps: 12, restSec: 90 },
    ],
  },
  {
    id: 'PULL B',
    name: 'PULL B',
    color: '#38BDF8',
    items: [
      { exerciseId: 'ex_pullup_pro', sets: 5, reps: 6, restSec: 180 },
      { exerciseId: 'ex_row_pro', sets: 5, reps: 8, restSec: 150 },
      { exerciseId: 'ex_deadlift', sets: 3, reps: 5, restSec: 180 },
      { exerciseId: 'ex_lat_pulldown', sets: 4, reps: 12, restSec: 120 },
      { exerciseId: 'ex_rear_delt', sets: 3, reps: 12, restSec: 90 },
      { exerciseId: 'ex_flex_curl', sets: 3, reps: 12, restSec: 90 },
    ],
  },
];

export const INITIAL_LIBRARY_PACKS = [
  {
    id: 'lib_default',
    name: '推拉二分（預設）',
    isDefault: true,
    exercises: INITIAL_EXERCISES,
  },
];

export const INITIAL_PLAN_PACKS = [
  {
    id: 'plan_default',
    name: '推拉二分（預設）',
    isDefault: true,
    templates: INITIAL_TEMPLATES,
  },
];

export const INITIAL_TIMER_PRESETS = [
  { id: 'tp_1', label: '單手輔項', seconds: 60 },
  { id: 'tp_2', label: '啞鈴 / 飛鳥', seconds: 90 },
  { id: 'tp_3', label: '中重輔項', seconds: 120 },
  { id: 'tp_4', label: '複合輔項', seconds: 150 },
  { id: 'tp_5', label: '主項 / 變式', seconds: 180 },
];

// Clean standalone app: start with empty logs
export const INITIAL_SESSIONS = [];
export const INITIAL_PAY_ENTRIES = [];

export const INITIAL_SETTINGS = {
  plateStep: 2.5,
  currentWeek: 1,
  bodyWeight: 57.5,
  waistCm: 72.0,
  wristCm: 14.7,
  spreadsheetId: '11BL2etBZADsDvXU2HZIiL7fJqLU7Fcv69_Kfz5LVbRg',
  spreadsheetName: 'Synchronous Training Status',
  gasWebAppUrl: '',
  gasWriteKey: '',
  readOnlyMode: false,
  autoPullOnLaunch: true,
  lastActiveModule: 'fit',
  dismissedUpdateVersion: '',
  tabNamingFormat: 'YYMMM',
  syncIncludeAux: true,
  autoStartRestOnCheck: false,
  enableSound: true,
  enableVibrate: true,
};
