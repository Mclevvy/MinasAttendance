// Google Sheets bridge via Apps Script /exec URL. Offline-first: never throws to the UI.
import { loadOutbox, pushOutbox, saveOutbox } from './store.js';

// /exec rejects CORS preflight for application/json, so the JSON body must be sent as text/plain.
const HEADERS = { 'Content-Type': 'text/plain;charset=utf-8' };

async function post(execUrl, row, token) {
  const res = await fetch(execUrl, { method: 'POST', headers: HEADERS, body: JSON.stringify({ ...row, token }) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json().catch(() => null);
  if (!data || data.ok !== true) throw new Error('Rejected by sheet');
  return true;
}

// { ok, queued } — queued:true means the row is safe on this device, awaiting sync.
export async function appendToSheet(execUrl, row, token) {
  if (!execUrl || !token) {
    await pushOutbox(row);
    return { ok: false, queued: true };
  }
  try {
    await post(execUrl, row, token);
    return { ok: true, queued: false };
  } catch {
    await pushOutbox(row);
    return { ok: false, queued: true };
  }
}

// Reads every row other devices appended. {rows, ok} — ok:false on any
// failure (offline, no token, not deployed yet); never throws.
export async function fetchRemoteRows(execUrl, token) {
  if (!execUrl || !token) return { rows: [], ok: false };
  try {
    const sep = execUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${execUrl}${sep}token=${encodeURIComponent(token)}`);
    if (!res.ok) return { rows: [], ok: false };
    const data = await res.json();
    const list = Array.isArray(data) ? data : data.rows;
    if (!Array.isArray(list)) return { rows: [], ok: false };
    const rows = list
      .filter((r) => r && typeof r.name === 'string' && r.name.trim() && typeof r.time === 'string')
      .map((r) => ({ name: r.name, time: r.time, device: r.device ?? '', webinar: r.webinar ?? '' }));
    return { rows, ok: true };
  } catch {
    return { rows: [], ok: false };
  }
}

// Full reset for the next session: wipes the shared Sheet (teacher already
// exported Excel first). POST-only with token. {ok} — never throws; ok:false means names return on next poll.
export async function clearSheet(execUrl, token) {
  if (!execUrl || !token) return { ok: false };
  try {
    const res = await fetch(execUrl, { method: 'POST', headers: HEADERS, body: JSON.stringify({ token, action: 'clear' }) });
    if (!res.ok) return { ok: false };
    const data = await res.json();
    return { ok: !!data && data.cleared === true };
  } catch {
    return { ok: false };
  }
}

// Sends queued rows oldest-first; rows that fail stay queued for the next attempt.
// shortcut: a permanently broken URL retries forever — teacher clears the queue via Clear list.
export async function flushOutbox(execUrl, token) {
  const queued = await loadOutbox();
  if (queued.length === 0) return { ok: true, queued: false, sent: 0 };
  if (!execUrl || !token) return { ok: false, queued: true, sent: 0 };
  const left = [];
  for (const row of queued) {
    try {
      await post(execUrl, row, token);
    } catch {
      left.push(row);
    }
  }
  await saveOutbox(left);
  return { ok: left.length === 0, queued: left.length > 0, sent: queued.length - left.length };
}
