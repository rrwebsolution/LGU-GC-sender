// Sends one message to each Messenger GC by controlling Edge (or Chrome) on this computer.
// The person logs in to Facebook themselves in the window that opens; the login is kept in PROFILE.
const path = require('path');
const os = require('os');
const fs = require('fs');

const PROFILE = path.join(os.homedir(), '.lgu-gc-sender', 'messenger-profile');
const BOX = '[aria-label="Message"][contenteditable="true"], div[role="textbox"][contenteditable="true"]';
const LOGIN = 'input[name="email"], input[name="pass"]';
const GAP = [5000, 10000]; // pause between GCs, in ms

const job = { running: false, stop: false, note: '', results: {} };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const short = e => String((e && e.message) || e).split('\n')[0].slice(0, 400);

// Waits, but ends early when Stop is pressed.
async function pause(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end && !job.stop) await sleep(200);
}

async function launch() {
  const { chromium } = require('playwright-core');
  let last;
  for (const channel of ['msedge', 'chrome']) {
    try {
      return await chromium.launchPersistentContext(PROFILE, { channel, headless: false, viewport: null });
    } catch (e) { last = e; }
  }
  throw new Error('Could not open Edge or Chrome. Close any window this app opened before and try again. (' + short(last) + ')');
}

const onLogin = async page => /\/login|\/checkpoint/.test(page.url()) || (await page.locator(LOGIN).count()) > 0;

// Waits up to 10 minutes for the person to log in. state is job or names: its note is shown on the page.
async function waitForLogin(page, state = job) {
  state.note = 'Log in to Facebook in the browser window that opened. It continues after you log in.';
  const end = Date.now() + 10 * 60 * 1000;
  while (Date.now() < end && !state.stop) {
    await sleep(1500);
    if (!(await onLogin(page).catch(() => true))) { state.note = ''; return; }
  }
  throw new Error(state.stop ? 'Stopped.' : 'Not logged in to Facebook after 10 minutes.');
}

async function clear(page, box) {
  await box.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await sleep(200);
}

// Compares the message box with the announcement.
// 'exact': same text and line breaks. 'loose': same letters, but emoji or spacing shown differently. null: different.
const norm = s => s.replace(/\r/g, '').replace(/ /g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n+/g, '\n').trim();
const bare = s => s.replace(/[\s​-‍️]/g, '').replace(/\p{Extended_Pictographic}/gu, '');
async function same(box, text) {
  const got = await box.innerText().catch(() => '');
  if (norm(got) === norm(text)) return 'exact';
  if (bare(got) && bare(got) === bare(text)) return 'loose';
  return null;
}

// Attaches the files to the message. Tries, in order: pasting them into the message box (like Ctrl+V),
// dropping them on it (like drag and drop), then Messenger's attach button or file field.
// Each way is checked: a preview of the files must appear, or nothing is sent.
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.heic': 'image/heic', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.pdf': 'application/pdf', '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.xls': 'application/vnd.ms-excel', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.ppt': 'application/vnd.ms-powerpoint', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.txt': 'text/plain', '.zip': 'application/zip' };

// A snapshot to tell whether an attachment appeared: picture previews, file names shown on the page,
// and how many elements the area around the message box has (an attachment preview adds some).
const snap = (box, names) => box.evaluate((el, names) => {
  let pics = document.querySelectorAll('img[src^="blob:"], video[src^="blob:"], [style*="blob:"]').length;
  const text = document.body.innerText;
  let named = 0;
  for (const nm of names) {
    const stem = nm.replace(/\.[^.]+$/, '');
    named += text.split(nm).length - 1;
    named += document.querySelectorAll(`[aria-label*="${CSS.escape(stem)}"], [title*="${CSS.escape(stem)}"]`).length;
  }
  let area = el;
  for (let i = 0; i < 6 && area.parentElement; i++) area = area.parentElement;
  return { pics, named, area: area.querySelectorAll('*').length };
}, names).catch(() => ({ pics: 0, named: 0, area: 0 }));

