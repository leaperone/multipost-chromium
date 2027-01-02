import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { build, dataDirectory, start } from './driver.mjs';
import { accounts, site, writeExtension } from './fixtures.mjs';

const name = 'verify-' + randomUUID();
const folder = dataDirectory(name);
const evidence = resolve(process.env.MP_EVIDENCE || join(build, 'evidence'));
mkdirSync(evidence, { recursive: true });
const report = { name, checks: [], launches: [], extensions: {} };
function record(check, result) {
  report.checks.push({ check, result });
  writeFileSync(join(evidence, 'verification.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(check, JSON.stringify(result));
}

async function waitFor(label, check) {
  const until = Date.now() + 20000;
  let last;
  do {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await sleep(120);
  } while (Date.now() < until);
  throw new Error('Timed out waiting for ' + label, { cause: last });
}

const { server, origin } = await site();
const ids = Object.keys(accounts);
const third = 'Review_3';
let app;
const command = (method, params) => app.spaces(method, params);
const test = (op, params) => command('test', { op, ...params });
const current = () => command('getCurrentProfile');
const tabs = (state, id) => state.profiles.find(p => p.id === id).tabs;
const select = profile => command('switchProfile', { profile });
const open = (profile, path) => command('openTab', { profile, url: origin + path });
const activate = (profile, targetId) => command('activateTab', { profile, targetId });
const close = (profile, targetId) => command('closeTab', { profile, targetId });
const website = `(() => ({
  account: document.querySelector('#account')?.textContent,
  ids: Array.from(document.querySelectorAll('#addons span'), el => el.dataset.id),
  bridge: typeof window.webkit?.messageHandlers?.spaces,
  probe: document.querySelector('#addons span')?.dataset.probe,
  memo: document.querySelector('#draft')?.value,
  y: scrollY, nonce: window.sessionNonce
}))()`;

async function launch() {
  app = await start(name, true);
  const state = await command('listProfiles');
  assert.equal(state.profiles.length, 3);
  assert.equal(app.version.apiVersion, 1);
  assert(app.version.maxProfiles >= 3);
  const contexts = state.profiles.map(p => p.browserContextId);
  assert(contexts.every(Boolean) && new Set(contexts).size === 3);
  assert.equal(existsSync(join(folder, 'DevToolsActivePort')), false);
  const listeners = spawnSync('/usr/sbin/lsof',
    ['-nP', '-a', '-p', String(app.pid), '-iTCP', '-sTCP:LISTEN', '-Fn'], { encoding: 'utf8' });
  assert.equal(listeners.status, 1, 'Unexpected TCP listener or lsof failure: ' + listeners.stdout);
  assert(!listeners.stderr, listeners.stderr);
  assert.equal((await command('ensureProfile', { profile: 'work' })).profiles.length, 3);
  for (const profile of ['', '../invalid', 'x'.repeat(49)])
    await assert.rejects(command('ensureProfile', { profile }), /Invalid profile ID/);
  await assert.rejects(command('openTab', { profile: 'work', url: 'data:text/plain,blocked' }), /Unsupported/);
  report.launches.push({ pid: app.pid, product: app.info.product, contexts });
  record('three contexts', report.launches.at(-1));
  return state;
}

async function shutdown() {
  const result = await app.stop();
  app = undefined;
  assert.deepEqual(result, { code: 0, signal: null });
  record('clean exit', result);
}

async function attach(profile, targetId) {
  const { targetInfo } = await app.call('Target.getTargetInfo', { targetId });
  const ctx = (await current()).profiles.find(p => p.id === profile);
  assert.equal(targetInfo.browserContextId, ctx.browserContextId);
  const { sessionId } = await app.call('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => app.call(method, params, sessionId);
  await send('Runtime.enable');
  await assert.rejects(send('MultiPost.switchProfile', { profile: 'work' }), /found|allowed|method/i);
  async function evaluate(expression) {
    const reply = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.text);
    return reply.result.value;
  }
  return { evaluate, send, targetId, sessionId };
}

async function assertBinding(page) {
  const token = randomUUID();
  const seen = [];
  const collect = e => {
    const { sessionId, params } = e.detail;
    if (sessionId === page.sessionId && params.name === 'checkGlobal') seen.push(params.payload);
  };
  app.events.addEventListener('Runtime.bindingCalled', collect);
  try {
    await page.send('Runtime.addBinding', { name: 'checkGlobal' });
    await page.evaluate('window.checkGlobal(' + JSON.stringify(token) + ')');
    await waitFor('bindingCalled before navigation', () => seen.includes(token));
    const previous = await page.evaluate('performance.timeOrigin');
    await page.send('Page.reload');
    await waitFor('a new document', async () => await page.evaluate(
      'performance.timeOrigin !== ' + previous + ' && document.readyState === "complete"'));
    await page.evaluate('window.checkGlobal("after reload")');
    await waitFor('global binding in new document', () => seen.includes('after reload'));
    record('Runtime.enable and unscoped addBinding', { received: seen.length });
  } finally {
    app.events.removeEventListener('Runtime.bindingCalled', collect);
  }
}

async function assertIdentity(page, profile) {
  const observed = await waitFor(profile + ' login and extension', async () => {
    const data = await page.evaluate(website);
    return data.account === accounts[profile].name && data.ids.length && data;
  });
  assert.deepEqual(observed.ids, [report.extensions[profile]]);
  assert.equal(observed.bridge, 'undefined');
  return observed;
}

async function probe(profile, number) {
  const p = await waitFor(profile + ' active window', async () => {
    const state = await test('probe');
    return state.current === profile && state.visible && (!state.appActive || state.key) &&
      state.pageWindow > 0 && state;
  });
  assert(p.sameWidget && p.viewMatches && p.profileMatches && p.browserMatches,
    'Native lookup mismatch ' + JSON.stringify(p));
  assert.equal(p.pageWindow, p.windowNumber);
  assert.equal(p.sidebarWindow, p.windowNumber);
  assert(p.sidebarWidth > 0 && p.sidebarWidth === p.clientInset);
  if (number) assert.equal(p.windowNumber, number);
  record('NSWindow and active command target', {
    profile, window: p.windowNumber, page: p.pageWindow, sidebar: p.sidebarWindow,
    key: p.key, appActive: p.appActive,
  });
  return p.windowNumber;
}

async function screenshot(profile, number) {
  await probe(profile, number);
  await waitFor('rendered sidebar for ' + profile,
    () => app.live.rendered === profile && app.live.points[profile]);
  await sleep(300);
  const path = join(evidence, profile + '.png');
  execFileSync('/usr/sbin/screencapture', ['-x', '-o', '-l' + number, path]);
  const image = readFileSync(path);
  assert.equal(image.toString('hex', 0, 8), '89504e470d0a1a0a');
  assert(image.readUInt32BE(16) >= 600 && image.readUInt32BE(20) >= 320);
  const width = image.readUInt32BE(16);
  const height = image.readUInt32BE(20);
  const { sidebarWidth, windowWidth } = await test('probe');
  // Hit testing can succeed even when the compositor covers the entire sidebar.
  // Inspect pixels inside the navigation area, excluding the native title bar.
  const scale = width / windowWidth;
  const size = String(Math.floor((sidebarWidth - 32) * scale / 4) * 4);
  const crop = join(folder, 'sidebar-check.bmp');
  const colors = new Set();
  try {
    execFileSync('/usr/bin/sips', ['-c', size, size, '--cropOffset',
      String(Math.round(46 * scale)), String(Math.round(16 * scale)),
      '-s', 'format', 'bmp', path, '--out', crop]);
    const bmp = readFileSync(crop);
    const stride = bmp.readUInt16LE(28) / 8;
    assert(stride === 3 || stride === 4);
    for (let i = bmp.readUInt32LE(10); i + stride <= bmp.length; i += stride)
      colors.add(bmp.readUIntLE(i, 3));
  } finally {
    rmSync(crop, { force: true });
  }
  assert(colors.size >= 16, 'Sidebar is blank in ' + profile + ' capture');
  record('window capture', { profile, width, height, sidebarWidth, colors: colors.size });
}

async function keyboard(number) {
  const before = await current();
  const personal = tabs(before, 'personal').map(t => t.targetId);
  const count = tabs(before, 'work').length;
  assert.equal((await test('probe')).locationFocused, false);
  for (const [op, delta] of [['cmdL', 0], ['cmdT', 1], ['cmdW', 0], ['menuNew', 1], ['cmdW', 0]]) {
    await test(op);
    await waitFor(op, async () => {
      const state = await test('probe');
      return tabs(state, 'work').length === count + delta && (op !== 'cmdL' || state.locationFocused);
    });
    const state = await current();
    assert.deepEqual(tabs(state, 'personal').map(t => t.targetId), personal);
    assert.equal(state.current, 'work');
    assert.equal(state.windowNumber, number);
    record(op, { work: count + delta, personal: personal.length });
  }
}

async function eventChecks() {
  const changed = (label, check) => waitFor(label, () => {
    const snapshot = app.live.state;
    return snapshot?.profiles.length === 3 && check(snapshot);
  });
  await changed('profile load event', state => state.profiles.some(p => p.id === third));
  await select(third);
  await changed('profile switch event', state => state.current === third);
  const { targetId } = await open(third, '/notes/' + third);
  const selected = state => tabs(state, third).find(t => t.targetId === targetId);
  await changed('tab created and selected', state => selected(state)?.active);
  const page = await attach(third, targetId);
  await waitFor('third profile document', async () => (await page.evaluate(website)).account === '未登录');
  await page.evaluate("document.title = 'Changed title'");
  await changed('title changed', state => selected(state)?.title === 'Changed title');
  await page.evaluate("location.hash = 'changed'");
  await changed('URL changed', state => selected(state)?.url.endsWith('#changed'));
  const original = tabs(await current(), third)[0];
  await test('moveFirstToLast');
  await changed('tab moved', state => tabs(state, third).at(-1).targetId === original.targetId);
  await activate(third, original.targetId);
  await changed('selection changed', state => !selected(state)?.active);
  await close(third, targetId);
  await changed('tab removed', state => !selected(state));
  await command('subscribe', { enabled: false });
  const count = app.live.changes;
  await select('personal');
  await sleep(250);
  assert.equal(app.live.changes, count);
  await command('subscribe', { enabled: true });
  await select('work');
  await changed('resubscribed', state => state.current === 'work');
  record('API, profile, selection, move, title, URL, close and subscription', app.version);
}

async function withoutSidebar() {
  app = await start(name, true, { withSidebar: false });
  await select('work');
  const state = await test('probe');
  assert.equal(state.sidebarWidth, 0);
  assert.equal(state.clientInset, 0);
  assert.equal(state.sidebarWindow, 0);
  assert.equal(state.current, 'work');
  await assert.rejects(command('postSidebarMessage', { message: {} }), /Sidebar unavailable/);
  record('optional host', { width: state.sidebarWidth, current: state.current });
  await shutdown();
}

async function restore(capture = false) {
  const state = await launch();
  for (const profile of ids) {
    await select(profile);
    const restored = await waitFor(profile + ' restored tabs', async () => {
      const items = tabs(await current(), profile);
      return items.length === 2 && items.find(t => t.url === origin + '/') &&
        items.find(t => t.url === origin + '/notes/' + profile) && items;
    });
    const home = restored.find(t => t.url === origin + '/');
    await activate(profile, home.targetId);
    await assertIdentity(await attach(profile, home.targetId), profile);
    if (capture) await screenshot(profile, state.windowNumber);
    else await probe(profile, state.windowNumber);
    record('restored without reinstalling or logging in', { profile, tabs: restored.length });
  }
}

try {
  await launch();
  await eventChecks();
  await select('personal');
  for (const profile of ids) {
    writeExtension(folder, profile, origin);
    const { id } = await test('installFixture', { profile });
    report.extensions[profile] = id;
  }
  assert.notEqual(report.extensions.personal, report.extensions.work);
  const audit = await open('personal', '/probe');
  await sleep(800);
  const outsider = await attach('personal', audit.targetId);
  const denied = await waitFor('third-party extension command denial',
    async () => (await outsider.evaluate(website)).probe);
  assert.match(denied, /^denied: /);
  assert.equal((await current()).current, 'personal');
  record('ordinary extension denied', denied);
  await close('personal', audit.targetId);

  const pages = {};
  const saved = {};
  for (const profile of ids) {
    await select(profile);
    const previous = tabs(await current(), profile);
    await open(profile, '/notes/' + profile);
    const { targetId } = await open(profile, '/');
    for (const tab of previous) await close(profile, tab.targetId);
    const page = pages[profile] = await attach(profile, targetId);
    await waitFor('login form', async () => (await page.evaluate(website)).account === '未登录');
    if (profile === 'personal') await assertBinding(page);
    await page.evaluate(`document.querySelector('#login').action = '/login?account=${profile}';
      document.querySelector('#login').requestSubmit()`);
    await assertIdentity(page, profile);
    await page.evaluate(`document.querySelector('#draft').value = '${accounts[profile].name}的周末手记';
      window.sessionNonce = crypto.randomUUID(); window.scrollTo(0, ${profile === 'work' ? 317 : 211})`);
    const data = saved[profile] = await page.evaluate(website);
    assert(data.y > 0 && data.nonce);
    record('isolated site and extension', {
      profile, origin, account: data.account, extensions: data.ids, scroll: data.y,
    });
  }
  await assert.rejects(activate('work', pages.personal.targetId), /not in this profile/);
  await select('personal');
  const number = await probe('personal');
  assert.deepEqual(await assertIdentity(pages.personal, 'personal'), saved.personal);
  const point = await waitFor('sidebar work coordinates', () => app.live.points.work);
  const clicks = app.live.actions;
  await test('clickSidebar', point);
  await waitFor('sidebar action via the driver', () => app.live.actions > clicks);
  await probe('work', number);
  record('work selected via sidebar mouse events', true);
  await test('background');
  await probe('work', number);
  record('background Show and Activate preserved selection', true);
  assert.deepEqual(await assertIdentity(pages.work, 'work'), saved.work);
  await keyboard(number);
  await activate('work', pages.work.targetId);
  assert.deepEqual(await assertIdentity(pages.work, 'work'), saved.work);
  await select('personal');
  assert.deepEqual(await assertIdentity(pages.personal, 'personal'), saved.personal);
  record('form, scroll position and JS nonce retained', true);
  await select('work');
  await shutdown();
  // Capture the restored accounts and extensions on the same new window.
  // WebKit can drop the backing surface of a long-occluded window on macOS.
  await restore(true);
  await test('closeWindow');
  await waitFor('work window closed', async () =>
    app.exited || (await current()).profiles.length === 0);
  record('closed shared window while work was active', true);
  await shutdown();
  await restore();
  await shutdown();
  await withoutSidebar();
  record('complete', true);
} catch (error) {
  record('failed', error.message);
  throw error;
} finally {
  if (app) await app.stop();
  server.close();
  server.closeAllConnections();
}
