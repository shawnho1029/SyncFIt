/**
 * Seed Data — Standalone Clean App Defaults
 * - Exercise Library (動作庫) stores default workingWeight, muscle, category, bodyweight flag, default sets×reps & rest
 * - Plan Packs (課表方案) can keep their own weights per day and sync from/to the Exercise Library on demand
 * - Ships with NO historical FIT/PAY logs (clean slate)
 */

export const STORAGE_KEY = 'fitapp_state_v6';
export const LEGACY_V5_STORAGE_KEY = 'fitapp_state_v5';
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

// Legacy short names -> canonical exerciseId (for pulling older Google Sheets cleanly)
export const EXERCISE_NAME_ALIASES = {
  '臥推': 'ex_bench',
  '深蹲': 'ex_squat',
  '傳統硬拉': 'ex_deadlift',
  '反握划船': 'ex_row_sup',
  '正握划船': 'ex_row_pro',
  '窄推': 'ex_cgbp',
  '暫停深蹲': 'ex_pause_sq',
  '上斜臥推': 'ex_inc_bench',
  '夾胸': 'ex_fly',
  '肩屈彎舉': 'ex_flex_curl',
};

export const CATEGORY_META = {
  main: { id: 'main', label: '主項', short: '主', color: '#738BFF', bg: 'rgba(115, 139, 255, 0.16)' },
  variant: { id: 'variant', label: '變式', short: '變', color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.16)' },
  aux: { id: 'aux', label: '輔項', short: '輔', color: '#34D399', bg: 'rgba(52, 211, 153, 0.16)' },
};

export const MUSCLE_META = {
  chest: { id: 'chest', label: '胸', color: '#F87171', bg: 'rgba(248, 113, 113, 0.16)' },
  back: { id: 'back', label: '背', color: '#34D399', bg: 'rgba(52, 211, 153, 0.16)' },
  legs: { id: 'legs', label: '腿', color: '#FBBF24', bg: 'rgba(251, 191, 36, 0.16)' },
  shoulders: { id: 'shoulders', label: '肩', color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.16)' },
  arms: { id: 'arms', label: '臂', color: '#A78BFA', bg: 'rgba(167, 139, 250, 0.16)' },
  core: { id: 'core', label: '腹', color: '#FB923C', bg: 'rgba(251, 146, 60, 0.16)' },
};

export const MUSCLE_ORDER = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core'];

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

