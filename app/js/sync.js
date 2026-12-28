/**
 * Google Sheets Sync & Export Adapter
 *
 * Writes rows matching DEC FIT's exact column schema:
 *   週次 | 日期 | 訓練日 | 項目 | 第1組 | 第2組 | ... | 第8組
 *   Each set cell uses "重量,次數" (e.g. "47.5,5") or "次數." for bodyweight (e.g. "5.").
 * Supports optional filtering of auxiliary lifts via settings.syncIncludeAux.
 */

const MONTH_ABBR = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export function getMonthlyTabName(dateStr, suffix = 'FIT', includeYear = true) {
  const parts = (dateStr || '').split('-');
  const year = Number(parts[0]) || new Date().getFullYear();
  const monthIdx = Math.max(0, Math.min(11, (Number(parts[1]) || 1) - 1));
  const yy = String(year).slice(-2);
  const mmm = MONTH_ABBR[monthIdx];
  return includeYear ? `${yy}${mmm} ${suffix}` : `${mmm} ${suffix}`;
}

export function formatSetCell(set, isBodyweight) {
  if (!set || (!set.reps && !set.weight)) return '';
  if (isBodyweight || !set.weight) {
    return `${set.reps}.`;
  }
  return `${set.weight},${set.reps}`;
}

export function sessionToSheetRows(session, includeAux = true) {
  const dateFormatted = (session.date || '').replaceAll('-', '/');
  const tagSuffix =
    session.cycleTags && session.cycleTags.length > 0
      ? ` [${session.cycleTags.map((t) => t.code).join(' ')}]`
      : '';

  const list = includeAux
    ? session.exercises
    : session.exercises.filter((ex) => ex.category !== 'aux');

  const finalList = list.length > 0 ? list : session.exercises;

  return finalList.map((ex, idx) => {
    const setsCols = [];
    for (let i = 0; i < 8; i++) {
      const st = ex.sets[i];
      setsCols.push(st ? formatSetCell(st, ex.isBodyweight) : '');
    }
    return [
      idx === 0 ? String(session.week || '') : '',
      idx === 0 ? dateFormatted : '',
      idx === 0 ? `${session.dayType}${tagSuffix}` : '',
      ex.name,
      ...setsCols,
    ];
  });
}

export function sessionToTSV(session, includeAux = true) {
  return sessionToSheetRows(session, includeAux)
    .map((row) => row.join('\t'))
    .join('\n');
}

export async function syncSessionToGAS(webAppUrl, session, settings) {
  if (!webAppUrl || !webAppUrl.trim()) {
    throw new Error('尚未設定 Apps Script 網址');
  }

  const targetTab = getMonthlyTabName(
    session.date,
    'FIT',
    settings.tabNamingFormat !== 'MMM'
  );

  const includeAux = settings.syncIncludeAux !== false;

  const payload = {
    action: 'syncWorkout',
    spreadsheetId: settings.spreadsheetId,
    targetTab,
    templateTab: 'FIT TEMPLATE',
    session: {
      id: session.id,
      date: session.date,
      week: session.week,
      dayType: session.dayType,
      cycleTags: (session.cycleTags || []).map((t) => t.code),
      rows: sessionToSheetRows(session, includeAux),
    },
  };

  const res = await fetch(webAppUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`同步失敗 (HTTP ${res.status})`);
  }

  const data = await res.json().catch(() => ({ ok: true }));
  if (data.error) throw new Error(data.error);
  return { ...data, targetTab };
}

export async function syncPayToGAS(webAppUrl, entry, settings) {
  if (!webAppUrl || !webAppUrl.trim()) {
    throw new Error('尚未設定 Apps Script 網址');
  }

  const targetTab = getMonthlyTabName(
    entry.date,
    'PAY',
    settings.tabNamingFormat !== 'MMM'
  );

  const payload = {
    action: 'syncPay',
    spreadsheetId: settings.spreadsheetId,
    targetTab,
    templateTab: 'PAY TEMPLATE',
    entry,
  };

  const res = await fetch(webAppUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`記帳同步失敗 (HTTP ${res.status})`);
  }
  const data = await res.json().catch(() => ({ ok: true }));
  if (data.error) throw new Error(data.error);
  return { ...data, targetTab };
}
