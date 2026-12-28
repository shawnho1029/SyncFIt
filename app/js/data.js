/**
 * Seed Data — Cleanly aligned with DEC FIT, DEC PAY, and user's updated exercise setup
 */

export const STORAGE_KEY = 'fitapp_state_v2';

export const CATEGORY_META = {
  main: { id: 'main', label: '主項', short: '主', color: '#738BFF', bg: 'rgba(115, 139, 255, 0.16)' },
  variant: { id: 'variant', label: '變式', short: '變', color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.16)' },
  aux: { id: 'aux', label: '輔項', short: '輔', color: '#34D399', bg: 'rgba(52, 211, 153, 0.16)' },
};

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

export const INITIAL_TEMPLATES = [
  {
    id: 'PUSH A',
    name: 'PUSH A',
    color: '#738BFF',
    items: [
      { exerciseId: 'ex_bench', sets: 5, reps: 5, restSec: 180, bindRule: 'bp_main' },
      { exerciseId: 'ex_squat', sets: 6, reps: 6, restSec: 180, bindRule: 'sq_main' },
      { exerciseId: 'ex_ohp', sets: 4, reps: 8, restSec: 180, bindRule: 'none' },
      { exerciseId: 'ex_inc_bench', sets: 3, reps: 10, restSec: 150, bindRule: 'bp_aux1' },
      { exerciseId: 'ex_fly', sets: 3, reps: 12, restSec: 90, bindRule: 'bp_aux2' },
      { exerciseId: 'ex_bulgarian', sets: 2, reps: 10, restSec: 120, bindRule: 'sq_aux1' },
      { exerciseId: 'ex_leg_ext', sets: 2, reps: 12, restSec: 90, bindRule: 'sq_aux2' },
      { exerciseId: 'ex_lat_raise', sets: 3, reps: 12, restSec: 90, bindRule: 'none' },
      { exerciseId: 'ex_oh_tri', sets: 3, reps: 12, restSec: 90, bindRule: 'none' },
    ],
  },
  {
    id: 'PULL A',
    name: 'PULL A',
    color: '#34D399',
    items: [
      { exerciseId: 'ex_row_sup', sets: 5, reps: 8, restSec: 150, bindRule: 'none' },
      { exerciseId: 'ex_pullup_neu', sets: 5, reps: 5, restSec: 180, bindRule: 'none' },
      { exerciseId: 'ex_rdl', sets: 3, reps: 8, restSec: 180, bindRule: 'none' },
      { exerciseId: 'ex_sa_pulldown', sets: 3, reps: 12, restSec: 60, bindRule: 'none' },
      { exerciseId: 'ex_rear_delt', sets: 3, reps: 12, restSec: 90, bindRule: 'none' },
      { exerciseId: 'ex_ext_curl', sets: 3, reps: 12, restSec: 90, bindRule: 'none' },
    ],
  },
  {
    id: 'PUSH B',
    name: 'PUSH B',
    color: '#A78BFA',
    items: [
      { exerciseId: 'ex_cgbp', sets: 5, reps: 5, restSec: 180, bindRule: 'bp_variant' },
      { exerciseId: 'ex_pause_sq', sets: 6, reps: 6, restSec: 180, bindRule: 'sq_variant' },
      { exerciseId: 'ex_ohp', sets: 4, reps: 8, restSec: 180, bindRule: 'none' },
      { exerciseId: 'ex_fly', sets: 3, reps: 12, restSec: 90, bindRule: 'bp_aux2' },
      { exerciseId: 'ex_leg_ext', sets: 2, reps: 12, restSec: 90, bindRule: 'sq_aux2' },
      { exerciseId: 'ex_lat_raise', sets: 3, reps: 12, restSec: 90, bindRule: 'none' },
      { exerciseId: 'ex_kickback', sets: 3, reps: 12, restSec: 90, bindRule: 'none' },
    ],
  },
  {
    id: 'PULL B',
    name: 'PULL B',
    color: '#38BDF8',
    items: [
      { exerciseId: 'ex_pullup_pro', sets: 5, reps: 6, restSec: 180, bindRule: 'none' },
      { exerciseId: 'ex_row_pro', sets: 5, reps: 8, restSec: 150, bindRule: 'none' },
      { exerciseId: 'ex_deadlift', sets: 3, reps: 5, restSec: 180, bindRule: 'none' },
      { exerciseId: 'ex_lat_pulldown', sets: 4, reps: 12, restSec: 120, bindRule: 'none' },
      { exerciseId: 'ex_rear_delt', sets: 3, reps: 12, restSec: 90, bindRule: 'none' },
      { exerciseId: 'ex_flex_curl', sets: 3, reps: 12, restSec: 90, bindRule: 'none' },
    ],
  },
];

