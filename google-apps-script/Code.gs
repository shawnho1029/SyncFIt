/**
 * SyncFit × Google Sheets — Apps Script 自動同步腳本 (v5 雙向整月動態同步 + 動作庫/課表設定同步版)
 *
 * 更新方法（網址不會變！不用重新貼回 App）：
 * 1. 開啟試算表 →「擴充功能」→「Apps Script」
 * 2. 全選清空舊程式碼，貼上此份新版 Code.gs 並按儲存
 * 3. 右上角「部署」→「管理部署作業」→ 點筆圖示編輯
 *    → 版本選「建立新版本」→ 按「部署」即可！
 * （如果是第一次使用，選「部署 → 新增部署作業 → 網頁應用程式 → 執行身分：我 / 存取權：所有人」並複製網址貼進 App 側欄）
 *
 * 家人唯讀連結說明：
 * - 若想給家人「只能拉取檢視（Pull）、完全不能寫入（Push）」的專屬連結，
 *   請另外部署同目錄下的 Code-ReadOnly.gs，會產生一條獨立的唯讀 /exec 網址。
 */

var MONTH_ABBR_LIST = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function doPost(e) {
  try {
    var raw = e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);
    var ss = payload.spreadsheetId
      ? SpreadsheetApp.openById(payload.spreadsheetId)
      : SpreadsheetApp.getActiveSpreadsheet();

    if (payload.action === 'syncFitMonth') {
      return jsonResponse({ ok: true, result: handleSyncFitMonth(ss, payload) });
    }

    if (payload.action === 'syncPayMonth') {
      return jsonResponse({ ok: true, result: handleSyncPayMonth(ss, payload) });
    }

    if (payload.action === 'pullFitMonth') {
      return jsonResponse({ ok: true, result: handlePullFitMonth(ss, payload) });
    }

    if (payload.action === 'pullPayMonth') {
      return jsonResponse({ ok: true, result: handlePullPayMonth(ss, payload) });
    }

    if (payload.action === 'pullAll') {
      return jsonResponse({ ok: true, result: handlePullAll(ss, payload) });
    }

    if (payload.action === 'syncConfig') {
      return jsonResponse({ ok: true, result: handleSyncConfig(ss, payload) });
    }

    if (payload.action === 'pullConfig') {
      return jsonResponse({ ok: true, result: handlePullConfig(ss) });
    }

    // Legacy single-day fallback routes cleanly
    if (payload.action === 'syncWorkout' && payload.session) {
      return jsonResponse({
        ok: true,
        result: handleSyncFitMonth(ss, {
          targetTab: payload.targetTab,
          sessions: [payload.session],
        }),
      });
    }

    if (payload.action === 'syncPay' && payload.entry) {
      return jsonResponse({
        ok: true,
        result: handleSyncPayMonth(ss, {
          targetTab: payload.targetTab,
          templateTab: payload.templateTab || 'PAY TEMPLATE',
          entries: [payload.entry],
        }),
      });
    }

    return jsonResponse({ error: 'Unknown action: ' + payload.action });
  } catch (err) {
    return jsonResponse({ error: String(err) });
  }
}

function doGet() {
  return jsonResponse({
    ok: true,
    service: 'SyncFit Google Sheets Bridge v5 (Two-Way FIT/PAY + Library/Plan Config)',
  });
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
  if (m) {
    return 2000 + Number(m[1]);
  }
  return new Date().getFullYear();
}

function inferMonthFromTabName(tabName) {
  var m = String(tabName || '').trim().match(/^(\d{2})?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s+(FIT|PAY)$/i);
  if (m) {
    return monthAbbrToNum(m[2]);
  }
  return 0;
}