async function attach(page, box, files) {
  if (!files.length) return;
  const names = files.map(f => path.basename(f));
  let base;
  const mark = async () => { base = await snap(box, names); };
  // True as soon as anything shows the files were taken. Waits up to 8 seconds.
  const enough = async () => {
    for (let i = 0; i < 16; i++) {
      await sleep(500);
      const s = await snap(box, names);
      if (s.pics > base.pics || s.named > base.named || s.area - base.area >= 3) { await sleep(1000); return true; }
    }
    return false;
  };
  const data = files.map(f => ({ name: path.basename(f), type: MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', b64: fs.readFileSync(f).toString('base64') }));
  const give = how => box.evaluate((el, { data, how }) => {
    const dt = new DataTransfer();
    for (const d of data) {
      const bin = atob(d.b64), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      dt.items.add(new File([bytes], d.name, { type: d.type }));
    }
    if (how === 'paste') {
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    } else {
      for (const type of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
    }
  }, { data, how });

  // 1. Paste, like Ctrl+V.
  await box.click();
  await mark();
  await give('paste');
  if (await enough()) return wait(files);
  // 2. Drag and drop on the message box. Only tried when the paste changed nothing, so files are never added twice.
  await mark();
  await give('drop');
  if (await enough()) return wait(files);
  // 3. The attach button (it may be under a "more" button) or a file field.
  const put = async target => {
    try { await target(files); }
    catch (e) {
      if (!/single file|multiple/i.test(String(e && e.message))) throw e;
      for (const f of files) await target([f]);
    }
  };
  const ATTACH = '[aria-label*="ttach" i], [aria-label*="file" i], [aria-label*="photo" i]';
  for (const more of [null, '[aria-label*="more actions" i], [aria-label*="more options" i]']) {
    if (more) { const m = page.locator(more).first(); if (!(await m.count())) continue; await m.click().catch(() => {}); await sleep(800); }
    const btn = page.locator(ATTACH).filter({ hasNot: page.locator('input') }).first();
    if (await btn.count()) {
      try {
        await mark();
        await put(async list => {
          const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), btn.click()]);
          await chooser.setFiles(list);
        });
        if (await enough()) return wait(files);
      } catch { /* try the next way */ }
    }
    const input = page.locator('input[type="file"]').first();
    if (await input.count()) {
      try { await mark(); await put(list => input.setInputFiles(list)); if (await enough()) return wait(files); } catch { /* try the next way */ }
    }
  }
  // Nothing worked: report the buttons near the message box, to help fix this.
  const labels = await page.evaluate(() => [...new Set([...document.querySelectorAll('[role="main"] [aria-label], [role="main"] [role="button"]')]
    .map(e => e.getAttribute('aria-label')).filter(Boolean))].slice(-15).join(' | ')).catch(() => '');
  await clear(page, box).catch(() => {});
  throw new Error('Could not attach the files in this GC, so nothing was sent. Buttons seen: ' + (labels || 'none'));
}
// Give the files time to upload before sending.
const wait = files => sleep(Math.min(2000 + mb(files) * 1000, 60000));
const mb = files => files.reduce((n, f) => { try { return n + fs.statSync(f).size; } catch { return n; } }, 0) / 1e6;

async function sendOne(page, link, text, files = []) {
  await page.goto(link, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector(`${BOX}, ${LOGIN}`, { timeout: 45000 }).catch(() => {});
  if (await onLogin(page)) {
    await waitForLogin(page);
    await page.goto(link, { waitUntil: 'domcontentloaded', timeout: 45000 });
  }
  const box = page.locator(BOX).first();
  await box.waitFor({ state: 'visible', timeout: 45000 }).catch(() => {
    throw new Error('Could not find the message box. Check that the link opens this GC.');
  });
  await box.click();
  await sleep(300);
  await clear(page, box);
  if (text.trim()) await putText(page, box, text);
  if (files.length) {
    await attach(page, box, files);
    // Check again that attaching did not change the message.
    if (text.trim() && !(await same(box, text))) {
      throw new Error('The message changed after attaching the files, so it was not sent.');
    }
  }
  await box.click();
  await page.keyboard.press('Enter');
  await sleep(2500 + Math.min(mb(files) * 1000, 30000));
  const left = (await box.innerText().catch(() => '')).trim();
  if (left) throw new Error('The message is still in the box, so it may not have been sent.');
}

// Puts the message in the box exactly as written, and checks it.
async function putText(page, box, text) {
  // Paste the message exactly as written, like Ctrl+V.
  await box.evaluate((el, t) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', t);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
  await sleep(800);
  let check = await same(box, text);
  if (check !== 'exact') {
    // Paste did not work: type it instead. Shift+Enter makes a new line; Enter alone would send.
    await clear(page, box);
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (i) await page.keyboard.press('Shift+Enter');
      if (lines[i]) await page.keyboard.insertText(lines[i]);
    }
    await sleep(800);
    check = await same(box, text);
  }
  // Never send a message that differs from the announcement.
  if (!check) {
    await clear(page, box);
    throw new Error('The message in Messenger did not match your announcement, so it was not sent.');
  }
}

// items: [{ id, link, text }]; files: paths of files to attach in every GC.
async function run(items, files = []) {
  Object.assign(job, { running: true, stop: false, note: 'Opening the browser…', results: {} });
  for (const it of items) job.results[it.id] = { state: 'waiting' };
  let ctx;
  try {
    ctx = await launch();
    const page = ctx.pages()[0] || (await ctx.newPage());
    job.note = '';
    for (let i = 0; i < items.length && !job.stop; i++) {
      const it = items[i];
      job.results[it.id] = { state: 'sending' };
      try {
        await sendOne(page, it.link, it.text, files);
        job.results[it.id] = { state: 'sent', at: Date.now() };
      } catch (e) {
        job.results[it.id] = { state: 'failed', error: short(e) };
      }
      if (i < items.length - 1) await pause(GAP[0] + Math.random() * (GAP[1] - GAP[0]));
    }
  } catch (e) {
    job.note = short(e);
  } finally {
    for (const r of Object.values(job.results)) if (r.state === 'waiting' || r.state === 'sending') { r.state = 'failed'; r.error = job.stop ? 'Stopped before sending.' : 'Not sent.'; }
    if (ctx) await ctx.close().catch(() => {});
    if (job.stop && !job.note) job.note = 'Stopped.';
    job.running = false;
  }
}

// Reading GC names: opens each link and reads the GC's name from the page.
const names = { running: false, note: '', results: {} };

async function readName(page, link) {
  await page.goto(link, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector(`${BOX}, ${LOGIN}`, { timeout: 45000 }).catch(() => {});
  if (await onLogin(page)) {
    await waitForLogin(page, names);
    await page.goto(link, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForSelector(BOX, { timeout: 45000 }).catch(() => {});
  }
  // Try a few times while the GC header loads.
  for (let i = 0; i < 8; i++) {
    await sleep(1000);
    const n = await page.evaluate(() => {
      const clean = s => (s || '').replace(/\s+/g, ' ').trim();
      for (const el of document.querySelectorAll('[aria-label]')) {
        const m = el.getAttribute('aria-label').match(/^Conversation (?:titled|with) (.+)$/i);
        if (m) return clean(m[1]);
      }
      const t = clean(document.title.replace(/^\(\d+\)\s*/, '').split(' | ')[0]);
      if (t && !/^(messenger|facebook|chats?|messages?)$/i.test(t)) return t;
      const h = document.querySelector('[role="main"] h1, [role="main"] h2');
      return h ? clean(h.innerText) : '';
    }).catch(() => '');
    if (n) return n.slice(0, 100);
  }
  return '';
}

// items: [{ id, link }]
async function getNames(items) {
  Object.assign(names, { running: true, note: 'Opening the browser…', results: {} });
  for (const it of items) names.results[it.id] = { state: 'waiting' };
  let ctx;
  try {
    ctx = await launch();
    const page = ctx.pages()[0] || (await ctx.newPage());
    names.note = '';
    for (const it of items) {
      names.results[it.id] = { state: 'working' };
      try {
        const n = await readName(page, it.link);
        names.results[it.id] = n ? { state: 'done', name: n } : { state: 'failed', error: 'Could not find the GC name. Type it yourself.' };
      } catch (e) {
        names.results[it.id] = { state: 'failed', error: short(e) };
      }
      await sleep(1500);
    }
  } catch (e) {
    names.note = short(e);
  } finally {
    for (const r of Object.values(names.results)) if (r.state === 'waiting' || r.state === 'working') { r.state = 'failed'; r.error = 'Not checked.'; }
    if (ctx) await ctx.close().catch(() => {});
    names.running = false;
  }
}

module.exports = { job, run, stop: () => { job.stop = true; }, names, getNames };