export const INITIAL_TIMER_PRESETS = [
  { id: 'tp_1', label: '單手輔項', seconds: 60 },
  { id: 'tp_2', label: '啞鈴 / 飛鳥', seconds: 90 },
  { id: 'tp_3', label: '中重輔項', seconds: 120 },
  { id: 'tp_4', label: '複合輔項', seconds: 150 },
  { id: 'tp_5', label: '主項 / 變式', seconds: 180 },
];

function mkSets(pairs) {
  return pairs.map(([w, r]) => ({ weight: w, reps: r, done: true }));
}

export const INITIAL_SESSIONS = [
  {
    id: 'log_2026_11_30',
    date: '2026-11-30',
    week: 6,
    dayType: 'PUSH A',
    cycleTags: [],
    synced: true,
    note: '',
    exercises: [
      { id: 's1', exerciseId: 'ex_bench', name: '臥推', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[42.5, 5], [42.5, 5], [42.5, 5], [42.5, 5], [42.5, 5]]) },
      { id: 's2', exerciseId: 'ex_squat', name: '深蹲', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[45, 6], [45, 6], [45, 6], [45, 6], [45, 6], [45, 6]]) },
      { id: 's3', exerciseId: 'ex_ohp', name: '實力推', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[20, 5], [20, 5], [20, 5], [20, 5]]) },
    ],
  },
  {
    id: 'log_2026_12_01',
    date: '2026-12-01',
    week: 6,
    dayType: 'PULL A',
    cycleTags: [],
    synced: true,
    note: '',
    exercises: [
      { id: 's4', exerciseId: 'ex_pullup_pro', name: '正握引體', category: 'main', isBodyweight: true, restSec: 180, sets: mkSets([[0, 5], [0, 5], [0, 5], [0, 5], [0, 5]]) },
      { id: 's5', exerciseId: 'ex_row_pro', name: '正握划船', category: 'variant', isBodyweight: false, restSec: 150, sets: mkSets([[50, 8], [50, 8], [50, 8], [50, 8], [50, 8]]) },
      { id: 's6', exerciseId: 'ex_rdl', name: 'RDL', category: 'variant', isBodyweight: false, restSec: 180, sets: mkSets([[60, 8], [60, 8], [60, 8]]) },
    ],
  },
  {
    id: 'log_2026_12_03',
    date: '2026-12-03',
    week: 6,
    dayType: 'PUSH B',
    cycleTags: [],
    synced: true,
    note: '',
    exercises: [
      { id: 's7', exerciseId: 'ex_cgbp', name: '窄推', category: 'variant', isBodyweight: false, restSec: 180, sets: mkSets([[40, 5], [40, 5], [40, 5], [40, 5], [40, 5]]) },
    ],
  },
  {
    id: 'log_2026_12_07',
    date: '2026-12-07',
    week: 7,
    dayType: 'PUSH A',
    cycleTags: [],
    synced: true,
    note: '',
    exercises: [
      { id: 's8', exerciseId: 'ex_bench', name: '臥推', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[45, 3], [45, 3], [42.5, 5], [42.5, 4], [40, 5], [40, 5]]) },
      { id: 's9', exerciseId: 'ex_squat', name: '深蹲', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[50, 6], [50, 6], [50, 6], [50, 6], [50, 6], [50, 6]]) },
      { id: 's10', exerciseId: 'ex_ohp', name: '實力推', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[20, 5], [20, 6], [20, 6], [20, 6]]) },
    ],
  },
  {
    id: 'log_2026_12_08',
    date: '2026-12-08',
    week: 7,
    dayType: 'PULL A',
    cycleTags: [],
    synced: true,
    note: '',
    exercises: [
      { id: 's11', exerciseId: 'ex_row_sup', name: '反握划船', category: 'main', isBodyweight: false, restSec: 150, sets: mkSets([[57.5, 8], [57.5, 8], [57.5, 8], [57.5, 8], [57.5, 8]]) },
      { id: 's12', exerciseId: 'ex_pullup_neu', name: '對握引體', category: 'variant', isBodyweight: true, restSec: 180, sets: mkSets([[0, 5], [0, 5], [0, 5], [0, 5], [0, 5]]) },
      { id: 's13', exerciseId: 'ex_rdl', name: 'RDL', category: 'variant', isBodyweight: false, restSec: 180, sets: mkSets([[62.5, 8], [62.5, 8], [62.5, 8]]) },
    ],
  },
  {
    id: 'log_2026_12_10',
    date: '2026-12-10',
    week: 7,
    dayType: 'PUSH B',
    cycleTags: [],
    synced: true,
    note: '',
    exercises: [
      { id: 's14', exerciseId: 'ex_cgbp', name: '窄推', category: 'variant', isBodyweight: false, restSec: 180, sets: mkSets([[42.5, 5], [42.5, 5], [42.5, 5], [42.5, 5], [42.5, 2], [40, 5]]) },
      { id: 's15', exerciseId: 'ex_pause_sq', name: '暫停深蹲', category: 'variant', isBodyweight: false, restSec: 180, sets: mkSets([[50, 6], [50, 6], [50, 6], [50, 6], [50, 6], [50, 6]]) },
      { id: 's16', exerciseId: 'ex_ohp', name: '實力推', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[20, 7], [20, 7], [20, 7], [20, 7]]) },
    ],
  },
  {
    id: 'log_2026_12_11',
    date: '2026-12-11',
    week: 7,
    dayType: 'PULL B',
    cycleTags: [],
    synced: true,
    note: '',
    exercises: [
      { id: 's17', exerciseId: 'ex_pullup_pro', name: '正握引體', category: 'main', isBodyweight: true, restSec: 180, sets: mkSets([[0, 5], [0, 6], [0, 6], [0, 6], [0, 5]]) },
      { id: 's18', exerciseId: 'ex_row_pro', name: '正握划船', category: 'variant', isBodyweight: false, restSec: 150, sets: mkSets([[52.5, 8], [52.5, 8], [50, 8], [50, 8]]) },
      { id: 's19', exerciseId: 'ex_deadlift', name: '傳統硬拉', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[80, 3], [80, 3], [80, 3]]) },
    ],
  },
  {
    id: 'log_2026_12_14',
    date: '2026-12-14',
    week: 8,
    dayType: 'PUSH A',
    cycleTags: [],
    synced: true,
    note: '',
    exercises: [
      { id: 's20', exerciseId: 'ex_bench', name: '臥推', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[42.5, 5], [42.5, 5], [42.5, 5], [42.5, 5], [42.5, 5]]) },
      { id: 's21', exerciseId: 'ex_squat', name: '深蹲', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[55, 6], [55, 6], [55, 6], [55, 6], [55, 6]]) },
      { id: 's22', exerciseId: 'ex_ohp', name: '實力推', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[20, 8], [20, 8], [20, 8], [20, 8]]) },
    ],
  },
  {
    id: 'log_2026_12_15',
    date: '2026-12-15',
    week: 8,
    dayType: 'PULL A',
    cycleTags: [],
    synced: true,
    note: '',
    exercises: [
      { id: 's23', exerciseId: 'ex_row_sup', name: '反握划船', category: 'main', isBodyweight: false, restSec: 150, sets: mkSets([[57.5, 8], [57.5, 8], [57.5, 8], [57.5, 8], [57.5, 8]]) },
      { id: 's24', exerciseId: 'ex_pullup_neu', name: '對握引體', category: 'variant', isBodyweight: true, restSec: 180, sets: mkSets([[0, 6], [0, 6], [0, 6], [0, 6], [0, 7]]) },
      { id: 's25', exerciseId: 'ex_rdl', name: 'RDL', category: 'variant', isBodyweight: false, restSec: 180, sets: mkSets([[67.5, 8], [67.5, 8], [67.5, 8]]) },
    ],
  },
  {
    id: 'log_2026_12_17',
    date: '2026-12-17',
    week: 8,
    dayType: 'PUSH B',
    cycleTags: [],
    synced: true,
    note: '',
    exercises: [
      { id: 's26', exerciseId: 'ex_cgbp', name: '窄推', category: 'variant', isBodyweight: false, restSec: 180, sets: mkSets([[42.5, 5], [42.5, 5], [42.5, 5], [42.5, 5], [42.5, 5]]) },
      { id: 's27', exerciseId: 'ex_pause_sq', name: '暫停深蹲', category: 'variant', isBodyweight: false, restSec: 180, sets: mkSets([[55, 6], [55, 6], [55, 6], [55, 6], [55, 6], [55, 6]]) },
      { id: 's28', exerciseId: 'ex_ohp', name: '實力推', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[22.5, 6], [22.5, 6], [22.5, 6], [22.5, 6]]) },
    ],
  },
  {
    id: 'log_2026_12_18',
    date: '2026-12-18',
    week: 8,
    dayType: 'PULL B',
    cycleTags: [],
    synced: true,
    note: '',
    exercises: [
      { id: 's29', exerciseId: 'ex_pullup_pro', name: '正握引體', category: 'main', isBodyweight: true, restSec: 180, sets: mkSets([[0, 7], [0, 7], [0, 7], [0, 7], [0, 6]]) },
      { id: 's30', exerciseId: 'ex_row_pro', name: '正握划船', category: 'variant', isBodyweight: false, restSec: 150, sets: mkSets([[52.5, 8], [52.5, 8], [52.5, 8], [52.5, 8], [52.5, 8]]) },
      { id: 's31', exerciseId: 'ex_deadlift', name: '傳統硬拉', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[75, 5], [75, 5], [75, 5]]) },
    ],
  },
  {
    id: 'log_2026_12_21',
    date: '2026-12-21',
    week: 9,
    dayType: 'PUSH A',
    cycleTags: [],
    synced: true,
    note: '',
    exercises: [
      { id: 's32', exerciseId: 'ex_bench', name: '臥推', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[45, 5], [45, 5], [45, 5], [45, 5], [45, 4], [40, 7]]) },
      { id: 's33', exerciseId: 'ex_squat', name: '深蹲', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[57.5, 6], [57.5, 6], [57.5, 6], [57.5, 6], [57.5, 6], [57.5, 6]]) },
      { id: 's34', exerciseId: 'ex_ohp', name: '實力推', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[22.5, 6], [22.5, 6], [22.5, 6], [22.5, 6]]) },
    ],
  },
  {
    id: 'log_2026_12_22',
    date: '2026-12-22',
    week: 9,
    dayType: 'PULL A',
    cycleTags: [],
    synced: true,
    note: '',
    exercises: [
      { id: 's35', exerciseId: 'ex_row_sup', name: '反握划船', category: 'main', isBodyweight: false, restSec: 150, sets: mkSets([[60, 8], [60, 8], [60, 8], [60, 8], [60, 8]]) },
      { id: 's36', exerciseId: 'ex_pullup_neu', name: '對握引體', category: 'variant', isBodyweight: true, restSec: 180, sets: mkSets([[0, 5], [0, 5], [0, 5], [0, 5], [0, 5]]) },
    ],
  },
  {
    id: 'log_2026_12_24_push',
    date: '2026-12-24',
    week: 9,
    dayType: 'PUSH B',
    cycleTags: [],
    synced: true,
    note: '',
    exercises: [
      { id: 's37', exerciseId: 'ex_cgbp', name: '窄推', category: 'variant', isBodyweight: false, restSec: 180, sets: mkSets([[45, 5], [45, 5], [45, 5], [45, 5], [45, 5], [40, 8]]) },
      { id: 's38', exerciseId: 'ex_pause_sq', name: '暫停深蹲', category: 'variant', isBodyweight: false, restSec: 180, sets: mkSets([[57.5, 6], [57.5, 6], [57.5, 6], [57.5, 6], [57.5, 6], [57.5, 6]]) },
      { id: 's39', exerciseId: 'ex_ohp', name: '實力推', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[22.5, 6], [22.5, 6], [22.5, 6]]) },
      { id: 's40', exerciseId: 'ex_row_pro', name: '正握划船', category: 'variant', isBodyweight: false, restSec: 150, sets: mkSets([[52.5, 8], [50, 8], [50, 8]]) },
    ],
  },
  {
    id: 'log_2026_12_28',
    date: '2026-12-28',
    week: 10,
    dayType: 'PUSH A',
    cycleTags: [{ lift: 'SQ', phase: 'volume', code: 'SQ4' }],
    synced: true,
    note: '',
    exercises: [
      { id: 's41', exerciseId: 'ex_bench', name: '臥推', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[47.5, 5], [47.5, 5], [47.5, 4], [45, 5], [45, 5]]) },
      { id: 's42', exerciseId: 'ex_squat', name: '深蹲', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[60, 6], [60, 6], [60, 6], [60, 6], [60, 6], [60, 6]]) },
      { id: 's43', exerciseId: 'ex_ohp', name: '實力推', category: 'main', isBodyweight: false, restSec: 180, sets: mkSets([[22.5, 7], [22.5, 7], [22.5, 7], [22.5, 7]]) },
    ],
  },
];

