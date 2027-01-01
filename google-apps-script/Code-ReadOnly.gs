/**
 * SyncFit × Google Sheets — 唯讀檢視專用 Apps Script（給家人拉取 FIT / PAY 用，完全禁止寫入）
 *
 * 使用方法：
 * 1. 開啟試算表 →「擴充功能」→「Apps Script」→ 新增另一個腳本專案（或獨立部署）
 * 2. 貼上此份程式碼並部署為「網頁應用程式」（執行身分：我 / 存取權：所有人）
 * 3. 把產生的 /exec 網址貼到家人的 SyncFit App 側欄，並開啟「唯讀檢視模式」即可！
 * （任何寫入請求 syncFitMonth / syncPayMonth 都會被直接拒絕）
 */

var MONTH_ABBR_LIST = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function doPost(e) {
  try {
    var raw = e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);
    var ss = payload.spreadsheetId
      ? SpreadsheetApp.openById(payload.spreadsheetId)
      : SpreadsheetApp.getActiveSpreadsheet();

    if (payload.action === 'pullFitMonth') {
      return jsonResponse({ ok: true, result: handlePullFitMonth(ss, payload) });
    }
    if (payload.action === 'pullPayMonth') {
      return jsonResponse({ ok: true, result: handlePullPayMonth(ss, payload) });
    }
    if (payload.action === 'pullAll') {
      return jsonResponse({ ok: true, result: handlePullAll(ss) });
    }
    if (payload.action === 'pullConfig') {
      return jsonResponse({ ok: true, result: handlePullConfig(ss) });
    }

    return jsonResponse({ error: '此網址為唯讀檢視專用，不允許上傳寫入', readOnly: true });
  } catch (err) {
    return jsonResponse({ error: String(err) });
  }
}

function doGet() {
  return jsonResponse({ ok: true, service: 'SyncFit Google Sheets Bridge (Read-Only)', readOnly: true });
}

function pad2(n) {
  var s = String(n);
  return s.length < 2 ? '0' + s : s;
}

function monthAbbrToNum(abbr) {
  var idx = MONTH_ABBR_LIST.indexOf(String(abbr || '').toUpperCase());
  return idx >= 0 ? idx + 1 : 0;
}

function inferYearFromTabName(tabName) {
  var m = String(tabName || '').trim().match(/^(\d{2})(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s+(FIT|PAY)$/i);
  return m ? 2000 + Number(m[1]) : new Date().getFullYear();
}

function inferMonthFromTabName(tabName) {
  var m = String(tabName || '').trim().match(/^(\d{2})?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s+(FIT|PAY)$/i);
  return m ? monthAbbrToNum(m[2]) : 0;
}

function parseSheetDate(raw, fallbackYear, fallbackMonth) {
  var s = String(raw || '').trim();
  if (!s) return '';
  var full = s.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})/);
  if (full) return full[1] + '-' + pad2(Number(full[2])) + '-' + pad2(Number(full[3]));
  var shortYr = s.match(/^(\d{2})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})/);
  if (shortYr) return String(2000 + Number(shortYr[1])) + '-' + pad2(Number(shortYr[2])) + '-' + pad2(Number(shortYr[3]));
  var md = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})$/);
  if (md) return String(fallbackYear || new Date().getFullYear()) + '-' + pad2(Number(md[1])) + '-' + pad2(Number(md[2]));
  if (/^\d{1,2}$/.test(s) && fallbackMonth) {
    return String(fallbackYear || new Date().getFullYear()) + '-' + pad2(fallbackMonth) + '-' + pad2(Number(s));
  }
  return '';
}