function parseSheetDate(raw, fallbackYear, fallbackMonth) {
  var s = String(raw || '').trim();
  if (!s) return '';

  // YYYY/MM/DD or YYYY-MM-DD or YYYY.MM.DD
  var full = s.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})/);
  if (full) {
    return full[1] + '-' + pad2(Number(full[2])) + '-' + pad2(Number(full[3]));
  }

  // YY/MM/DD
  var shortYr = s.match(/^(\d{2})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})/);
  if (shortYr) {
    return String(2000 + Number(shortYr[1])) + '-' + pad2(Number(shortYr[2])) + '-' + pad2(Number(shortYr[3]));
  }

  // MM/DD
  var md = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})$/);
  if (md) {
    var yr = fallbackYear || new Date().getFullYear();
    return String(yr) + '-' + pad2(Number(md[1])) + '-' + pad2(Number(md[2]));
  }

  // Day only e.g. "28" when tab implies month
  if (/^\d{1,2}$/.test(s) && fallbackMonth) {
    var yr2 = fallbackYear || new Date().getFullYear();
    return String(yr2) + '-' + pad2(fallbackMonth) + '-' + pad2(Number(s));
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
    if (year > 0) {
      candidates.push(String(year).slice(-2) + abbr + ' ' + suffix);
    }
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

  // Bodyweight formats e.g. "6下", "6.", or "6"
  var bwMatch = s.match(/^(\d+)\s*(?:下|\.)?$/);
  if (bwMatch) {
    var bwReps = Number(bwMatch[1]);
    return bwReps > 0 ? { weight: 0, reps: bwReps, done: true, isBw: true } : null;
  }

  // Weighted formats: "47.5×5", "47.5,5", "47.5*5", "47.5x5"
  var pairMatch = s.match(/^(\d+(?:\.\d+)?)\s*[,*xX×]\s*(\d+)$/);
  if (pairMatch) {
    return {
      weight: Number(pairMatch[1]),
      reps: Number(pairMatch[2]),
      done: true,
      isBw: false,
    };
  }

  return null;
}

