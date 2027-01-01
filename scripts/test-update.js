'use strict';
/** 자동 업데이트 시험. 업데이트 모듈만 가짜로 바꾸고 나머지는 진짜 프로그램이다. */
const { app, BrowserWindow, Menu, dialog, powerMonitor } = require('electron');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-upd-'));
app.setPath('userData', dir);
Object.defineProperty(app, 'isPackaged', { value: true });
const fake = new EventEmitter();
const calls = [];
fake.checkForUpdates = () => { calls.push('check'); return Promise.resolve({}); };
fake.quitAndInstall = (...a) => calls.push('install ' + a.join());
const real = require.resolve('electron-updater');
require.cache[real] = { id: real, filename: real, loaded: true, exports: { autoUpdater: fake } };
let idle = 0;
const boxes = [];
let answer = 1;
dialog.showMessageBox = async (...a) => { boxes.push(a.at(-1).message); return { response: answer }; };
let lastMenu = null;
const build = Menu.buildFromTemplate;
Menu.buildFromTemplate = (t) => { const m = build(t); m.popup = () => { lastMenu = m; }; return m; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(more)); };
const realNow = Date.now;
require('../src/main.js');
app.whenReady().then(async () => {
  powerMonitor.getSystemIdleTime = () => idle;
  await wait(2000);
  const pet = BrowserWindow.getAllWindows().find((w) => w.getTitle().includes('캐릭터'));
  const run = (c) => pet.webContents.executeJavaScript(c, true);
  const label = async () => { await run('claudePet.petContextMenu()'); await wait(60); return lastMenu.items.find((i) => /버전|업데이트/.test(i.label)); };
  const installs = () => calls.filter((c) => c.startsWith('install')).length;
  const config = () => JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));

  check('메뉴에 업데이트 확인', /업데이트 확인 \(\d/.test((await label()).label), (await label()).label);
  (await label()).click(); await wait(60);
  check('누르면 확인하러 감', calls.includes('check') && (await label()).enabled === false);
  fake.emit('update-not-available', {}); await wait(60);
  check('최신이면 알려 줌', boxes.at(-1)?.startsWith('최신 버전입니다'), boxes);
  (await label()).click(); fake.emit('error', new Error('net')); await wait(60);
  check('실패하면 알려 줌', boxes.at(-1)?.startsWith('업데이트를 확인하지 못했습니다'), boxes);

  const fan = BrowserWindow.getAllWindows().find((w) => w.getTitle().includes('고르기'));
  await run('claudePet.petClick()'); await fan.webContents.executeJavaScript(`document.getElementById('claude').click()`); await wait(300); // 대화창을 연다
  const before = boxes.length;
  fake.emit('update-available', { version: '9.0.0' }); await wait(60);
  check('받는 중 표시', (await label()).label === '새 버전 9.0.0 받는 중…');
  fake.emit('update-downloaded', { version: '9.0.0' }); await wait(60);
  check('대화창이 열려 있으면 바꾸지 않고 말도 걸지 않음', installs() === 0 && boxes.length === before, calls);
  check('메뉴에 바꾸기', (await label()).label === '새 버전 9.0.0으로 바꾸기');
  (await label()).click(); await wait(60);
  check('나중에를 고르면 그대로', boxes.at(-1).includes('9.0.0') && installs() === 0);
  await run('claudePet.petClick()'); await run('claudePet.petClick()'); await wait(200); // 단추로 접고 닫는다
  fake.emit('update-downloaded', { version: '9.0.0' });
  check('방금 닫았으면 바꾸지 않음', installs() === 0);
  idle = 9999; Date.now = () => realNow() + 31 * 60000; await wait(16000); // 자리를 비우고 30분이 지남
  fake.emit('update-downloaded', { version: '9.0.0' });
  check('자리를 비우면 조용히 바꿈', installs() === 1 && calls.at(-1) === 'install true,true', calls);
  check('시도한 횟수를 남김', config().updateTries.count === 1 && config().updateTries.version === '9.0.0', config().updateTries);
  fake.emit('error', new Error('설치 실패')); fake.emit('update-downloaded', { version: '9.0.0' });
  fake.emit('error', new Error('설치 실패')); fake.emit('update-downloaded', { version: '9.0.0' }); await wait(50);
  check('거듭 실패하면 두 번까지만', installs() === 2 && config().updateTries.count === 2, calls);
  answer = 0; (await label()).click(); await wait(60);
  check('그래도 메뉴로는 바꿀 수 있음', installs() === 3);
  console.log(failed ? `실패 ${failed}개` : '모두 통과');
  app.exit(failed ? 1 : 0);
}).catch((e) => { console.log('ERR', e.stack); app.exit(1); });

// 막 켠 뒤에는 바로 바꾸는지: 모듈만 따로
const { createUpdater } = require('../src/lib/updater');
{
  const u = new EventEmitter(); let n = 0; u.checkForUpdates = async () => null; u.quitAndInstall = () => n++;
  const x = createUpdater({ autoUpdater: u, canRestart: () => true, saveTries() {}, onChange() {}, onManualResult() {} });
  u.emit('update-available', { version: '2.0.0' }); u.emit('update-downloaded', { version: '2.0.0' });
  check('켜자마자 받아 둔 것이 있으면 바로 바꿈', n === 1); x.stop();
  const u2 = new EventEmitter(); let m = 0; u2.checkForUpdates = async () => null; u2.quitAndInstall = () => m++;
  const y = createUpdater({ autoUpdater: u2, tries: { version: '2.0.0', count: 2 }, canRestart: () => true, saveTries() {}, onChange() {}, onManualResult() {} });
  u2.emit('update-downloaded', { version: '2.0.0' }); check('두 번 실패한 버전은 저절로 바꾸지 않음', m === 0);
  u2.emit('update-downloaded', { version: '2.0.1' }); check('다음 버전은 다시 바꿈', m === 1); y.stop();
}
