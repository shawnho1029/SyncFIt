/**
 * Peng-ge (鵬哥) Fully Decoupled Per-Stage & Per-Day Dynamic Rule Engine
 *
 * - Each stage owns its own auxiliary list (`aux`) OR per-training-day auxiliary lists
 *   (`splitByDay: true`, `dayAux: { 'PUSH A': [...], 'PUSH B': [...] }`).
 * - Completely decoupled from default menus and the exercise library.
 * - When BP=none & SQ=none: default template is used untouched.
 * - When a stage is active: updates matching main/variant sets×reps, removes any
 *   plan-managed aux not in this stage/day, and updates or auto-injects the stage/day's aux list.
 */

export const DEFAULT_PENGGE_RULES = {
  BP: {
    label: '臥推 (BP)',
    mainExerciseId: 'ex_bench',
    variantExerciseId: 'ex_cgbp',
    volume: [
      {
        id: 'BP1',
        code: 'BP1',
        mainSets: 3,
        mainReps: 8,
        splitByDay: false,
        aux: [
          { exerciseId: 'ex_inc_bench', sets: 3 },
          { exerciseId: 'ex_fly', sets: 3 },
        ],
        dayAux: {},
      },
      {
        id: 'BP2',
        code: 'BP2',
        mainSets: 4,
        mainReps: 8,
        splitByDay: false,
        aux: [
          { exerciseId: 'ex_inc_bench', sets: 3 },
          { exerciseId: 'ex_fly', sets: 3 },
        ],
        dayAux: {},
      },
      {
        id: 'BP3',
        code: 'BP3',
        mainSets: 5,
        mainReps: 8,
        splitByDay: false,
        aux: [
          { exerciseId: 'ex_inc_bench', sets: 2 },
          { exerciseId: 'ex_fly', sets: 2 },
        ],
        dayAux: {},
      },
      {
        id: 'BP4',
        code: 'BP4',
        mainSets: 6,
        mainReps: 8,
        splitByDay: false,
        aux: [
          { exerciseId: 'ex_inc_bench', sets: 2 },
          { exerciseId: 'ex_fly', sets: 2 },
        ],
        dayAux: {},
      },
      {
        id: 'BP5',
        code: 'BP5',
        mainSets: 7,
        mainReps: 8,
        splitByDay: false,
        aux: [{ exerciseId: 'ex_fly', sets: 2 }],
        dayAux: {},
      },
      {
        id: 'BP6',
        code: 'BP6',
        mainSets: 8,
        mainReps: 8,
        splitByDay: false,
        aux: [{ exerciseId: 'ex_fly', sets: 2 }],
        dayAux: {},
      },
    ],
    peaking: [
      {
        id: 'BP-T5',
        code: 'BP轉5×5',
        mainSets: 5,
        mainReps: 5,
        splitByDay: true,
        aux: [{ exerciseId: 'ex_inc_bench', sets: 3 }],
        dayAux: {
          'PUSH A': [{ exerciseId: 'ex_inc_bench', sets: 3 }],
          'PUSH B': [{ exerciseId: 'ex_fly', sets: 3 }],
        },
      },
      {
        id: 'BP-T4',
        code: 'BP轉4×4',
        mainSets: 4,
        mainReps: 4,
        splitByDay: true,
        aux: [{ exerciseId: 'ex_inc_bench', sets: 3 }],
        dayAux: {
          'PUSH A': [{ exerciseId: 'ex_inc_bench', sets: 3 }],
          'PUSH B': [{ exerciseId: 'ex_fly', sets: 3 }],
        },
      },
      {
        id: 'BP-T3',
        code: 'BP轉3×3',
        mainSets: 3,
        mainReps: 3,
        splitByDay: false,
        aux: [
          { exerciseId: 'ex_inc_bench', sets: 3 },
          { exerciseId: 'ex_fly', sets: 3 },
        ],
        dayAux: {},
      },
      {
        id: 'BP-T2',
        code: 'BP轉2×2',
        mainSets: 2,
        mainReps: 2,
        splitByDay: false,
        aux: [
          { exerciseId: 'ex_inc_bench', sets: 3 },
          { exerciseId: 'ex_fly', sets: 3 },
        ],
        dayAux: {},
      },
      {
        id: 'BP-PR',
        code: 'BP-PR',
        mainSets: 1,
        mainReps: 1,
        splitByDay: false,
        aux: [
          { exerciseId: 'ex_inc_bench', sets: 4 },
          { exerciseId: 'ex_fly', sets: 4 },
        ],
        dayAux: {},
      },
    ],
  },
  SQ: {
    label: '深蹲 (SQ)',
    mainExerciseId: 'ex_squat',
    variantExerciseId: 'ex_pause_sq',
    volume: [
      {
        id: 'SQ1',
        code: 'SQ1',
        mainSets: 3,
        mainReps: 6,
        splitByDay: false,
        aux: [
          { exerciseId: 'ex_bulgarian', sets: 2 },
          { exerciseId: 'ex_leg_ext', sets: 2 },
        ],
        dayAux: {},
      },
      {
        id: 'SQ2',
        code: 'SQ2',
        mainSets: 4,
        mainReps: 6,
        splitByDay: false,
        aux: [
          { exerciseId: 'ex_bulgarian', sets: 2 },
          { exerciseId: 'ex_leg_ext', sets: 2 },
        ],
        dayAux: {},
      },
      {
        id: 'SQ3',
        code: 'SQ3',
        mainSets: 5,
        mainReps: 6,
        splitByDay: false,
        aux: [{ exerciseId: 'ex_leg_ext', sets: 2 }],
        dayAux: {},
      },
      {
        id: 'SQ4',
        code: 'SQ4',
        mainSets: 6,
        mainReps: 6,
        splitByDay: false,
        aux: [],
        dayAux: {},
      },
    ],
    peaking: [
      {
        id: 'SQ-T5',
        code: 'SQ轉5×5',
        mainSets: 5,
        mainReps: 5,
        splitByDay: false,
        aux: [{ exerciseId: 'ex_leg_ext', sets: 3 }],
        dayAux: {},
      },
      {
        id: 'SQ-T4',
        code: 'SQ轉4×4',
        mainSets: 4,
        mainReps: 4,
        splitByDay: false,
        aux: [{ exerciseId: 'ex_leg_ext', sets: 3 }],
        dayAux: {},
      },
      {
        id: 'SQ-T3',
        code: 'SQ轉3×3',
        mainSets: 3,
        mainReps: 3,
        splitByDay: false,
        aux: [
          { exerciseId: 'ex_bulgarian', sets: 2 },
          { exerciseId: 'ex_leg_ext', sets: 2 },
        ],
        dayAux: {},
      },
      {
        id: 'SQ-T2',
        code: 'SQ轉2×2',
        mainSets: 2,
        mainReps: 2,
        splitByDay: false,
        aux: [
          { exerciseId: 'ex_bulgarian', sets: 2 },
          { exerciseId: 'ex_leg_ext', sets: 2 },
        ],
        dayAux: {},
      },
      {
        id: 'SQ-PR',
        code: 'SQ-PR',
        mainSets: 1,
        mainReps: 1,
        splitByDay: false,
        aux: [
          { exerciseId: 'ex_bulgarian', sets: 3 },
          { exerciseId: 'ex_leg_ext', sets: 3 },
        ],
        dayAux: {},
      },
    ],
  },
};

