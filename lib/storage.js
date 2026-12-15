// Event log. One row per step of a response; Google Sheets when configured, a local JSONL file otherwise.
// The row is append-only: to see "one row per response", the Respuestas tab collapses by response_id.
const fs = require('fs');
const path = require('path');
const sheets = require('./sheets');
const kv = require('./kv');

// With Upstash connected, every row goes to a queue (one list per tab) and api/flush.js sends them to the sheet in batches every minute:
// the sheet takes one write at a time, so thousands of customers answering together would otherwise lose rows. Without Upstash, or if
// the queue fails, the row goes straight to the sheet as before.
const queueKey = (tabName) => kv.key('q:' + tabName);
async function enqueue(row, tabName) {
  if (!kv.enabled()) return false;
  try { await kv.cmd('RPUSH', queueKey(tabName), JSON.stringify(row)); return true; }
  catch (err) { console.error('[storage] queue failed, writing directly:', err.message); return false; }
}

const COLUMNS = [
  'timestamp', 'response_id', 'step', 'brand', 'lang', 'country',
  'account_id', 'account_id_missing', 'email', 'rol',
  'score', 'segment',
  'comment', 'comment_words',
  'motivo_id', 'motivo_label', 'confidence', 'followup_shown',
  'motivo_confirmed', 'submotivo_id', 'submotivo_label', 'other_text',
  'needs_support', 'support_reason', 'needs_commercial', 'commercial_reason',
  'review_target', 'classifier',
  'commercial_type', 'account_country', 'account_plan',
  // Added 2026-12-10: everything the customer values / dislikes (topic ids, "|"-separated), what the follow-up asked about
  // (negative, positive, feature or empty) and whether they asked for a function the system does not have.
  'positive_ids', 'negative_ids', 'followup_kind', 'feature_request',
];

// Work queue for the people who review flagged answers: one row per (response, team). The review columns (revision, ticket, notas)
// are filled by hand in the sheet and are not written here.
const ACTION_COLUMNS = ['timestamp', 'response_id', 'team', 'type', 'reason', 'country', 'account_id', 'email', 'plan', 'score', 'comment'];
const ACTIONS_TAB = process.env.ACTIONS_TAB || 'Acciones';

// Numbers and booleans keep their type (so the sheet can average scores); everything else is text.
const cell = (v) => (v === undefined || v === null ? '' : typeof v === 'number' || typeof v === 'boolean' ? v : String(v));

async function record(event) {
  const row = COLUMNS.map((c) => cell(event[c]));
  if (await enqueue(row, sheets.tab())) return { stored: 'queue' };
  if (sheets.enabled()) {
    try { await sheets.append(row); return { stored: 'sheets' }; }
    catch (err) { console.error('[storage] sheets failed:', err.message); }
  }
  // Local file: development, or last resort if Sheets is down (on Vercel only /tmp is writable).
  try {
    const dir = process.env.VERCEL ? '/tmp' : path.join(__dirname, '..', 'data');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'events.jsonl'), JSON.stringify(Object.fromEntries(COLUMNS.map((c, i) => [c, row[i]]))) + '\n');
    return { stored: 'file' };
  } catch (err) {
    console.error('[storage] file failed:', err.message);
    return { stored: false };
  }
}

async function recordAction(action) {
  const row = ACTION_COLUMNS.map((c) => cell(action[c]));
  if (await enqueue(row, ACTIONS_TAB)) return { stored: 'queue' };
  if (sheets.enabled()) {
    try { await sheets.append(row, ACTIONS_TAB); return { stored: 'sheets' }; }
    catch (err) { console.error('[storage] actions failed:', err.message); }
  }
  try {
    const dir = process.env.VERCEL ? '/tmp' : path.join(__dirname, '..', 'data');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'actions.jsonl'), JSON.stringify(Object.fromEntries(ACTION_COLUMNS.map((c, i) => [c, row[i]]))) + '\n');
    return { stored: 'file' };
  } catch (err) {
    console.error('[storage] actions file failed:', err.message);
    return { stored: false };
  }
}

module.exports = { record, recordAction, COLUMNS, ACTION_COLUMNS, ACTIONS_TAB, queueKey };
