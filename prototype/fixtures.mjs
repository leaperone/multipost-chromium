import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const accounts = {
  personal: { name: '林夏', extension: '个人摘录', color: '#216850' },
  work: { name: '编辑部', extension: '团队校对', color: '#31549d' },
};

export async function site() {
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    const id = request.headers.cookie?.match(/(?:^|; )account=(personal|work)(?:;|$)/)?.[1];
    response.setHeader('Cache-Control', 'no-store');
    if (request.method === 'POST' && url.pathname === '/login') {
      const account = url.searchParams.get('account');
      if (!Object.hasOwn(accounts, account)) return response.writeHead(400).end();
      response.writeHead(303, {
        'Set-Cookie': 'account=' + account + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400',
        Location: '/',
      }).end();
      return;
    }
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.end(`<!doctype html><html lang="zh-CN">
      <meta charset="utf-8"><title>${url.pathname === '/' ? '写作台' : '资料夹'} · 岸边周刊</title>
      <style>
        * { box-sizing:border-box }
        body { margin:0; min-height:2200px; color:#24292c; background:#faf9f6; font:16px -apple-system, sans-serif }
        header, main { padding:24px 7%; display:flex; align-items:center; gap:18px }
        header { background:#233739; color:white; position:sticky; top:0; z-index:1 }
        header b { flex:1; font-size:20px }
        main { flex-direction:column; align-items:stretch; position:sticky; top:78px; max-width:860px; margin:auto }
        h1 { margin:18px 0 0; font-family:serif; font-size:32px }
        #addons { display:flex; gap:12px }
        #addons span { padding:8px 14px; border-radius:7px; color:white }
        textarea { font:inherit; line-height:1.6; border:1px solid #ced2cf; padding:20px; border-radius:8px; resize:none }
      </style>
      <header><b>岸边周刊</b>当前账号 <strong id="account">${accounts[id]?.name || '未登录'}</strong></header>
      <main>
        <h1>周末手记</h1>
        <form id="login" method="post" action="/login" ${id ? 'hidden' : ''}><button>登录</button></form>
        <div id="addons"></div>
        <label for="draft">未发布的草稿</label>
        <textarea rows="6" id="draft"></textarea>
      </main></html>`);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, origin: 'http://127.0.0.1:' + server.address().port };
}

export function writeExtension(dir, profile, origin) {
  const fixture = accounts[profile];
  const folder = join(dir, 'fixtures', profile);
  mkdirSync(folder, { recursive: true });
  const manifest = {
    manifest_version: 3, name: fixture.extension, version: '1.0',
    action: { default_title: fixture.extension },
    permissions: ['debugger'],
    background: { service_worker: 'worker.js' },
    content_scripts: [{ matches: ['http://127.0.0.1/*'], js: ['marker.js'] }],
  };
  writeFileSync(join(folder, 'manifest.json'), JSON.stringify(manifest));
  writeFileSync(join(folder, 'marker.js'), `
    if (location.origin === ${JSON.stringify(origin)}) {
      const badge = document.createElement('span');
      badge.textContent = '扩展 · ' + chrome.runtime.getManifest().name;
      badge.style.background = '${fixture.color}';
      badge.dataset.id = chrome.runtime.id;
      document.getElementById('addons').append(badge);
      if (location.pathname === '/probe') {
        chrome.runtime.sendMessage('probe').then(result => badge.dataset.probe = result);
      }
    }
  `);
  writeFileSync(join(folder, 'worker.js'), `
    chrome.runtime.onMessage.addListener((message, sender, respond) => {
      if (message !== 'probe' || sender.url !== ${JSON.stringify(origin + '/probe')}) return;
      const target = {tabId: sender.tab.id};
      (async () => {
        await chrome.debugger.attach(target, '1.3');
        try {
          await chrome.debugger.sendCommand(target, 'MultiPost.switchProfile', {profile: 'work'});
          return 'unexpected access';
        } catch (error) {
          return 'denied: ' + error.message;
        } finally {
          await chrome.debugger.detach(target);
        }
      })().then(respond, error => respond('probe failed: ' + error.message));
      return true;
    });
  `);
}
