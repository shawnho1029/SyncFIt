/**
 * Google Sheets Monthly Sync & Export Adapter
 *
 * Syncs an ENTIRE MONTH at a time so:
 *  - Editing any existing day updates it in place (zero duplicates!)
 *  - Variable exercise counts per day (3, 5, 8...) merge cleanly in Google Sheets
 *  - Format per row: 週次 | 日期 | 訓練日 | 項目 | 第1~8組 (重量,次數) | 備註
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
      idx === 0 ? (session.note || '') : '',
    ];
  });
}

export function getMonthSessionsSorted(allSessions, monthPrefix) {
  return allSessions
    .filter((s) => (s.date || '').startsWith(monthPrefix))
    .sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : 0));
}

export function monthSessionsToTSV(sessions, includeAux = true) {
  return sessions
    .flatMap((s) => sessionToSheetRows(s, includeAux))
    .map((row) => row.join('\t'))
    .join('\n');
}

export async function syncFitMonthToGAS(webAppUrl, monthPrefix, allSessions, settings) {
  if (!webAppUrl || !webAppUrl.trim()) {
    throw new Error('尚未設定 Apps Script 網址');
  }

  const targetTab = getMonthlyTabName(
    `${monthPrefix}-01`,
    'FIT',
    settings.tabNamingFormat !== 'MMM'
  );
  const includeAux = settings.syncIncludeAux !== false;
  const monthSessions = getMonthSessionsSorted(allSessions, monthPrefix);

  const payload = {
    action: 'syncFitMonth',
    spreadsheetId: settings.spreadsheetId,
    targetTab,
    sessions: monthSessions.map((s) => ({
      id: s.id,
      date: s.date,
      week: s.week,
      dayType: s.dayType,
      rows: sessionToSheetRows(s, includeAux),
    })),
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
  return { ...data, targetTab, count: monthSessions.length };
}

export async function syncPayMonthToGAS(webAppUrl, monthPrefix, allPayEntries, settings) {
  if (!webAppUrl || !webAppUrl.trim()) {
    throw new Error('尚未設定 Apps Script 網址');
  }

  const targetTab = getMonthlyTabName(
    `${monthPrefix}-01`,
    'PAY',
    settings.tabNamingFormat !== 'MMM'
  );
  const monthEntries = allPayEntries
    .filter((e) => (e.date || '').startsWith(monthPrefix))
    .sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : 0));

  const payload = {
    action: 'syncPayMonth',
    spreadsheetId: settings.spreadsheetId,
    targetTab,
    templateTab: 'PAY TEMPLATE',
    entries: monthEntries,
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
  return { ...data, targetTab, count: monthEntries.length };
}