function parseCycleTagsFromDayType(raw) {
  var s = String(raw || '').trim();
  var m = s.match(/^(.*?)\s*\[([^\]]+)\]\s*$/);
  if (!m) {
    return { dayType: s, cycleCodes: [] };
  }
  var codes = m[2]
    .split(/[\s,]+/)
    .map(function (c) { return c.trim(); })
    .filter(function (c) { return c.length > 0; });
  return {
    dayType: m[1].trim() || s,
    cycleCodes: codes,
  };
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

  var scanRows = Math.min(lastRow, 6);
  var topValues = sheet.getRange(1, 1, scanRows, lastCol).getDisplayValues();

  // Dynamically locate header row containing both 日期 and 項目
  var headerRowIdx = -1;
  var colWeek = 0;
  var colDate = 1;
  var colDayType = 2;
  var colExName = 3;
  var colNote = 12;
  var setStartCol = 4;
  var setEndCol = 11;

  for (var r = 0; r < topValues.length; r++) {
    var row = topValues[r];
    var foundDate = -1;
    var foundEx = -1;
    var foundWeek = -1;
    var foundDay = -1;
    var foundNote = -1;
    for (var c = 0; c < row.length; c++) {
      var cell = String(row[c] || '').trim();
      if (cell === '週次') foundWeek = c;
      else if (cell === '日期') foundDate = c;
      else if (cell === '訓練日') foundDay = c;
      else if (cell === '項目') foundEx = c;
      else if (cell === '備註') foundNote = c;
    }
    if (foundDate >= 0 && foundEx >= 0) {
      headerRowIdx = r + 1; // 1-indexed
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

  var sessionMap = {};
  var orderedDates = [];
  var currentSession = null;
  var currentWeek = '';

  for (var i = 0; i < vals.length; i++) {
    var line = vals[i];
    var rawWeek = String(line[colWeek] || '').trim();
    var rawDate = String(line[colDate] || '').trim();
    var rawDay = String(line[colDayType] || '').trim();
    var rawExName = String(line[colExName] || '').trim();
    var rawNote = colNote < line.length ? String(line[colNote] || '').trim() : '';

    // Skip blank separator rows or header echoes
    if (!rawDate && !rawExName) {
      continue;
    }
    if (rawDate === '日期' || rawExName === '項目') {
      continue;
    }

    if (rawWeek) {
      currentWeek = rawWeek;
    }

    if (rawDate) {
      var isoDate = parseSheetDate(rawDate, fallbackYear, fallbackMonth);
      if (isoDate) {
        var parsedDay = parseCycleTagsFromDayType(rawDay);
        var weekNum = Number(String(rawWeek || currentWeek).replace(/[^\d]/g, '')) || 1;
        if (sessionMap[isoDate]) {
          currentSession = sessionMap[isoDate];
          if (parsedDay.dayType && !currentSession.dayType) {
            currentSession.dayType = parsedDay.dayType;
          }
          if (parsedDay.cycleCodes.length > 0 && currentSession.cycleCodes.length === 0) {
            currentSession.cycleCodes = parsedDay.cycleCodes;
          }
          if (rawNote && !currentSession.note) {
            currentSession.note = rawNote;
          }
        } else {
          currentSession = {
            date: isoDate,
            week: weekNum,
            dayType: parsedDay.dayType || 'PUSH A',
            cycleCodes: parsedDay.cycleCodes,
            note: rawNote,
            exercises: [],
          };
          sessionMap[isoDate] = currentSession;
          orderedDates.push(isoDate);
        }
      }
    } else if (rawNote && currentSession && !currentSession.note) {
      currentSession.note = rawNote;
    }

    if (!currentSession || !rawExName) {
      continue;
    }

    var sets = [];
    var anyBw = false;
    var anyWeighted = false;
    for (var sc = setStartCol; sc <= setEndCol && sc < line.length; sc++) {
      var parsedSet = parseSetCellValue(line[sc]);
      if (parsedSet) {
        if (parsedSet.isBw) anyBw = true;
        else anyWeighted = true;
        sets.push({
          weight: parsedSet.weight,
          reps: parsedSet.reps,
          done: true,
        });
      }
    }

    currentSession.exercises.push({
      name: rawExName,
      isBodyweight: anyBw && !anyWeighted,
      sets: sets,
    });
  }

  var result = [];
  for (var d = 0; d < orderedDates.length; d++) {
    var sess = sessionMap[orderedDates[d]];
    if (sess && sess.exercises.length > 0) {
      result.push(sess);
    }
  }
  return result;
}

function parsePaySheet(sheet, fallbackYear, fallbackMonth) {
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  var startRow = 5;
  if (lastRow < startRow) return [];

  var numRows = lastRow - startRow + 1;
  var cols = Math.min(Math.max(sheet.getLastColumn(), 12), 12);
  var vals = sheet.getRange(startRow, 1, numRows, cols).getDisplayValues();

  var entryMap = {};
  var orderedDates = [];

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
      { idx: 5, type: '購物' },
      { idx: 6, type: '購物' },
      { idx: 7, type: '購物' },
      { idx: 8, type: '繳費' },
      { idx: 9, type: '繳費' },
      { idx: 10, type: '繳費' },
      { idx: 11, type: '其他' },
    ];
    for (var s = 0; s < slots.length; s++) {
      var sl = slots[s];
      var amt = cleanNumber(amtRow[sl.idx]);
      var note = sl.idx < noteRow.length ? String(noteRow[sl.idx] || '').trim() : '';
      if (amt > 0 || note) {
        items.push({
          type: sl.type,
          amount: amt,
          note: note,
        });
      }
    }

    if (breakfast === 0 && lunch === 0 && dinner === 0 && items.length === 0) {
      continue;
    }

    var entry = {
      date: isoDate,
      breakfast: breakfast,
      lunch: lunch,
      dinner: dinner,
      items: items,
    };
    if (!entryMap[isoDate]) {
      orderedDates.push(isoDate);
    }
    entryMap[isoDate] = entry;
  }

  var result = [];
  for (var k = 0; k < orderedDates.length; k++) {
    result.push(entryMap[orderedDates[k]]);
  }
  return result;
}

function handlePullFitMonth(ss, payload) {
  var monthPrefix = String(payload.monthPrefix || '');
  var parts = monthPrefix.split('-');
  var fallbackYear = Number(parts[0]) || new Date().getFullYear();
  var fallbackMonth = Number(parts[1]) || 0;
  var sheet = findMonthlySheet(ss, payload.targetTab, monthPrefix, 'FIT');
  if (!sheet) {
    return {
      tab: payload.targetTab || monthPrefix,
      found: false,
      sessions: [],
    };
  }
  var sessions = parseFitSheet(sheet, fallbackYear, fallbackMonth);
  return {
    tab: sheet.getName(),
    found: true,
    sessions: sessions,
  };
}

