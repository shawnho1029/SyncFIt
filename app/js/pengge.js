/**
 * Peng-ge (鵬哥) Progression & Dynamic Auxiliary Rule Engine (Streamlined)
 *
 * - BP 容量期: BP1..BP6 (3×8 → 8×8)
 * - SQ 容量期: SQ1..SQ4 (3×6 → 6×6)
 * - 轉化期: 5×5 → 4×4 → 3×3 → 2×2 → PR
 * - Dynamic aux scaling for Aux1 (heavier) and Aux2 (lighter)
 */

export const DEFAULT_PENGGE_RULES = {
  BP: {
    label: '臥推 (BP)',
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

export function buildWorkoutFromTemplate(template, exercisesById, rules, cycleSelection) {
  const bpPhase = cycleSelection?.bpPhase;
  const sqPhase = cycleSelection?.sqPhase;
  const bpRule = findRule(rules, 'BP', bpPhase, cycleSelection?.bpStageId);
  const sqRule = findRule(rules, 'SQ', sqPhase, cycleSelection?.sqStageId);

  const built = [];

  for (const item of template.items) {
    const lib = exercisesById[item.exerciseId];
    if (!lib) continue;

    let targetSets = Number(item.sets) || Number(lib.defaultSets) || 3;
    let targetReps = Number(item.reps) || Number(lib.defaultReps) || 8;
    const weight = lib.isBodyweight ? 0 : (Number(lib.workingWeight) || 0);
    let ruleNote = '';

    const bind = item.bindRule || 'none';
    if (bpRule && bind.startsWith('bp_')) {
      if (bind === 'bp_main') {
        targetSets = bpRule.mainSets;
        targetReps = bpRule.mainReps;
        ruleNote = bpRule.code;
      } else if (bind === 'bp_variant') {
        targetSets = bpPhase === 'peaking' ? 5 : bpRule.mainSets;
        targetReps = bpPhase === 'peaking' ? 5 : bpRule.mainReps;
        ruleNote = bpRule.code;
      } else if (bind === 'bp_aux1') {
        targetSets = bpRule.aux1Sets;
        ruleNote = `${bpRule.code} 輔1`;
      } else if (bind === 'bp_aux2') {
        targetSets = bpRule.aux2Sets;
        ruleNote = `${bpRule.code} 輔2`;
      }
    }

    if (sqRule && bind.startsWith('sq_')) {
      if (bind === 'sq_main') {
        targetSets = sqRule.mainSets;
        targetReps = sqRule.mainReps;
        ruleNote = sqRule.code;
      } else if (bind === 'sq_variant') {
        targetSets = sqPhase === 'peaking' ? 5 : sqRule.mainSets;
        targetReps = sqPhase === 'peaking' ? 5 : sqRule.mainReps;
        ruleNote = sqRule.code;
      } else if (bind === 'sq_aux1') {
        targetSets = sqRule.aux1Sets;
        ruleNote = `${sqRule.code} 輔1`;
      } else if (bind === 'sq_aux2') {
        targetSets = sqRule.aux2Sets;
        ruleNote = `${sqRule.code} 輔2`;
      }
    }

    if (targetSets <= 0) continue;

    const setsArray = Array.from({ length: targetSets }, () => ({
      weight,
      reps: targetReps,
      done: false,
    }));

    built.push({
      id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      exerciseId: lib.id,
      name: lib.name,
      category: lib.category,
      isBodyweight: !!lib.isBodyweight,
      restSec: Number(item.restSec) || Number(lib.defaultRestSec) || 120,
      targetSets,
      targetReps,
      bindRule: bind,
      ruleNote,
      sets: setsArray,
    });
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
