// Starts the local app by itself when you log in to Windows, hidden (no terminal window).
//   npm run autostart:on   set it up and start the app now
//   npm run autostart:off  remove it and stop the app
const fs = require('fs');
const path = require('path');
const { execSync, spawn } = require('child_process');

if (process.platform !== 'win32') { console.log('Auto-start is only set up for Windows.'); process.exit(1); }

const root = __dirname;
const port = Number(process.env.PORT) || 3000;
const startup = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
const script = path.join(startup, 'Multiple GC sender.vbs');
const oldScript = path.join(startup, 'LGU GC sender.vbs'); // name used before the app was renamed
const logDir = path.join(process.env.LOCALAPPDATA || root, 'lgu-gc-sender');
const log = path.join(logDir, 'server.log');
const vbs = s => s.replace(/"/g, '""');

// The process id listening on the app's port, if it is node.
function running() {
  try {
    const line = execSync('netstat -ano -p TCP', { encoding: 'utf8' }).split(/\r?\n/)
      .find(l => new RegExp(`(127\\.0\\.0\\.1|0\\.0\\.0\\.0):${port}\\s+\\S+\\s+LISTENING`).test(l));
    if (!line) return null;
    const pid = line.trim().split(/\s+/).pop();
    const task = execSync(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`, { encoding: 'utf8' });
    return /node\.exe/i.test(task) ? pid : null;
  } catch { return null; }
}

const mode = process.argv[2];
// Remove the startup file made under the old name.
if (fs.existsSync(oldScript)) fs.unlinkSync(oldScript);

if (mode === 'on') {
  fs.mkdirSync(logDir, { recursive: true });
  const cmd = `cmd /c cd /d "${root}" && set NO_OPEN=1&& set PORT=${port}&& "${process.execPath}" server.js >> "${log}" 2>&1`;
  fs.writeFileSync(script, [
    "' Starts Multiple GC sender hidden at log in. Made by: npm run autostart:on",
    'CreateObject("WScript.Shell").Run "' + vbs(cmd) + '", 0, False',
    '',
  ].join('\r\n'));
  console.log('Auto-start is on. The app starts by itself, hidden, each time you log in to Windows.');
  if (running()) console.log(`The app is already running on port ${port}.`);
  else {
    spawn('wscript.exe', [script], { detached: true, stdio: 'ignore' }).unref();
    console.log(`Started it now at http://localhost:${port}`);
  }
  console.log('Log file: ' + log);
} else if (mode === 'off') {
  if (fs.existsSync(script)) { fs.unlinkSync(script); console.log('Auto-start is off.'); }
  else console.log('Auto-start was not on.');
  const pid = running();
  if (pid) {
    try { execSync(`taskkill /PID ${pid} /F`, { stdio: 'ignore' }); console.log(`Stopped the app (it was running on port ${port}).`); }
    catch { console.log(`Could not stop the app on port ${port}. Close it in Task Manager (node.exe).`); }
  }
} else {
  console.log('Use: npm run autostart:on  or  npm run autostart:off');
}
