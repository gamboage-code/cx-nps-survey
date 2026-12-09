// Loads KEY=value pairs into process.env (no dependency). Real environment variables always win.
// Looked up in order: the file named by ENV_FILE, the project's .env, then .nps-fudo.env in the user's home folder.
// The home-folder file is the safe place for the API key: the project folder may be synced to OneDrive.
const fs = require('fs');
const os = require('os');
const path = require('path');

function loadEnv() {
  const candidates = [process.env.ENV_FILE, path.join(__dirname, '..', '.env'), path.join(os.homedir(), '.nps-fudo.env')].filter(Boolean);
  const loaded = [];
  for (const file of candidates) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    loaded.push(file);
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
  return loaded;
}

module.exports = { loadEnv };
