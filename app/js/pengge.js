/**
 * Peng-ge (鵬哥) Decoupled Dynamic Rule Engine
 *
 * Completely decoupled from training-day templates and the exercise library:
 * - Each lift plan (BP / SQ) defines its own mainExerciseId, variantExerciseId,
 *   aux1ExerciseId, and aux2ExerciseId directly inside the Dynamic Rules panel.
 * - When BP = none & SQ = none: returns the pure default template untouched.
 * - When a BP or SQ stage is selected (regardless of PUSH A or PUSH B):
 *   1. Updates matching main/variant lift sets×reps automatically.
 *   2. Injects or updates aux1 & aux2 with the stage's aux1Sets / aux2Sets
 *      (even if those auxiliaries are NOT in the default template), or removes them if 0.
 */

export const DEFAULT_PENGGE_RULES = {
  BP: {
    label: '臥推 (BP)',
    mainExerciseId: 'ex_bench',
    variantExerciseId: 'ex_cgbp',
    aux1ExerciseId: 'ex_inc_bench',
    aux2ExerciseId: 'ex_fly',
    volume: [
      { id: 'BP1', code: 'BP1', mainSets: 3, mainReps: 8, aux1Sets: 3, aux2Sets: 3 },
      { id: 'BP2', code: 'BP2', mainSets: 4, mainReps: 8, aux1Sets: 3, aux2Sets: 3 },
      { id: 'BP3', code: 'BP3', mainSets: 5, mainReps: 8, aux1Sets: 2, aux2Sets: 2 },
      { id: 'BP4', code: 'BP4', mainSets: 6, mainReps: 8, aux1Sets: 2, aux2Sets: 2 },
      { id: 'BP5', code: 'BP5', mainSets: 7, mainReps: 8, aux1Sets: 0, aux2Sets: 2 },
      { id: 'BP6', code: 'BP6', mainSets: 8, mainReps: 8, aux1Sets: 0, aux2Sets: 1 },
    ],
    peaking: [
      { id: 'BP-T5', code: 'BP轉5×5', mainSets: 5, mainReps: 5, aux1Sets: 3, aux2Sets: 3 },
      { id: 'BP-T4', code: 'BP轉4×4', mainSets: 4, mainReps: 4, aux1Sets: 3, aux2Sets: 2 },
      { id: 'BP-T3', code: 'BP轉3×3', mainSets: 3, mainReps: 3, aux1Sets: 2, aux2Sets: 2 },
      { id: 'BP-T2', code: 'BP轉2×2', mainSets: 2, mainReps: 2, aux1Sets: 0, aux2Sets: 2 },
      { id: 'BP-PR', code: 'BP-PR', mainSets: 1, mainReps: 1, aux1Sets: 4, aux2Sets: 4 },
    ],
  },
  SQ: {
    label: '深蹲 (SQ)',
    mainExerciseId: 'ex_squat',
    variantExerciseId: 'ex_pause_sq',
    aux1ExerciseId: 'ex_bulgarian',
    aux2ExerciseId: 'ex_leg_ext',
    volume: [
      { id: 'SQ1', code: 'SQ1', mainSets: 3, mainReps: 6, aux1Sets: 2, aux2Sets: 2 },
      { id: 'SQ2', code: 'SQ2', mainSets: 4, mainReps: 6, aux1Sets: 2, aux2Sets: 2 },
      { id: 'SQ3', code: 'SQ3', mainSets: 5, mainReps: 6, aux1Sets: 0, aux2Sets: 2 },
      { id: 'SQ4', code: 'SQ4', mainSets: 6, mainReps: 6, aux1Sets: 0, aux2Sets: 0 },
    ],
    peaking: [
      { id: 'SQ-T5', code: 'SQ轉5×5', mainSets: 5, mainReps: 5, aux1Sets: 2, aux2Sets: 2 },
      { id: 'SQ-T4', code: 'SQ轉4×4', mainSets: 4, mainReps: 4, aux1Sets: 2, aux2Sets: 2 },
      { id: 'SQ-T3', code: 'SQ轉3×3', mainSets: 3, mainReps: 3, aux1Sets: 0, aux2Sets: 2 },
      { id: 'SQ-T2', code: 'SQ轉2×2', mainSets: 2, mainReps: 2, aux1Sets: 0, aux2Sets: 0 },
      { id: 'SQ-PR', code: 'SQ-PR', mainSets: 1, mainReps: 1, aux1Sets: 3, aux2Sets: 3 },
    ],
  },
};

