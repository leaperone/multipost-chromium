import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

export const build = resolve(process.env.MP_BUILD_DIR || fileURLToPath(new URL('../.artifacts/chromium-proto/build', import.meta.url)));
const executable = join(build, 'src/out/Default/Chromium.app/Contents/MacOS/Chromium');
const sidebar = fileURLToPath(new URL('./sidebar.html', import.meta.url));

export function dataDirectory(name) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error('Invalid data directory name');
  const root = join(build, 'prototype');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const marker = join(dir, '.spaces-test-data');
  if (realpathSync(dir) !== join(realpathSync(root), name) ||
      (!existsSync(marker) && readdirSync(dir).length)) {
    throw new Error('Refusing to use an existing browser profile');
  }
  if (!existsSync(marker)) writeFileSync(marker, '', { flag: 'wx' });
  return dir;
}

// CDP uses UTF-8 JSON records terminated by a zero byte on inherited pipes.
export async function* records(stream) {
  let buffer = Buffer.alloc(0);
  for await (const bytes of stream) {
    buffer = buffer.length ? Buffer.concat([buffer, bytes]) : bytes;
    for (let end; (end = buffer.indexOf(0)) !== -1;) {
      const frame = buffer.subarray(0, end);
      buffer = buffer.subarray(end + 1);
      if (frame.length) yield JSON.parse(frame.toString());
    }
    if (buffer.length > 16 * 1024 * 1024) throw new Error('Oversized CDP message');
  }
  if (buffer.length) throw new Error('Truncated CDP message');
}

export async function start(name, test = false) {
  const dir = dataDirectory(name);
  const args = [
    '--user-data-dir=' + dir, '--profile-directory=Default', '--use-mock-keychain',
    '--no-first-run', '--no-default-browser-check', '--no-startup-window',
    '--disable-background-mode', '--disable-background-networking', '--disable-sync',
    '--remote-debugging-pipe', '--multipost-spaces=' + sidebar,
    ...(test ? ['--multipost-test'] : []),
  ];
  const child = spawn(executable, args, {
    stdio: ['ignore', 'ignore', 'inherit', 'pipe', 'pipe'],
  });
  const exit = once(child, 'exit').then(([code, signal]) => ({ code, signal }));
  const requests = new Map();
  const events = new EventTarget();
  const sink = child.stdio[3];
  let next = 0;
  let failure;
  function disconnect(reason) {
    failure ??= reason;
    for (const call of requests.values()) call.reject(failure);
    requests.clear();
  }
  sink.on('error', disconnect);
  child.on('error', disconnect);
  async function receive() {
    for await (const message of records(child.stdio[4])) {
      if (message.method) {
        events.dispatchEvent(new CustomEvent(message.method, { detail: message }));
        continue;
      }
      const pending = requests.get(message.id);
      if (!pending) continue;
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    }
    disconnect(new Error('CDP pipe closed'));
  }
  receive().catch(disconnect);

  async function call(method, params = {}, sessionId) {
    if (failure) throw failure;
    const id = ++next;
    const pending = Promise.withResolvers();
    requests.set(id, pending);
    const timer = setTimeout(() => pending.reject(new Error('No reply for ' + method)), 30000);
    try {
      sink.write(JSON.stringify({ method, params, sessionId, id }) + '\0');
      return await pending.promise;
    } finally {
      clearTimeout(timer);
      requests.delete(id);
    }
  }

  async function stop() {
    if (!failure) await call('Browser.close').catch(() => {});
    const result = await Promise.race([exit, sleep(15000, null, { ref: false })]);
    if (result) return result;
    child.kill('SIGKILL');
    await exit;
    throw new Error('Chromium failed to exit gracefully');
  }

  const spaces = (action, params) => call('MultiPost.' + action, params);
  try {
    const info = await call('Browser.getVersion');
    if (!info.product.endsWith('/150.0.7871.186')) throw new Error('Unexpected build ' + info.product);
    for (const profile of ['personal', 'work']) await spaces('ensureProfile', { profile });
    return {
      call, spaces, events, dir, pid: child.pid, exit, stop, info,
      get exited() { return child.exitCode !== null || child.signalCode !== null; },
    };
  } catch (error) {
    if (child.pid) await stop();
    else await exit.catch(() => {});
    throw error;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const app = await start('demo');
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => void app.stop());
  console.log(await app.spaces('listProfiles'));
  const { code, signal } = await app.exit;
  if (code !== 0) throw new Error('Browser exited with ' + (signal || code));
}