function handlePullPayMonth(ss, payload) {
  var monthPrefix = String(payload.monthPrefix || '');
  var parts = monthPrefix.split('-');
  var fallbackYear = Number(parts[0]) || new Date().getFullYear();
  var fallbackMonth = Number(parts[1]) || 0;
  var sheet = findMonthlySheet(ss, payload.targetTab, monthPrefix, 'PAY');
  if (!sheet) {
    return {
      tab: payload.targetTab || monthPrefix,
      found: false,
      entries: [],
    };
  }
  var entries = parsePaySheet(sheet, fallbackYear, fallbackMonth);
  return {
    tab: sheet.getName(),
    found: true,
    entries: entries,
  };
}

function handlePullAll(ss) {
  var sheets = ss.getSheets();
  var tabRe = /^(\d{2})?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s+(FIT|PAY)$/i;
  var fitTabs = [];
  var payTabs = [];
  var sessions = [];
  var payEntries = [];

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
      for (var f = 0; f < fList.length; f++) {
        sessions.push(fList[f]);
      }
    } else if (kind === 'PAY') {
      payTabs.push(name);
      var pList = parsePaySheet(sh, yr, mo);
      for (var p = 0; p < pList.length; p++) {
        payEntries.push(pList[p]);
      }
    }
  }

  return {
    fitTabs: fitTabs,
    payTabs: payTabs,
    sessions: sessions,
    payEntries: payEntries,
  };
}

function getOrCreateCleanSheet(ss, targetTabName) {
  var sheet = ss.getSheetByName(targetTabName);
  if (!sheet) {
    sheet = ss.insertSheet(targetTabName, 0);
  }
  return sheet;
}

function ensureTemplateSheet(ss, targetTabName, templateTabName) {
  var sheet = ss.getSheetByName(targetTabName);
  if (sheet) return sheet;

  var tpl = ss.getSheetByName(templateTabName);
  if (tpl) {
    sheet = tpl.copyTo(ss).setName(targetTabName);
    ss.setActiveSheet(sheet);
    ss.moveActiveSheet(1);
    return sheet;
  }
  return ss.insertSheet(targetTabName, 0);
}

/**
 * Pure Dynamic Monthly FIT Log Table (13 cols: A..M)
 * A: 週次 | B: 日期 | C: 訓練日 | D: 項目 | E..L: 1..8 | M: 備註
 */
