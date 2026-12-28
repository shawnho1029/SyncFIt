/**
 * SyncFit × Google Sheets — Apps Script 自動同步腳本 (v2 整月動態同步版)
 *
 * 更新方法（網址不會變！不用重新貼回 App）：
 * 1. 開啟試算表 →「擴充功能」→「Apps Script」
 * 2. 全選清空舊程式碼，貼上此份新版 Code.gs 並按儲存
 * 3. 右上角「部署」→「管理部署作業」→ 點筆圖示編輯
 *    → 版本選「建立新版本」→ 按「部署」即可！
 * （如果是第一次使用，選「部署 → 新增部署作業 → 網頁應用程式 → 執行身分：我 / 存取權：所有人」並複製網址貼進 App 側欄）
 *
 * 功能特色：
 * - FIT：以「整月」為單位同步（例如 26DEC FIT / 27JAN FIT），純淨訓練紀錄表（無多餘計算表與 3 列固定模板衝突）
 *   每天依實際動作數（3 項、5 項、8 項皆可）自動動態合併「週次 / 日期 / 訓練日 / 備註」，修改同一天會直接原地更新不重複！
 * - PAY：以「整月」為單位同步至 YYMMM PAY（自動複製 PAY TEMPLATE 保留上方總計公式），依日期原地更新不重複！
 */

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
  return jsonResponse({ ok: true, service: 'SyncFit Google Sheets Bridge v2 (Monthly Dynamic)' });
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

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
