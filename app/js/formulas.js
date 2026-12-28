/**
 * 1RM Estimation & Warm-up Calculation (RTS / RIR Non-Linear Multi-Set Model)
 */

export const BASE_REP_PERCENT = {
  1: 1.000,
  2: 0.955,
  3: 0.922,
  4: 0.892,
  5: 0.863,
  6: 0.837,
  7: 0.811,
  8: 0.786,
  9: 0.762,
  10: 0.739,
  11: 0.717,
  12: 0.696,
};

// Non-linear straight-set fatigue drop (percentage points of 1RM)
export const RTS_SET_FATIGUE = {
  1: 0.000,
  2: 0.022,
  3: 0.040,
  4: 0.054,
  5: 0.066,
  6: 0.076,
  7: 0.085,
  8: 0.092,
};

export function roundToPlate(weight, plateStep = 2.5) {
  if (!weight || Number.isNaN(weight) || weight <= 0) return 0;
  return Math.round(weight / plateStep) * plateStep;
}

export function getSingleSetPercent(reps) {
  const r = Math.max(1, Math.round(Number(reps) || 1));
  if (r <= 12) return BASE_REP_PERCENT[r];
  return 1 / (1 + r / 30);
}

export function getMultiSetPercent(sets, reps) {
  const s = Math.max(1, Math.round(Number(sets) || 1));
  const base = getSingleSetPercent(reps);
  const drop =
    s <= 8
      ? RTS_SET_FATIGUE[s]
      : RTS_SET_FATIGUE[8] + (s - 8) * 0.006;
  return Math.max(0.52, base - drop);
}

export function calculateMetrics(weight, sets, reps, plateStep = 2.5) {
  const w = Number(weight) || 0;
  const s = Math.max(1, Number(sets) || 1);
  const r = Math.max(1, Number(reps) || 1);

  const singlePct = getSingleSetPercent(r);
  const multiPct = getMultiSetPercent(s, r);

  if (w <= 0) {
    return {
      singlePct,
      multiPct,
      e1rm: null,
      warmups: [],
    };
  }

  const e1rm = Math.round((w / multiPct) * 10) / 10;

  return {
    singlePct,
    multiPct,
    e1rm,
    warmups: [
      { label: '熱身1', pct: '50%×5', weight: roundToPlate(e1rm * 0.5, plateStep), reps: 5 },
      { label: '熱身2', pct: '80%×3', weight: roundToPlate(e1rm * 0.8, plateStep), reps: 3 },
      { label: '熱身3', pct: '90%×1', weight: roundToPlate(e1rm * 0.9, plateStep), reps: 1 },
    ],
  };
}

export function formatPct(val) {
  return `${(val * 100).toFixed(1)}%`;
}

export function formatKg(val) {
  if (val === null || val === undefined || val === '') return '—';
  const num = Number(val);
  if (Number.isNaN(num)) return '—';
  return Number.isInteger(num) ? `${num}` : num.toFixed(1);
}