function findMonthlySheet(ss, targetTab, monthPrefix, suffix) {
  if (targetTab) {
    var exact = ss.getSheetByName(targetTab);
    if (exact) return exact;
  }
  var parts = String(monthPrefix || '').split('-');
  var year = Number(parts[0]) || 0;
  var month = Number(parts[1]) || 0;
  if (month >= 1 && month <= 12) {
    var abbr = MONTH_ABBR_LIST[month - 1];
    var candidates = [];
    if (year > 0) candidates.push(String(year).slice(-2) + abbr + ' ' + suffix);
    candidates.push(abbr + ' ' + suffix);
    for (var i = 0; i < candidates.length; i++) {
      var sh = ss.getSheetByName(candidates[i]);
      if (sh) return sh;
    }
  }
  return null;
}

function parseSetCellValue(raw) {
  var s = String(raw || '').trim();
  if (!s) return null;
  var bwMatch = s.match(/^(\d+)\s*(?:下|\.)?$/);
  if (bwMatch) {
    var bwReps = Number(bwMatch[1]);
    return bwReps > 0 ? { weight: 0, reps: bwReps, done: true, isBw: true } : null;
  }
  var pairMatch = s.match(/^(\d+(?:\.\d+)?)\s*[,*xX×]\s*(\d+)$/);
  if (pairMatch) {
    return { weight: Number(pairMatch[1]), reps: Number(pairMatch[2]), done: true, isBw: false };
  }
  return null;
}

function parseCycleTagsFromDayType(raw) {
  var s = String(raw || '').trim();
  var m = s.match(/^(.*?)\s*\[([^\]]+)\]\s*$/);
  if (!m) return { dayType: s, cycleCodes: [] };
  var codes = m[2].split(/[\s,]+/).map(function (c) { return c.trim(); }).filter(function (c) { return c.length > 0; });
  return { dayType: m[1].trim() || s, cycleCodes: codes };
}

function cleanNumber(raw) {
  var s = String(raw || '').replace(/[\$,\s]/g, '');
  if (!s) return 0;
  var n = Number(s);
  return isNaN(n) ? 0 : n;
}

function parseFitSheet(sheet, fallbackYear, fallbackMonth) {
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  var lastCol = Math.max(sheet.getLastColumn(), 13);
  if (lastRow < 2) return [];

  var topValues = sheet.getRange(1, 1, Math.min(lastRow, 6), lastCol).getDisplayValues();
  var headerRowIdx = -1;
  var colWeek = 0, colDate = 1, colDayType = 2, colExName = 3, colNote = 12, setStartCol = 4, setEndCol = 11;

  for (var r = 0; r < topValues.length; r++) {
    var row = topValues[r];
    var foundDate = -1, foundEx = -1, foundWeek = -1, foundDay = -1, foundNote = -1;
    for (var c = 0; c < row.length; c++) {
      var cell = String(row[c] || '').trim();
      if (cell === '週次') foundWeek = c;
      else if (cell === '日期') foundDate = c;
      else if (cell === '訓練日') foundDay = c;
      else if (cell === '項目') foundEx = c;
      else if (cell === '備註') foundNote = c;
    }
    if (foundDate >= 0 && foundEx >= 0) {
      headerRowIdx = r + 1;
      colDate = foundDate;
      colExName = foundEx;
      if (foundWeek >= 0) colWeek = foundWeek;
      if (foundDay >= 0) colDayType = foundDay;
      if (foundNote >= 0) colNote = foundNote;
      setStartCol = colExName + 1;
      setEndCol = colNote > setStartCol ? colNote - 1 : Math.min(lastCol - 1, setStartCol + 7);
      break;
    }
  }

  var dataStartRow = headerRowIdx > 0 ? headerRowIdx + 1 : 3;
  if (dataStartRow > lastRow) return [];
  var vals = sheet.getRange(dataStartRow, 1, lastRow - dataStartRow + 1, lastCol).getDisplayValues();
  var sessionMap = {}, orderedDates = [], currentSession = null, currentWeek = '';

  for (var i = 0; i < vals.length; i++) {
    var line = vals[i];
    var rawWeek = String(line[colWeek] || '').trim();
    var rawDate = String(line[colDate] || '').trim();
    var rawDay = String(line[colDayType] || '').trim();
    var rawExName = String(line[colExName] || '').trim();
    var rawNote = colNote < line.length ? String(line[colNote] || '').trim() : '';
    if ((!rawDate && !rawExName) || rawDate === '日期' || rawExName === '項目') continue;
    if (rawWeek) currentWeek = rawWeek;
    if (rawDate) {
      var isoDate = parseSheetDate(rawDate, fallbackYear, fallbackMonth);
      if (isoDate) {
        var parsedDay = parseCycleTagsFromDayType(rawDay);
        var weekNum = Number(String(rawWeek || currentWeek).replace(/[^\d]/g, '')) || 1;
        if (sessionMap[isoDate]) {
          currentSession = sessionMap[isoDate];
          if (rawNote && !currentSession.note) currentSession.note = rawNote;
        } else {
          currentSession = { date: isoDate, week: weekNum, dayType: parsedDay.dayType || 'Day 1', cycleCodes: parsedDay.cycleCodes, note: rawNote, exercises: [] };
          sessionMap[isoDate] = currentSession;
          orderedDates.push(isoDate);
        }
      }
    } else if (rawNote && currentSession && !currentSession.note) {
      currentSession.note = rawNote;
    }
    if (!currentSession || !rawExName) continue;
    var sets = [], anyBw = false, anyWeighted = false;
    for (var sc = setStartCol; sc <= setEndCol && sc < line.length; sc++) {
      var parsedSet = parseSetCellValue(line[sc]);
      if (parsedSet) {
        if (parsedSet.isBw) anyBw = true; else anyWeighted = true;
        sets.push({ weight: parsedSet.weight, reps: parsedSet.reps, done: true });
      }
    }
    currentSession.exercises.push({ name: rawExName, isBodyweight: anyBw && !anyWeighted, sets: sets });
  }
  var result = [];
  for (var d = 0; d < orderedDates.length; d++) {
    if (sessionMap[orderedDates[d]].exercises.length > 0) result.push(sessionMap[orderedDates[d]]);
  }
  return result;
}