// Exercise Library (name, category, muscle, workingWeight, defaultSets, defaultReps, defaultRestSec, isBodyweight)
export const INITIAL_EXERCISES = [
  // 主項
  { id: 'ex_bench', name: '槓鈴臥推', category: 'main', muscle: 'chest', workingWeight: 47.5, defaultSets: 5, defaultReps: 5, defaultRestSec: 180, isBodyweight: false },
  { id: 'ex_squat', name: '槓鈴深蹲', category: 'main', muscle: 'legs', workingWeight: 60, defaultSets: 6, defaultReps: 6, defaultRestSec: 180, isBodyweight: false },
  { id: 'ex_deadlift', name: '傳統槓鈴硬拉', category: 'main', muscle: 'legs', workingWeight: 75, defaultSets: 3, defaultReps: 5, defaultRestSec: 180, isBodyweight: false },
  { id: 'ex_ohp', name: '實力推', category: 'main', muscle: 'shoulders', workingWeight: 22.5, defaultSets: 4, defaultReps: 10, defaultRestSec: 180, isBodyweight: false },
  { id: 'ex_row_sup', name: '反握槓鈴划船', category: 'main', muscle: 'back', workingWeight: 60, defaultSets: 5, defaultReps: 8, defaultRestSec: 150, isBodyweight: false },
  { id: 'ex_pullup_pro', name: '正握引體', category: 'main', muscle: 'back', workingWeight: 0, defaultSets: 5, defaultReps: 8, defaultRestSec: 180, isBodyweight: true },

  // 變式
  { id: 'ex_cgbp', name: '窄距槓鈴臥推', category: 'variant', muscle: 'chest', workingWeight: 45, defaultSets: 5, defaultReps: 5, defaultRestSec: 180, isBodyweight: false },
  { id: 'ex_pause_sq', name: '暫停槓鈴深蹲', category: 'variant', muscle: 'legs', workingWeight: 57.5, defaultSets: 6, defaultReps: 6, defaultRestSec: 180, isBodyweight: false },
  { id: 'ex_rdl', name: 'RDL', category: 'variant', muscle: 'legs', workingWeight: 67.5, defaultSets: 3, defaultReps: 8, defaultRestSec: 180, isBodyweight: false },
  { id: 'ex_row_pro', name: '正握槓鈴划船', category: 'variant', muscle: 'back', workingWeight: 52.5, defaultSets: 5, defaultReps: 8, defaultRestSec: 150, isBodyweight: false },
  { id: 'ex_pullup_neu', name: '對握引體', category: 'variant', muscle: 'back', workingWeight: 0, defaultSets: 5, defaultReps: 8, defaultRestSec: 180, isBodyweight: true },

  // 輔項
  { id: 'ex_inc_bench', name: '上斜啞鈴臥推', category: 'aux', muscle: 'chest', workingWeight: 12.5, defaultSets: 3, defaultReps: 12, defaultRestSec: 150, isBodyweight: false },
  { id: 'ex_fly', name: '龍門架夾胸', category: 'aux', muscle: 'chest', workingWeight: 10, defaultSets: 3, defaultReps: 12, defaultRestSec: 90, isBodyweight: false },
  { id: 'ex_bulgarian', name: '保加利亞蹲', category: 'aux', muscle: 'legs', workingWeight: 10, defaultSets: 2, defaultReps: 10, defaultRestSec: 120, isBodyweight: false },
  { id: 'ex_leg_ext', name: '腿屈伸', category: 'aux', muscle: 'legs', workingWeight: 35, defaultSets: 2, defaultReps: 12, defaultRestSec: 90, isBodyweight: false },
  { id: 'ex_lat_raise', name: '側平舉', category: 'aux', muscle: 'shoulders', workingWeight: 7.5, defaultSets: 3, defaultReps: 12, defaultRestSec: 90, isBodyweight: false },
  { id: 'ex_oh_tri', name: '過頭臂屈伸', category: 'aux', muscle: 'arms', workingWeight: 7.5, defaultSets: 3, defaultReps: 12, defaultRestSec: 90, isBodyweight: false },
  { id: 'ex_kickback', name: '俯身臂屈伸', category: 'aux', muscle: 'arms', workingWeight: 5, defaultSets: 3, defaultReps: 12, defaultRestSec: 90, isBodyweight: false },
  { id: 'ex_sa_pulldown', name: '單臂下拉', category: 'aux', muscle: 'back', workingWeight: 15, defaultSets: 3, defaultReps: 12, defaultRestSec: 60, isBodyweight: false },
  { id: 'ex_lat_pulldown', name: '高位下拉', category: 'aux', muscle: 'back', workingWeight: 40, defaultSets: 4, defaultReps: 12, defaultRestSec: 120, isBodyweight: false },
  { id: 'ex_rear_delt', name: '後束飛鳥', category: 'aux', muscle: 'shoulders', workingWeight: 5, defaultSets: 3, defaultReps: 12, defaultRestSec: 90, isBodyweight: false },
  { id: 'ex_ext_curl', name: '肩伸彎舉', category: 'aux', muscle: 'arms', workingWeight: 12.5, defaultSets: 3, defaultReps: 12, defaultRestSec: 90, isBodyweight: false },
  { id: 'ex_flex_curl', name: '單手肩屈彎舉', category: 'aux', muscle: 'arms', workingWeight: 7.5, defaultSets: 3, defaultReps: 12, defaultRestSec: 90, isBodyweight: false },
];

