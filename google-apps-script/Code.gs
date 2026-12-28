/**
 * SyncFit × Synchronous Training Status — Google Apps Script Sync Endpoint
 *
 * 支援：
 * - 自動檢查當月分頁（27JAN FIT / 27NOV FIT / 27JAN PAY），不存在即複製對應 TEMPLATE 並移至最左
 * - FIT 訓練紀錄：沿用 DEC FIT 欄位結構（週次 / 日期 / 訓練日 / 項目 / 1~8組，每格「重量,次數」），
 *   動態依當天實際動作數（3 行或含輔項 6~8 行）連續寫入，並在每天第一列加上分隔線
 * - PAY 記帳：支援動態多個「購物 / 繳費 / 其他」項目與備註，對齊 DEC PAY 雙列（金額 / 備註）寫入
 */

function doPost(e) {
  try {
    var raw = e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);
    var ss = payload.spreadsheetId
      ? SpreadsheetApp.openById(payload.spreadsheetId)
      : SpreadsheetApp.getActiveSpreadsheet();

    if (payload.action === 'syncWorkout') {
      return jsonResponse({ ok: true, result: handleSyncWorkout(ss, payload) });
    }

    if (payload.action === 'syncPay') {
      return jsonResponse({ ok: true, result: handleSyncPay(ss, payload) });
    }

    return jsonResponse({ error: 'Unknown action: ' + payload.action });
  } catch (err) {
    return jsonResponse({ error: String(err) });
  }
}

function doGet() {
  return jsonResponse({ ok: true, service: 'SyncFit Google Sheets Bridge' });
}

function ensureMonthlySheet(ss, targetTabName, templateTabName) {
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

function handleSyncWorkout(ss, payload) {
  var targetTab = payload.targetTab || 'NEW FIT';
  var templateTab = payload.templateTab || 'FIT TEMPLATE';
  var sheet = ensureMonthlySheet(ss, targetTab, templateTab);

  var rows = (payload.session && payload.session.rows) || [];
  if (!rows.length) {
    return { tab: targetTab, rowsWritten: 0 };
  }

  var startSearchRow = 20;
  var maxRow = Math.max(sheet.getLastRow(), startSearchRow);
  var checkRange = sheet.getRange(startSearchRow, 1, maxRow - startSearchRow + 1, 12).getValues();
  var lastUsedOffset = -1;

  for (var i = 0; i < checkRange.length; i++) {
    var r = checkRange[i];
    var hasMeta =
      String(r[0] || '').trim() !== '' ||
      String(r[1] || '').trim() !== '' ||
      String(r[2] || '').trim() !== '';
    var hasSets = false;
    for (var c = 4; c < 12; c++) {
      if (String(r[c] || '').trim() !== '') {
        hasSets = true;
        break;
      }
    }
    if (hasMeta || hasSets) lastUsedOffset = i;
  }

  var writeStartRow = startSearchRow + lastUsedOffset + 1;
  var writeRange = sheet.getRange(writeStartRow, 1, rows.length, 12);
  writeRange.setValues(rows);

  // Add a clean top border on the first row of each workout day for readability
  sheet
    .getRange(writeStartRow, 1, 1, 12)
    .setBorder(true, null, null, null, null, null, '#9CA3AF', SpreadsheetApp.BorderStyle.SOLID);

  return { tab: targetTab, startRow: writeStartRow, rowsWritten: rows.length };
}

function handleSyncPay(ss, payload) {
  var targetTab = payload.targetTab || 'NEW PAY';
  var templateTab = payload.templateTab || 'PAY TEMPLATE';
  var sheet = ensureMonthlySheet(ss, targetTab, templateTab);

  var entry = payload.entry || {};
  var dateFormatted = String(entry.date || '').replace(/-/g, '/');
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

  var startRow = 5;
  var lastRow = Math.max(sheet.getLastRow(), startRow + 62);
  var colA = sheet.getRange(startRow, 1, lastRow - startRow + 1, 1).getDisplayValues();
  var targetRow = -1;

  for (var i = 0; i < colA.length; i += 2) {
    var val = String(colA[i][0] || '').trim();
    if (val === dateFormatted || val === '') {
      targetRow = startRow + i;
      break;
    }
  }
  if (targetRow === -1) targetRow = lastRow + 1;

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

  return { tab: targetTab, row: targetRow };
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
