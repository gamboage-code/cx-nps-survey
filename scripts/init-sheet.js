// Writes the header row of the Eventos tab. Run once after creating the sheet and sharing it with the service account.
// Usage: GOOGLE_SERVICE_ACCOUNT_JSON='{...}' SHEET_ID=... node scripts/init-sheet.js   (or put them in .env and use dev-server's loader)
const fs = require('fs');
const path = require('path');
try {
  for (const line of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
} catch { /* ignore */ }
const { writeHeader } = require('../lib/sheets');
const { COLUMNS } = require('../lib/storage');
writeHeader(COLUMNS).then(() => console.log('Header written:', COLUMNS.length, 'columns')).catch((e) => { console.error(e.message); process.exit(1); });