function handleSyncFitMonth(ss, payload) {
  var targetTab = payload.targetTab || 'NEW FIT';
  var sessions = payload.sessions || [];
  var sheet = getOrCreateCleanSheet(ss, targetTab);

  // Completely reset old template merges/validations/content on this pure log tab
  var maxRows = Math.max(sheet.getMaxRows(), 30);
  var maxCols = Math.max(sheet.getMaxColumns(), 13);
  var fullRange = sheet.getRange(1, 1, maxRows, maxCols);
  fullRange.breakApart();
  fullRange.clearDataValidations();
  fullRange.clear();

  // Header Row 1: Title Banner
  var banner = sheet.getRange(1, 1, 1, 13);
  banner.merge();
  banner.setValue('訓練紀錄表（' + targetTab + ' · SyncFit 自動同步）');
  banner
    .setBackground('#163A2B')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setFontSize(11)
    .setHorizontalAlignment('left')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 30);

  // Header Row 2: Columns
  var headers = ['週次', '日期', '訓練日', '項目', '1', '2', '3', '4', '5', '6', '7', '8', '備註'];
  var headerRange = sheet.getRange(2, 1, 1, 13);
  headerRange.setValues([headers]);
  headerRange
    .setBackground('#265C42')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setFontSize(10)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(2, 26);
  sheet.setFrozenRows(2);

  // Clean column widths
  var colWidths = [56, 98, 128, 126, 68, 68, 68, 68, 68, 68, 68, 68, 165];
  for (var c = 0; c < colWidths.length; c++) {
    sheet.setColumnWidth(c + 1, colWidths[c]);
  }

  // Flatten all session rows & record block ranges for dynamic vertical merging
  var allRows = [];
  var blocks = [];
  var curRow = 3;

  for (var s = 0; s < sessions.length; s++) {
    var sess = sessions[s];
    var sRows = sess.rows || [];
    if (!sRows.length) continue;

    var startRow = curRow;
    for (var r = 0; r < sRows.length; r++) {
      var row = sRows[r].slice(0, 13);
      while (row.length < 13) row.push('');
      allRows.push(row);
      curRow++;
    }
    blocks.push({ startRow: startRow, count: sRows.length, idx: blocks.length });
  }

  if (allRows.length > 0) {
    var dataRange = sheet.getRange(3, 1, allRows.length, 13);
    dataRange.setValues(allRows);
    dataRange
      .setFontSize(10)
      .setVerticalAlignment('middle')
      .setHorizontalAlignment('center')
      .setBorder(true, true, true, true, true, true, '#E2E8F0', SpreadsheetApp.BorderStyle.SOLID);

    // Column-specific formatting
    sheet.getRange(3, 1, allRows.length, 4).setFontWeight('bold');
    sheet.getRange(3, 13, allRows.length, 1).setHorizontalAlignment('left').setWrap(true);

    // Per-day dynamic merge (works for 1, 3, 5, 8... exercises!) + clean day separator borders
    for (var b = 0; b < blocks.length; b++) {
      var blk = blocks[b];
      var bg = b % 2 === 0 ? '#FFFFFF' : '#F8FAF9';
      var blkRange = sheet.getRange(blk.startRow, 1, blk.count, 13);
      blkRange.setBackground(bg);

      if (blk.count > 1) {
        sheet.getRange(blk.startRow, 1, blk.count, 1).merge(); // 週次
        sheet.getRange(blk.startRow, 2, blk.count, 1).merge(); // 日期
        sheet.getRange(blk.startRow, 3, blk.count, 1).merge(); // 訓練日
        sheet.getRange(blk.startRow, 13, blk.count, 1).merge(); // 備註
      }

      // Crisp dark divider under each training day block
      sheet
        .getRange(blk.startRow + blk.count - 1, 1, 1, 13)
        .setBorder(null, null, true, null, null, null, '#334155', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
    }

    // Set comfortable row heights
    for (var rr = 3; rr < 3 + allRows.length; rr++) {
      sheet.setRowHeight(rr, 24);
    }
  }

  return {
    tab: targetTab,
    sessionsCount: blocks.length,
    rowsWritten: allRows.length,
  };
}

/**
 * Monthly PAY Sync — updates existing dates in place or fills blank day slots
 * while preserving PAY TEMPLATE's monthly summary formulas at rows 1–4 and Col M.
 */
