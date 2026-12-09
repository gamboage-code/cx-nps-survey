// Loads the Google service-account key into Vercel (production) without printing it.
// Usage: node scripts/set-google-creds.js "C:\path\to\key.json"
// Prints only the service account's e-mail, which is the address the sheet must be shared with (as editor).
const fs = require('fs');
const { spawnSync } = require('child_process');

const file = process.argv[2];
if (!file) { console.error('Falta la ruta del archivo JSON de la clave.'); process.exit(1); }
const key = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
if (key.type !== 'service_account' || !key.client_email || !key.private_key) { console.error('Ese archivo no parece una clave de cuenta de servicio.'); process.exit(1); }

const run = (args, input) => spawnSync('npx.cmd', ['vercel', ...args], { input, encoding: 'utf8', shell: true, cwd: __dirname + '/..' });
run(['env', 'rm', 'GOOGLE_SERVICE_ACCOUNT_JSON', 'production', '--yes']); // ok if it did not exist
const r = run(['env', 'add', 'GOOGLE_SERVICE_ACCOUNT_JSON', 'production'], JSON.stringify(key));
if (r.status !== 0) { console.error('Vercel rechazó la variable.'); process.exit(1); }
console.log('Clave cargada en Vercel. Compartí la hoja como editor con: ' + key.client_email);
