/**
 * Google Sheets Two-Way Monthly Sync & Export Adapter
 *
 * - Push UP (App -> Sheet): syncFitMonthToGAS / syncPayMonthToGAS
 * - Pull DOWN (Sheet -> App): pullFitMonthFromGAS / pullPayMonthFromGAS / pullAllFromGAS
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
    return `${set.reps}下`;
  }
  return `${set.weight}×${set.reps}`;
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

async function postToGAS(webAppUrl, payload, errorPrefix = '同步失敗') {
  if (!webAppUrl || !webAppUrl.trim()) {
    throw new Error('尚未設定 Apps Script 網址');
  }

  const res = await fetch(webAppUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`${errorPrefix} (HTTP ${res.status})`);
  }

  const data = await res.json().catch(() => ({ ok: true }));
  if (data.error) {
    if (
      String(data.error).startsWith('Unknown action: syncConfig') ||
      String(data.error).startsWith('Unknown action: pullConfig')
    ) {
      throw new Error('試算表的 Apps Script 尚未更新至 v5（含動作庫／課表同步），請貼上新版 Code.gs 並建立新版本部署');
    }
    if (String(data.error).startsWith('Unknown action: pull')) {
      throw new Error('試算表的 Apps Script 尚未更新至 v4 雙向同步版，請先貼上新版 Code.gs 並建立新版本部署');
    }
    throw new Error(data.error);
  }
  return data;
}

export async function syncFitMonthToGAS(webAppUrl, monthPrefix, allSessions, settings) {
  if (settings.readOnlyMode) {
    throw new Error('目前為唯讀模式，無法上傳寫入試算表');
  }
  const targetTab = getMonthlyTabName(
    `${monthPrefix}-01`,
    'FIT',
    settings.tabNamingFormat !== 'MMM'
  );
  const includeAux = settings.syncIncludeAux !== false;
  const monthSessions = getMonthSessionsSorted(allSessions, monthPrefix);

  const data = await postToGAS(
    webAppUrl,
    {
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
    },
    '同步失敗'
  );
  return { ...data, targetTab, count: monthSessions.length };
}

export async function syncPayMonthToGAS(webAppUrl, monthPrefix, allPayEntries, settings) {
  if (settings.readOnlyMode) {
    throw new Error('目前為唯讀模式，無法上傳寫入試算表');
  }
  const targetTab = getMonthlyTabName(
    `${monthPrefix}-01`,
    'PAY',
    settings.tabNamingFormat !== 'MMM'
  );
  const monthEntries = allPayEntries
    .filter((e) => (e.date || '').startsWith(monthPrefix))
    .sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : 0));

  const data = await postToGAS(
    webAppUrl,
    {
      action: 'syncPayMonth',
      spreadsheetId: settings.spreadsheetId,
      targetTab,
      templateTab: 'PAY TEMPLATE',
      entries: monthEntries,
    },
    '記帳同步失敗'
  );
  return { ...data, targetTab, count: monthEntries.length };
}

export async function pullFitMonthFromGAS(webAppUrl, monthPrefix, settings) {
  const targetTab = getMonthlyTabName(
    `${monthPrefix}-01`,
    'FIT',
    settings.tabNamingFormat !== 'MMM'
  );
  const data = await postToGAS(
    webAppUrl,
    {
      action: 'pullFitMonth',
      spreadsheetId: settings.spreadsheetId,
      monthPrefix,
      targetTab,
    },
    '拉取訓練失敗'
  );
  const result = data.result || {};
  return {
    tab: result.tab || targetTab,
    found: Boolean(result.found),
    sessions: Array.isArray(result.sessions) ? result.sessions : [],
  };
}

export async function pullPayMonthFromGAS(webAppUrl, monthPrefix, settings) {
  const targetTab = getMonthlyTabName(
    `${monthPrefix}-01`,
    'PAY',
    settings.tabNamingFormat !== 'MMM'
  );
  const data = await postToGAS(
    webAppUrl,
    {
      action: 'pullPayMonth',
      spreadsheetId: settings.spreadsheetId,
      monthPrefix,
      targetTab,
    },
    '拉取記帳失敗'
  );
  const result = data.result || {};
  return {
    tab: result.tab || targetTab,
    found: Boolean(result.found),
    entries: Array.isArray(result.entries) ? result.entries : [],
  };
}

export async function pullAllFromGAS(webAppUrl, settings) {
  const data = await postToGAS(
    webAppUrl,
    {
      action: 'pullAll',
      spreadsheetId: settings.spreadsheetId,
    },
    '拉取全部資料失敗'
  );
  const result = data.result || {};
  return {
    fitTabs: Array.isArray(result.fitTabs) ? result.fitTabs : [],
    payTabs: Array.isArray(result.payTabs) ? result.payTabs : [],
    sessions: Array.isArray(result.sessions) ? result.sessions : [],
    payEntries: Array.isArray(result.payEntries) ? result.payEntries : [],
  };
}

export async function syncConfigToGAS(webAppUrl, config, settings) {
  if (settings.readOnlyMode) {
    throw new Error('目前為唯讀模式，無法上傳寫入試算表');
  }
  const data = await postToGAS(
    webAppUrl,
    {
      action: 'syncConfig',
      spreadsheetId: settings.spreadsheetId,
      config,
    },
    '設定同步失敗'
  );
  return data.result || data;
}

export async function pullConfigFromGAS(webAppUrl, settings) {
  const data = await postToGAS(
    webAppUrl,
    {
      action: 'pullConfig',
      spreadsheetId: settings.spreadsheetId,
    },
    '拉取動作庫與課表失敗'
  );
  return data.result || { found: false };
}