// Flexible PAY entries matching DEC PAY (dynamic items with type: 購物 / 繳費 / 其他 + note)
export const INITIAL_PAY_ENTRIES = [
  {
    id: 'pay_2026_12_20',
    date: '2026-12-20',
    breakfast: 0,
    lunch: 99,
    dinner: 99,
    items: [{ type: '購物', amount: 384, note: '全聯' }],
  },
  {
    id: 'pay_2026_12_19',
    date: '2026-12-19',
    breakfast: 0,
    lunch: 250,
    dinner: 0,
    items: [],
  },
  {
    id: 'pay_2026_12_18',
    date: '2026-12-18',
    breakfast: 0,
    lunch: 105,
    dinner: 70,
    items: [],
  },
  {
    id: 'pay_2026_12_16',
    date: '2026-12-16',
    breakfast: 0,
    lunch: 105,
    dinner: 99,
    items: [{ type: '購物', amount: 387, note: '全聯' }],
  },
  {
    id: 'pay_2026_12_12',
    date: '2026-12-12',
    breakfast: 0,
    lunch: 250,
    dinner: 0,
    items: [
      { type: '購物', amount: 4346, note: '好市多' },
      { type: '購物', amount: 80, note: '加油' },
      { type: '購物', amount: 350, note: '全聯' },
    ],
  },
  {
    id: 'pay_2026_12_08',
    date: '2026-12-08',
    breakfast: 0,
    lunch: 105,
    dinner: 85,
    items: [{ type: '購物', amount: 350, note: '機油、齒輪油' }],
  },
];

export const INITIAL_SETTINGS = {
  plateStep: 2.5,
  currentWeek: 10,
  bodyWeight: 57.5,
  waistCm: 72.0,
  wristCm: 14.7,
  spreadsheetId: '11BL2etBZADsDvXU2HZIiL7fJqLU7Fcv69_Kfz5LVbRg',
  spreadsheetName: 'Synchronous Training Status',
  gasWebAppUrl: '',
  tabNamingFormat: 'YYMMM',
  autoStartRestOnCheck: false,
  enableSound: true,
  enableVibrate: true,
};
