// Minas G6 attendance — bound to the sheet below (same ID as the app default).
// Columns: Name | Time | Device | Seminar
var SHEET_ID = '1yKBumyrb_3grSD5siw7iJmZJV57KRuHYgpQS5S3ICD4';

// Shared secret: set it in Apps Script → Project Settings → Script Properties as
// TOKEN=<long random string>, never commit it. If unset, every request is denied.
var TOKEN = PropertiesService.getScriptProperties().getProperty('TOKEN');

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function authorized_(token) {
  return !!TOKEN && typeof token === 'string' && token === TOKEN;
}

function text_(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var row;
    try {
      row = JSON.parse(e.postData.contents);
    } catch (err) {
      return json_({ ok: false, error: 'bad_request' });
    }
    if (!row || !authorized_(row.token)) return json_({ ok: false, error: 'unauthorized' });
    if (row.action === 'clear') {
      SpreadsheetApp.openById(SHEET_ID).getSheets()[0].clearContents();
      return json_({ ok: true, cleared: true });
    }
    if (typeof row.name !== 'string') return json_({ ok: false, error: 'invalid_row' });
    var name = row.name.trim().slice(0, 80);
    var time = text_(row.time, 60);
    var device = text_(row.device, 60);
    var webinar = text_(row.webinar, 60);
    if (!name || !time || isNaN(Date.parse(time))) return json_({ ok: false, error: 'invalid_row' });
    SpreadsheetApp.openById(SHEET_ID).getSheets()[0].appendRow([name, time, device, webinar]);
    return json_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

// Lets every device show one live list: returns the newest 500 rows as JSON.
// Requires ?token=<TOKEN>. Clear is POST-only (see doPost) — never via GET.
// After pasting this, redeploy as a NEW version or the app keeps the old script.
function doGet(e) {
  if (!authorized_(e && e.parameter ? e.parameter.token : '')) return json_({ ok: false, error: 'unauthorized' });
  var sheet = SpreadsheetApp.openById(SHEET_ID).getSheets()[0];
  var values = sheet.getDataRange().getValues();
  var rows = [];
  for (var i = 0; i < values.length && rows.length < 500; i++) {
    var name = String(values[i][0] || '').trim();
    var time = values[i][1] instanceof Date ? values[i][1].toISOString() : String(values[i][1] || '');
    // Date.parse skips a header row ("Name | Time | ...") and any half-typed row.
    if (name && time && !isNaN(Date.parse(time))) rows.push({ name: name, time: time, device: String(values[i][2] || ''), webinar: String(values[i][3] || '') });
  }
  return ContentService.createTextOutput(JSON.stringify(rows)).setMimeType(ContentService.MimeType.JSON);
}