// Default training menu — workingWeight lives on each plan item!
export const INITIAL_TEMPLATES = [
  {
    id: 'PUSH A',
    name: 'PUSH A',
    color: '#738BFF',
    items: [
      { exerciseId: 'ex_bench', workingWeight: 47.5, sets: 5, reps: 5, restSec: 180 },
      { exerciseId: 'ex_squat', workingWeight: 60, sets: 6, reps: 6, restSec: 180 },
      { exerciseId: 'ex_ohp', workingWeight: 22.5, sets: 4, reps: 10, restSec: 180 },
      { exerciseId: 'ex_inc_bench', workingWeight: 12.5, sets: 3, reps: 12, restSec: 150 },
      { exerciseId: 'ex_lat_raise', workingWeight: 7.5, sets: 3, reps: 12, restSec: 90 },
      { exerciseId: 'ex_oh_tri', workingWeight: 7.5, sets: 3, reps: 12, restSec: 90 },
    ],
  },
  {
    id: 'PULL A',
    name: 'PULL A',
    color: '#34D399',
    items: [
      { exerciseId: 'ex_row_sup', workingWeight: 60, sets: 5, reps: 8, restSec: 150 },
      { exerciseId: 'ex_pullup_neu', workingWeight: 0, sets: 5, reps: 8, restSec: 180 },
      { exerciseId: 'ex_rdl', workingWeight: 67.5, sets: 3, reps: 8, restSec: 180 },
      { exerciseId: 'ex_sa_pulldown', workingWeight: 15, sets: 3, reps: 12, restSec: 60 },
      { exerciseId: 'ex_rear_delt', workingWeight: 5, sets: 3, reps: 12, restSec: 90 },
      { exerciseId: 'ex_ext_curl', workingWeight: 12.5, sets: 3, reps: 12, restSec: 90 },
    ],
  },
  {
    id: 'PUSH B',
    name: 'PUSH B',
    color: '#A78BFA',
    items: [
      { exerciseId: 'ex_cgbp', workingWeight: 45, sets: 5, reps: 5, restSec: 180 },
      { exerciseId: 'ex_pause_sq', workingWeight: 57.5, sets: 6, reps: 6, restSec: 180 },
      { exerciseId: 'ex_ohp', workingWeight: 22.5, sets: 4, reps: 10, restSec: 180 },
      { exerciseId: 'ex_fly', workingWeight: 10, sets: 3, reps: 12, restSec: 90 },
      { exerciseId: 'ex_lat_raise', workingWeight: 7.5, sets: 3, reps: 12, restSec: 90 },
      { exerciseId: 'ex_kickback', workingWeight: 5, sets: 3, reps: 12, restSec: 90 },
    ],
  },
  {
    id: 'PULL B',
    name: 'PULL B',
    color: '#38BDF8',
    items: [
      { exerciseId: 'ex_pullup_pro', workingWeight: 0, sets: 5, reps: 8, restSec: 180 },
      { exerciseId: 'ex_row_pro', workingWeight: 52.5, sets: 5, reps: 8, restSec: 150 },
      { exerciseId: 'ex_deadlift', workingWeight: 75, sets: 3, reps: 5, restSec: 180 },
      { exerciseId: 'ex_lat_pulldown', workingWeight: 40, sets: 4, reps: 12, restSec: 120 },
      { exerciseId: 'ex_rear_delt', workingWeight: 5, sets: 3, reps: 12, restSec: 90 },
      { exerciseId: 'ex_flex_curl', workingWeight: 7.5, sets: 3, reps: 12, restSec: 90 },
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
  readOnlyMode: false,
  autoPullOnLaunch: true,
  lastActiveModule: 'fit',
  dismissedUpdateVersion: '',
  tabNamingFormat: 'YYMMM',
  syncIncludeAux: true,
  autoStartRestOnCheck: false,
  enableSound: true,
  enableVibrate: true,
  webAlarmTone: 'classic',
};