export function findRule(rules, lift, phase, stageId) {
  if (!lift || !phase || !stageId || phase === 'none') return null;
  const list = rules?.[lift]?.[phase] || [];
  return list.find((item) => item.id === stageId || item.code === stageId) || null;
}

export function getStageAuxForDay(stageRule, dayId) {
  if (!stageRule) return [];
  if (stageRule.splitByDay && stageRule.dayAux) {
    if (Array.isArray(stageRule.dayAux[dayId])) {
      return stageRule.dayAux[dayId];
    }
  }
  return Array.isArray(stageRule.aux) ? stageRule.aux : [];
}

function collectManagedAuxIds(liftConfig) {
  const ids = new Set();
  for (const phase of ['volume', 'peaking']) {
    for (const st of liftConfig?.[phase] || []) {
      for (const a of st.aux || []) {
        if (a.exerciseId) ids.add(a.exerciseId);
      }
      for (const dayList of Object.values(st.dayAux || {})) {
        for (const a of dayList || []) {
          if (a.exerciseId) ids.add(a.exerciseId);
        }
      }
    }
  }
  return ids;
}

function makeSessionExercise(lib, setsCount, repsCount, restSec, ruleNote = '', workingWeight = 0) {
  const weight = lib.isBodyweight ? 0 : (Number(workingWeight) || 0);
  return {
    id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    exerciseId: lib.id,
    name: lib.name,
    category: lib.category,
    isBodyweight: !!lib.isBodyweight,
    restSec: Number(restSec) || Number(lib.defaultRestSec) || 120,
    targetSets: setsCount,
    targetReps: repsCount,
    ruleNote,
    sets: Array.from({ length: setsCount }, () => ({
      weight,
      reps: repsCount,
      done: false,
    })),
  };
}