function handleSyncPayMonth(ss, payload) {
  var targetTab = payload.targetTab || 'NEW PAY';
  var templateTab = payload.templateTab || 'PAY TEMPLATE';
  var entries = payload.entries || [];
  var sheet = ensureTemplateSheet(ss, targetTab, templateTab);

  if (!entries.length) {
    return { tab: targetTab, syncedCount: 0 };
  }

  var startRow = 5;
  var lastRow = Math.max(sheet.getLastRow(), startRow + 64);
  var colA = sheet.getRange(startRow, 1, lastRow - startRow + 1, 1).getDisplayValues();

  // Map existing dates -> row index
  var dateToRow = {};
  var freeRows = [];
  for (var i = 0; i < colA.length; i += 2) {
    var val = String(colA[i][0] || '').trim();
    if (val) dateToRow[val] = startRow + i;
    else freeRows.push(startRow + i);
  }
  var nextExtraRow = lastRow + 1;

  function slotAmount(list, idx, mergeRest) {
    if (idx >= list.length) return '';
    if (!mergeRest) return list[idx].amount || '';
    var sum = 0;
    for (var j = idx; j < list.length; j++) sum += Number(list[j].amount) || 0;
    return sum || '';
  }
  function slotNote(list, idx, mergeRest) {
    if (idx >= list.length) return '';
    if (!mergeRest) return list[idx].note || '';
    var parts = [];
    for (var j = idx; j < list.length; j++) {
      if (list[j].note) parts.push(list[j].note);
    }
    return parts.join('、');
  }

  for (var eIdx = 0; eIdx < entries.length; eIdx++) {
    var entry = entries[eIdx];
    var dateFormatted = String(entry.date || '').replace(/-/g, '/');
    var targetRow = dateToRow[dateFormatted];
    if (!targetRow) {
      if (freeRows.length > 0) {
        targetRow = freeRows.shift();
      } else {
        targetRow = nextExtraRow;
        nextExtraRow += 2;
      }
      dateToRow[dateFormatted] = targetRow;
    }

    var items = entry.items || [];
    var shops = [];
    var bills = [];
    var others = [];
    for (var k = 0; k < items.length; k++) {
      var it = items[k];
      if (it.type === '購物') shops.push(it);
      else if (it.type === '繳費') bills.push(it);
      else others.push(it);
    }

    sheet.getRange(targetRow, 1, 1, 12).setValues([[
      dateFormatted,
      '金額',
      entry.breakfast || '',
      entry.lunch || '',
      entry.dinner || '',
      slotAmount(shops, 0, false),
      slotAmount(shops, 1, false),
      slotAmount(shops, 2, true),
      slotAmount(bills, 0, false),
      slotAmount(bills, 1, false),
      slotAmount(bills, 2, true),
      slotAmount(others, 0, true),
    ]]);

    sheet.getRange(targetRow + 1, 2, 1, 11).setValues([[
      '備註',
      '',
      '',
      '',
      slotNote(shops, 0, false),
      slotNote(shops, 1, false),
      slotNote(shops, 2, true),
      slotNote(bills, 0, false),
      slotNote(bills, 1, false),
      slotNote(bills, 2, true),
      slotNote(others, 0, true),
    ]]);
  }

  return { tab: targetTab, syncedCount: entries.length };
}

var CONFIG_TAB_NAME = 'SYNCFIT CONFIG';
var CONFIG_CHUNK_SIZE = 40000;

function handleSyncConfig(ss, payload) {
  var config = payload.config || {};
  var updatedAt = config.updatedAt || new Date().toISOString();
  var sheet = ss.getSheetByName(CONFIG_TAB_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG_TAB_NAME, ss.getSheets().length);
  }

  var keys = ['libraryPacks', 'activeLibraryPackId', 'planPacks', 'activePlanPackId', 'penggeRules', 'timerPresets', 'updatedAt'];
  var rows = [['Key', 'Value', 'UpdatedAt']];

  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (k === 'updatedAt') {
      rows.push(['updatedAt', updatedAt, updatedAt]);
      continue;
    }
    if (config[k] === undefined || config[k] === null) continue;
    var serialized = typeof config[k] === 'string' ? config[k] : JSON.stringify(config[k]);
    if (serialized.length <= CONFIG_CHUNK_SIZE) {
      rows.push([k, serialized, updatedAt]);
    } else {
      var part = 0;
      for (var pos = 0; pos < serialized.length; pos += CONFIG_CHUNK_SIZE) {
        rows.push([k + '#' + part, serialized.slice(pos, pos + CONFIG_CHUNK_SIZE), updatedAt]);
        part++;
      }
    }
  }

  sheet.clearContents();
  sheet.getRange(1, 1, rows.length, 3).setValues(rows);
  return {
    tab: CONFIG_TAB_NAME,
    updatedAt: updatedAt,
    libraryPacksCount: Array.isArray(config.libraryPacks) ? config.libraryPacks.length : 0,
    planPacksCount: Array.isArray(config.planPacks) ? config.planPacks.length : 0,
  };
}

function handlePullConfig(ss) {
  var sheet = ss.getSheetByName(CONFIG_TAB_NAME);
  if (!sheet) {
    return { found: false, tab: CONFIG_TAB_NAME };
  }
  var values = sheet.getDataRange().getValues();
  if (!values || values.length <= 1) {
    return { found: false, tab: CONFIG_TAB_NAME };
  }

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