export function findRule(rules, lift, phase, stageId) {
  if (!lift || !phase || !stageId || phase === 'none') return null;
  const list = rules?.[lift]?.[phase] || [];
  return list.find((item) => item.id === stageId || item.code === stageId) || null;
}

function makeSessionExercise(lib, setsCount, repsCount, restSec, ruleNote = '') {
  const weight = lib.isBodyweight ? 0 : (Number(lib.workingWeight) || 0);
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

function applyLiftRule(builtList, liftConfig, phase, stageRule, exercisesById) {
  if (!liftConfig || !stageRule) return builtList;

  // 1. Update matching main or variant exercise if present in this training day
  for (let i = 0; i < builtList.length; i++) {
    const item = builtList[i];
    if (liftConfig.mainExerciseId && item.exerciseId === liftConfig.mainExerciseId) {
      const lib = exercisesById[item.exerciseId];
      if (lib) {
        builtList[i] = makeSessionExercise(
          lib,
          stageRule.mainSets,
          stageRule.mainReps,
          item.restSec,
          stageRule.code
        );
      }
    } else if (liftConfig.variantExerciseId && item.exerciseId === liftConfig.variantExerciseId) {
      const lib = exercisesById[item.exerciseId];
      if (lib) {
        const sets = phase === 'peaking' ? 5 : stageRule.mainSets;
        const reps = phase === 'peaking' ? 5 : stageRule.mainReps;
        builtList[i] = makeSessionExercise(lib, sets, reps, item.restSec, stageRule.code);
      }
    }
  }

  // 2. Apply Aux 1 & Aux 2 decoupled from template:
  //    - If sets > 0: update existing entry or auto-inject right after main/variant lifts
  //    - If sets === 0: remove from today's list if it was in the default menu
  const auxSpecs = [
    { exId: liftConfig.aux1ExerciseId, sets: Number(stageRule.aux1Sets) || 0, tag: `${stageRule.code} 輔1` },
    { exId: liftConfig.aux2ExerciseId, sets: Number(stageRule.aux2Sets) || 0, tag: `${stageRule.code} 輔2` },
  ];

  // Track insertion point: right after the last main/variant or already-injected cycle aux
  function findInsertPos() {
    let pos = 0;
    for (let i = 0; i < builtList.length; i++) {
      if (builtList[i].category === 'main' || builtList[i].category === 'variant' || builtList[i].ruleNote) {
        pos = i + 1;
      }
    }
    return pos;
  }

  for (const spec of auxSpecs) {
    if (!spec.exId) continue;
    const existingIdx = builtList.findIndex((x) => x.exerciseId === spec.exId);

    if (spec.sets <= 0) {
      if (existingIdx >= 0) {
        builtList.splice(existingIdx, 1);
      }
      continue;
    }

    const lib = exercisesById[spec.exId];
    if (!lib) continue;

    if (existingIdx >= 0) {
      const prev = builtList[existingIdx];
      builtList[existingIdx] = makeSessionExercise(
        lib,
        spec.sets,
        prev.targetReps || lib.defaultReps || 10,
        prev.restSec || lib.defaultRestSec || 90,
        spec.tag
      );
    } else {
      const injected = makeSessionExercise(
        lib,
        spec.sets,
        lib.defaultReps || 10,
        lib.defaultRestSec || 90,
        spec.tag
      );
      builtList.splice(findInsertPos(), 0, injected);
    }
  }

  return builtList;
}

export function buildWorkoutFromTemplate(template, exercisesById, rules, cycleSelection) {
  // Start cleanly from the decoupled default template
  let built = [];
  for (const item of template.items) {
    const lib = exercisesById[item.exerciseId];
    if (!lib) continue;
    built.push(
      makeSessionExercise(
        lib,
        Number(item.sets) || Number(lib.defaultSets) || 3,
        Number(item.reps) || Number(lib.defaultReps) || 8,
        item.restSec || lib.defaultRestSec || 120,
        ''
      )
    );
  }

  const bpRule = findRule(rules, 'BP', cycleSelection?.bpPhase, cycleSelection?.bpStageId);
  const sqRule = findRule(rules, 'SQ', cycleSelection?.sqPhase, cycleSelection?.sqStageId);

  if (bpRule) {
    built = applyLiftRule(built, rules.BP, cycleSelection.bpPhase, bpRule, exercisesById);
  }
  if (sqRule) {
    built = applyLiftRule(built, rules.SQ, cycleSelection.sqPhase, sqRule, exercisesById);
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