function applyLiftRule(builtList, liftConfig, phase, stageRule, dayId, exercisesById, planWeightsByExId = {}) {
  if (!liftConfig || !stageRule) return builtList;

  // 1. Update matching main or variant exercise if present in this training day
  for (let i = 0; i < builtList.length; i++) {
    const item = builtList[i];
    if (liftConfig.mainExerciseId && item.exerciseId === liftConfig.mainExerciseId) {
      const lib = exercisesById[item.exerciseId];
      if (lib) {
        const w = item.sets?.[0]?.weight ?? planWeightsByExId[item.exerciseId] ?? 0;
        builtList[i] = makeSessionExercise(
          lib,
          stageRule.mainSets,
          stageRule.mainReps,
          item.restSec,
          stageRule.code,
          w
        );
      }
    } else if (liftConfig.variantExerciseId && item.exerciseId === liftConfig.variantExerciseId) {
      const lib = exercisesById[item.exerciseId];
      if (lib) {
        const sets = phase === 'peaking' ? 5 : stageRule.mainSets;
        const reps = phase === 'peaking' ? 5 : stageRule.mainReps;
        const w = item.sets?.[0]?.weight ?? planWeightsByExId[item.exerciseId] ?? 0;
        builtList[i] = makeSessionExercise(lib, sets, reps, item.restSec, stageRule.code, w);
      }
    }
  }

  // 2. Resolve this stage's auxiliaries for the active training day
  const targetAux = getStageAuxForDay(stageRule, dayId).filter(
    (a) => a && a.exerciseId && Number(a.sets) > 0
  );
  const wantedIds = new Set(targetAux.map((a) => a.exerciseId));
  const managedAuxIds = collectManagedAuxIds(liftConfig);

  // Remove any plan-managed auxiliaries that were in the default menu but are NOT wanted for this stage/day
  for (let i = builtList.length - 1; i >= 0; i--) {
    const exId = builtList[i].exerciseId;
    if (managedAuxIds.has(exId) && !wantedIds.has(exId)) {
      builtList.splice(i, 1);
    }
  }

  function findInsertPos() {
    let pos = 0;
    for (let i = 0; i < builtList.length; i++) {
      if (
        builtList[i].category === 'main' ||
        builtList[i].category === 'variant' ||
        builtList[i].ruleNote
      ) {
        pos = i + 1;
      }
    }
    return pos;
  }

  // Update existing or auto-inject wanted auxiliaries
  for (const spec of targetAux) {
    const lib = exercisesById[spec.exerciseId];
    if (!lib) continue;
    const setsCount = Math.max(1, Number(spec.sets) || 1);
    const existingIdx = builtList.findIndex((x) => x.exerciseId === spec.exerciseId);
    const tag = `${stageRule.code} 輔`;

    if (existingIdx >= 0) {
      const prev = builtList[existingIdx];
      const w = prev.sets?.[0]?.weight ?? planWeightsByExId[spec.exerciseId] ?? 0;
      builtList[existingIdx] = makeSessionExercise(
        lib,
        setsCount,
        prev.targetReps || lib.defaultReps || 10,
        prev.restSec || lib.defaultRestSec || 90,
        tag,
        w
      );
    } else {
      const injected = makeSessionExercise(
        lib,
        setsCount,
        lib.defaultReps || 10,
        lib.defaultRestSec || 90,
        tag,
        planWeightsByExId[spec.exerciseId] || 0
      );
      builtList.splice(findInsertPos(), 0, injected);
    }
  }

  return builtList;
}

export function buildWorkoutFromTemplate(
  template,
  exercisesById,
  rules,
  cycleSelection,
  planWeightsByExId = {}
) {
  let built = [];
  for (const item of template?.items || []) {
    const lib =
      exercisesById[item.exerciseId] ||
      (item.name
        ? {
            id: item.exerciseId,
            name: item.name,
            category: item.category || 'aux',
            isBodyweight: !!item.isBodyweight,
            defaultSets: Number(item.sets) || 3,
            defaultReps: Number(item.reps) || 8,
            defaultRestSec: Number(item.restSec) || 120,
          }
        : null);
    if (!lib) continue;
    const weight =
      item.workingWeight !== undefined && item.workingWeight !== null && item.workingWeight !== ''
        ? Number(item.workingWeight) || 0
        : Number(planWeightsByExId[item.exerciseId]) || 0;
    built.push(
      makeSessionExercise(
        lib,
        Number(item.sets) || Number(lib.defaultSets) || 3,
        Number(item.reps) || Number(lib.defaultReps) || 8,
        item.restSec || lib.defaultRestSec || 120,
        '',
        weight
      )
    );
  }

  const bpRule = findRule(rules, 'BP', cycleSelection?.bpPhase, cycleSelection?.bpStageId);
  const sqRule = findRule(rules, 'SQ', cycleSelection?.sqPhase, cycleSelection?.sqStageId);

  if (bpRule) {
    built = applyLiftRule(
      built,
      rules.BP,
      cycleSelection.bpPhase,
      bpRule,
      template.id,
      exercisesById,
      planWeightsByExId
    );
  }
  if (sqRule) {
    built = applyLiftRule(
      built,
      rules.SQ,
      cycleSelection.sqPhase,
      sqRule,
      template.id,
      exercisesById,
      planWeightsByExId
    );
  }

  return built;
}

export function getCycleTags(rules, cycleSelection) {
  const tags = [];
  const bp = findRule(rules, 'BP', cycleSelection?.bpPhase, cycleSelection?.bpStageId);
  const sq = findRule(rules, 'SQ', cycleSelection?.sqPhase, cycleSelection?.sqStageId);
  if (bp) tags.push({ lift: 'BP', phase: cycleSelection.bpPhase, code: bp.code });
  if (sq) tags.push({ lift: 'SQ', phase: cycleSelection.sqPhase, code: sq.code });
  return tags;
}