function parsePaySheet(sheet, fallbackYear, fallbackMonth) {
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  var startRow = 5;
  if (lastRow < startRow) return [];
  var cols = Math.min(Math.max(sheet.getLastColumn(), 12), 12);
  var vals = sheet.getRange(startRow, 1, lastRow - startRow + 1, cols).getDisplayValues();
  var entryMap = {}, orderedDates = [];

  for (var i = 0; i < vals.length; i += 2) {
    var amtRow = vals[i];
    var noteRow = i + 1 < vals.length ? vals[i + 1] : [];
    var isoDate = parseSheetDate(amtRow[0], fallbackYear, fallbackMonth);
    if (!isoDate) continue;
    var breakfast = cleanNumber(amtRow[2]);
    var lunch = cleanNumber(amtRow[3]);
    var dinner = cleanNumber(amtRow[4]);
    var items = [];
    var slots = [
      { idx: 5, type: '購物' }, { idx: 6, type: '購物' }, { idx: 7, type: '購物' },
      { idx: 8, type: '繳費' }, { idx: 9, type: '繳費' }, { idx: 10, type: '繳費' },
      { idx: 11, type: '其他' },
    ];
    for (var s = 0; s < slots.length; s++) {
      var sl = slots[s];
      var amt = cleanNumber(amtRow[sl.idx]);
      var note = sl.idx < noteRow.length ? String(noteRow[sl.idx] || '').trim() : '';
      if (amt > 0 || note) items.push({ type: sl.type, amount: amt, note: note });
    }
    if (breakfast === 0 && lunch === 0 && dinner === 0 && items.length === 0) continue;
    if (!entryMap[isoDate]) orderedDates.push(isoDate);
    entryMap[isoDate] = { date: isoDate, breakfast: breakfast, lunch: lunch, dinner: dinner, items: items };
  }
  var result = [];
  for (var k = 0; k < orderedDates.length; k++) result.push(entryMap[orderedDates[k]]);
  return result;
}

function handlePullFitMonth(ss, payload) {
  var monthPrefix = String(payload.monthPrefix || '');
  var parts = monthPrefix.split('-');
  var sheet = findMonthlySheet(ss, payload.targetTab, monthPrefix, 'FIT');
  if (!sheet) return { tab: payload.targetTab || monthPrefix, found: false, sessions: [] };
  return { tab: sheet.getName(), found: true, sessions: parseFitSheet(sheet, Number(parts[0]) || new Date().getFullYear(), Number(parts[1]) || 0) };
}

function handlePullPayMonth(ss, payload) {
  var monthPrefix = String(payload.monthPrefix || '');
  var parts = monthPrefix.split('-');
  var sheet = findMonthlySheet(ss, payload.targetTab, monthPrefix, 'PAY');
  if (!sheet) return { tab: payload.targetTab || monthPrefix, found: false, entries: [] };
  return { tab: sheet.getName(), found: true, entries: parsePaySheet(sheet, Number(parts[0]) || new Date().getFullYear(), Number(parts[1]) || 0) };
}

function handlePullAll(ss) {
  var sheets = ss.getSheets();
  var tabRe = /^(\d{2})?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s+(FIT|PAY)$/i;
  var fitTabs = [], payTabs = [], sessions = [], payEntries = [];
  for (var i = 0; i < sheets.length; i++) {
    var sh = sheets[i];
    var name = sh.getName().trim();
    var m = name.match(tabRe);
    if (!m) continue;
    var kind = m[3].toUpperCase();
    var yr = inferYearFromTabName(name);
    var mo = inferMonthFromTabName(name);
    if (kind === 'FIT') {
      fitTabs.push(name);
      var fList = parseFitSheet(sh, yr, mo);
      for (var f = 0; f < fList.length; f++) sessions.push(fList[f]);
    } else if (kind === 'PAY') {
      payTabs.push(name);
      var pList = parsePaySheet(sh, yr, mo);
      for (var p = 0; p < pList.length; p++) payEntries.push(pList[p]);
    }
  }
  return { fitTabs: fitTabs, payTabs: payTabs, sessions: sessions, payEntries: payEntries };
}

var CONFIG_TAB_NAME = 'SYNCFIT CONFIG';

function handlePullConfig(ss) {
  var sheet = ss.getSheetByName(CONFIG_TAB_NAME);
  if (!sheet) return { found: false, tab: CONFIG_TAB_NAME };
  var values = sheet.getDataRange().getValues();
  if (!values || values.length <= 1) return { found: false, tab: CONFIG_TAB_NAME };

  var rawMap = {};
  var chunkMap = {};
  for (var r = 1; r < values.length; r++) {
    var key = String(values[r][0] || '').trim();
    var val = String(values[r][1] !== undefined && values[r][1] !== null ? values[r][1] : '');
    if (!key) continue;
    var cm = key.match(/^(.+)#(\d+)$/);
    if (cm) {
      var baseKey = cm[1];
      var idx = Number(cm[2]);
      if (!chunkMap[baseKey]) chunkMap[baseKey] = [];
      chunkMap[baseKey][idx] = val;
    } else {
      rawMap[key] = val;
    }
  }
  var chunkKeys = Object.keys(chunkMap);
  for (var c = 0; c < chunkKeys.length; c++) {
    var bk = chunkKeys[c];
    rawMap[bk] = chunkMap[bk].join('');
  }

  var jsonKeys = ['libraryPacks', 'planPacks', 'penggeRules', 'timerPresets'];
  var config = {
    activeLibraryPackId: rawMap.activeLibraryPackId || '',
    activePlanPackId: rawMap.activePlanPackId || '',
    updatedAt: rawMap.updatedAt || '',
  };
  for (var j = 0; j < jsonKeys.length; j++) {
    var jk = jsonKeys[j];
    if (rawMap[jk]) {
      try {
        config[jk] = JSON.parse(rawMap[jk]);
      } catch (err) {
        // Skip malformed chunk
      }
    }
  }
  return { found: true, tab: CONFIG_TAB_NAME, config: config };
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
