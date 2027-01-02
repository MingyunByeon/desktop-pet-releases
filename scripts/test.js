'use strict';
/**
 * 진짜 Electron 으로 앱을 띄워 확인한다. claude.ai 는 fake-claude.html 로 바꿔치기한다.
 * 실행: npm test        그림만: SHOTS=폴더 npm test
 */
const { app, session, safeStorage, BrowserWindow, Menu, shell, dialog } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const A = '12345678-1234-4abc-9def-123456789abc';
const CHAT = 'https://claude.ai/chat/99999999-1111-4222-8333-444444444444';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-test-'));
app.setPath('userData', dir);
// 시험하는 PC 의 '애니메이션 효과' 설정과 상관없이 같은 결과가 나오게 한다
app.commandLine.appendSwitch(process.env.STILL ? 'force-prefers-reduced-motion' : 'force-prefers-no-reduced-motion');
// 프로젝트를 등록해 쓰던 사람이 새 판으로 바꾼 경우: 이제 쓰지 않는 목록이 남아 있는 옛 설정 파일
const OLD = { version: 1, projects: [{ id: A, name: '예시 프로젝트', url: 'https://claude.ai/project/' + A }], lastSelectedProjectId: A, alwaysOnTop: true, theme: 'white', font: '', fontScale: 100, characterImage: null, petPosition: { x: 500, y: 400 }, popupSize: { width: 480, height: 680 } };
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(OLD));
const readConfig = () => JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, more = '') => {
  if (!ok) failed++;
  console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(more));
};
const external = [];
shell.openExternal = async (u) => void external.push(u);
dialog.showErrorBox = (_t, m) => console.log('ERRORBOX', m);
let lastMenu = null;
const build = Menu.buildFromTemplate;
Menu.buildFromTemplate = (t) => {
  const m = build(t);
  m.popup = () => { lastMenu = m; };
  return m;
};
const item = (menu, ...labels) => labels.reduce((m, l) => (m.submenu || m).items.find((i) => i.label === l), menu);

const page = fs.readFileSync(path.join(__dirname, 'fake-claude.html'), 'utf8');
let online = true;
const loads = [];
app.whenReady().then(() => {
  session.fromPartition('persist:claude').protocol.handle('https', (req) => {
    loads.push(req.url);
    if (!online) return Response.error();
    return new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  });
});

// 가짜 소크와 구글. 이름은 모두 지어낸 것이다.
const crypto = require('crypto');
const { toDate, addDays } = require('../src/lib/agenda');
const today = toDate(new Date());
const at = (n, time) => new Date(`${addDays(today, n)}T${time}:00`).toISOString();
const SHEET = 'https://docs.google.com/spreadsheets/d/aaaaaaaaaaaaaaaaaaaaaaaa/edit';
const soc = { on: true, net: true, challenge: '', calls: [], modified: '1', access: 'at1', inbox: false, lost: false, sent: [] };
const DATA = {
  settings: { calendarIds: ['work'], periods: [{ no: 5, start: '13:40', end: '14:25' }] },
  students: [{ id: 's1', name: '가상하나' }],
  sheetFolders: [{ id: 'y26', name: '2026', order: 2 }, { id: 'y27', name: '2027', order: 1 }, { id: 'f2', name: '학교 업무', parentId: 'y27', order: 5 }, { id: 'f1', name: '개인', parentId: 'y27', order: 1 }, { id: 'f3', name: '지난 것', parentId: 'y26', order: 1 }, { id: 'fx', name: '지운 폴더', parentId: 'y27', order: 0, deleted: true }],
  sheetLinks: [{ id: 'l2', folderId: 'f2', title: '수행평가 <b>일정</b>', url: SHEET, order: 2 }, { id: 'l1', folderId: 'f2', title: '자리 배치표', url: SHEET, order: 1 }, { id: 'l3', folderId: 'f1', title: '독서 기록', url: SHEET, order: 1 }, { id: 'l4', folderId: 'f3', title: '이상한 주소', url: 'https://evil.example/spreadsheets/', order: 1 }],
  todos: [{ id: 't1', title: '활동지 인쇄', dueDate: today, done: false }, { id: 't2', title: '끝낸 일', dueDate: today, done: true }, { id: 't3', title: '안내문 회수', dueDate: addDays(today, -2), done: false }, { id: 't4', title: '책 반납', done: false }, { id: 't5', title: '평가 계획', dueDate: addDays(today, 40), done: false }],
  eventMarks: [{ id: 'work/e3', order: { [today]: 0 } }, { id: 'work/e2', order: { [today]: 1 } }],
};
const EVENTS = [
  { id: 'e1', summary: '교과 협의회', start: { dateTime: at(0, '15:30') }, end: { dateTime: at(0, '16:20') } },
  { id: 'e2', summary: '방학', start: { date: addDays(today, -3) }, end: { date: addDays(today, 2) } },
  { id: 'e3', summary: '신정', start: { date: today }, end: { date: addDays(today, 1) } },
  { id: 'e4', summary: '취소된 것', status: 'cancelled', start: { date: today }, end: { date: addDays(today, 1) } },
  { id: 'e5', summary: '연수', start: { dateTime: at(5, '09:00') }, end: { dateTime: at(5, '12:00') } },
  { id: 'e6', summary: '~ 협의록 수합', start: { date: addDays(today, 6) }, end: { date: addDays(today, 7) } },
  { id: 'e7', summary: '~ 지난 마감', start: { date: addDays(today, -2) }, end: { date: today } },
  { id: 'e8', summary: '~평가 계획서', start: { date: addDays(today, -1) }, end: { date: addDays(today, 21) } },
];
// 지금부터 7분 뒤와 9분 뒤의 일정. 자정 가까이에는 시험하지 않는다
const soon = (n) => { const d = new Date(Date.now() + n * 60000); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const nearMidnight = new Date().getHours() === 23 && new Date().getMinutes() > 35;
app.whenReady().then(() => {
  if (process.platform === 'linux') safeStorage.setUsePlainTextEncryption(true);
  session.defaultSession.protocol.handle('https', async (req) => {
    const url = new URL(req.url);
    soc.calls.push(`${req.method} ${url.hostname}${url.pathname}`);
    if (!soc.net) return Response.error();
    if (url.hostname === 'soc.example') {
      const body = await req.json();
      if (body.code) return body.code === 'good+code/1' && crypto.createHash('sha256').update(body.verifier).digest('base64url') === soc.challenge ? Response.json({ token: 'sealed-token' }) : Response.json({ error: 'bad_code' }, { status: 400 });
      return body.token === 'sealed-token' && soc.on ? Response.json({ access_token: soc.access }) : Response.json({ error: 'not_connected' }, { status: 401 });
    }
    if (url.hostname !== 'www.googleapis.com') return new Response('<html>', { status: 200 });
    if (req.headers.get('authorization') !== `Bearer ${soc.access}`) return Response.json({}, { status: 401 });
    const path = url.pathname;
    if (path.endsWith('/about')) return Response.json({ user: { emailAddress: 'teacher@example.com' } });
    if (path.endsWith('/calendarList')) return Response.json({ items: [{ id: 'main', primary: true }, { id: 'work', backgroundColor: '#7fb2e5' }] });
    if (path.includes('/calendars/work/events')) return Response.json({ items: EVENTS });
    if (path.endsWith('/files/data1')) return Response.json(url.searchParams.get('alt') ? DATA : { id: 'data1', modifiedTime: soc.modified, parents: ['folder1'] });
    if (path.startsWith('/upload/')) {
      if (!soc.inbox) return Response.json({}, { status: 404 });
      const [meta, body] = (await req.text()).split(/--[0-9a-f-]{36}(?:--)?(?:\r\n)?/).filter(Boolean).map((p) => JSON.parse(p.split('\r\n\r\n')[1]));
      soc.sent.push({ meta, body });
      return soc.lost ? Response.error() : Response.json({ id: 'f' + soc.sent.length });
    }
    if (path.endsWith('/files') && url.searchParams.get('q').includes("'inbox'")) return Response.json({ files: soc.inbox && url.searchParams.get('q').includes("'folder1' in parents") ? [{ id: 'inbox1' }] : [] });
    if (path.endsWith('/files')) return Response.json({ files: [url.searchParams.get('q').includes('data.json') ? { id: 'data1', modifiedTime: soc.modified } : { id: 'folder1' }] });
    return Response.json({}, { status: 404 });
  });
});
require('../src/main.js');

app.whenReady().then(async () => {
  await wait(1500);
  const pet = BrowserWindow.getAllWindows().find((w) => w.getTitle().includes('캐릭터'));
  const stage = BrowserWindow.getAllWindows().find((w) => w.getTitle().includes('무대'));
  const fan = BrowserWindow.getAllWindows().find((w) => w.getTitle().includes('고르기'));
  const bubble2 = BrowserWindow.getAllWindows().find((w) => w.getTitle().includes('알림'));
  const pop = BrowserWindow.getAllWindows().find((w) => ![pet, stage, fan, bubble2].includes(w));
  const run = (w, code) => w.webContents.executeJavaScript(code, true);
  const click = (id) => run(pop, `document.getElementById('${id}').click()`);
  const hidden = (id) => run(pop, `document.getElementById('${id}').classList.contains('hidden')`);
  const view = () => pop.contentView.children.find((c) => c.webContents && c.webContents !== pop.webContents);
  const style = (sel, prop) => view().webContents.executeJavaScript(`getComputedStyle(document.querySelector(${JSON.stringify(sel)}))[${JSON.stringify(prop)}]`);
  const press = () => run(pet, 'claudePet.petClick()');
  const choose = (id) => run(fan, `document.getElementById('${id}').click()`);
  const menu = () => run(pop, 'claudePet.openMenu()');
  // 대화창 여닫기: 열 때는 펫을 누르고 Claude 를 고른다. 닫을 때는 단추로 접힌 것을 한 번 더 누른다.
  const toggle = async () => {
    if (pop.isVisible()) { await press(); await press(); return; }
    await press(); await choose('claude');
    if (readConfig().lastChat && readConfig().lastChat !== 'project') await click('tabProject');
  };

  // 펫 그림과 움직임
  const near = (a, b) => Math.abs(a - b) <= 2; // 배율 125% 에서는 1~2px 어긋나게 읽힌다
  const petState = () => run(stage, 'petStage.state()');
  const sameSpot = () => { const a = pet.getBounds(), b = stage.getBounds(); return near(a.x - b.x, 30) && near(a.y - b.y, 66) && near(a.width, 140) && near(b.width, 200) && near(b.height, 210); };
  check('옛 설정에서 자리를 이어받고 소크라테스가 나옴', pet.getBounds().x === 500 && (await run(stage, `!!document.querySelector('#char .sign') && document.querySelectorAll('#char .hand').length`)) === 2, pet.getBounds());
  check('그림 창이 펫 자리에 맞음', sameSpot(), [pet.getBounds(), stage.getBounds()]);
  check('그림 창은 초점을 받지 않음', !stage.isFocusable());
  check('켜면 손을 흔듦', (await petState()).motion === 'wave', await petState());
  await run(pet, 'claudePet.petContextMenu()'); await wait(100);
  const labels = item(lastMenu, '꾸미기', '움직임').submenu.items.map((i) => i.label).filter(Boolean);
  check('움직임 메뉴', ['활발하게', '보통', '조용히', '낮잠 자기', '고민하기', '백덤블링', '질문하기', '수염 쓰다듬기'].every((l) => labels.includes(l)) && !labels.includes('별 가리키기'), labels);
  item(lastMenu, '꾸미기', '움직임', '백덤블링').click(); await wait(700);
  let ps = await petState();
  check('백덤블링을 시키면 뛰어서 돎', ps.motion === 'backflip' && ps.current.y < -20 && ps.current.r < -60, ps);
  await toggle(); await wait(150);
  check('도는 중에 눌러도 창이 바로 열림', pop.isVisible() && ['press', null].includes((await petState()).motion));
  await toggle(); await wait(700);
  item(lastMenu, '꾸미기', '움직임', '낮잠 자기').click(); await wait(3600);
  ps = await petState();
  check('낮잠', ps.motion === 'nap' && ps.current.r < -60 && ps.current.zz > 0.9, ps);
  if (process.env.SHOTS) fs.writeFileSync('/tmp/nap.png', (await stage.webContents.capturePage()).toPNG());
  await run(pet, 'claudePet.petHover()'); await wait(300);
  check('건드리면 깸', (await petState()).motion === 'wake');
  await wait(1700); check('다 끝나면 바로 선 자세', Math.abs((await petState()).current.r) < 0.01 && !(await petState()).motion, await petState());
  for (let i = 0; i < 12; i++) { await run(pet, 'claudePet.petDragStep(9,2)'); await wait(16); }
  ps = await petState();
  check('끌면 매달려 흔들리고 그림이 따라옴', ps.motion === 'held' && Math.abs(ps.current.r) > 3 && sameSpot(), ps);
  await run(pet, 'claudePet.petDrop()'); await wait(80);
  check('놓으면 내려앉음', (await petState()).motion === 'land');
  await run(pet, 'claudePet.petContextMenu()'); await wait(50); item(lastMenu, '꾸미기', '캐릭터', '칸트').click(); await wait(200);
  await run(pet, 'claudePet.petContextMenu()'); await wait(50);
  check('칸트로 바꾸면 산책이 메뉴에 나옴', readConfig().character === 'kant' && !!item(lastMenu, '꾸미기', '움직임', '시간 맞춰 산책하기') && !item(lastMenu, '꾸미기', '움직임', '질문하기'));
  item(lastMenu, '꾸미기', '캐릭터', '민트').click(); await wait(200);
  check('민트도 그대로 고를 수 있음', readConfig().character === 'mint' && (await run(stage, `document.querySelectorAll('#char .hand').length`)) === 0);
  await run(pet, 'claudePet.petContextMenu()'); await wait(50); item(lastMenu, '꾸미기', '움직임', '조용히').click(); item(lastMenu, '꾸미기', '캐릭터', '소크라테스').click(); await wait(200);
  check('조용히로 바꾸면 저장되고 전달됨', readConfig().level === 'calm' && (await petState()).level === 'calm' && readConfig().character === 'socrates');
  const picks = await run(stage, `Object.keys(petStage.MOTIONS).filter((i) => petStage.canPlay(i)).length`);
  check('소크라테스 동작 수', picks === 14, picks);
  await wait(2500);

  // 일하는 동안의 상호작용
  const rub = async () => { for (const x of [40, 60, 80, 60, 40, 20, 40, 60, 80, 60, 40]) { pet.webContents.sendInputEvent({ type: 'mouseMove', x, y: 60, globalX: 500 + x, globalY: 460 }); await wait(25); } };
  await rub(); await wait(120);
  check('문지르면 쓰다듬기', (await petState()).motion === 'stroke', await petState());
  await wait(2200);
  for (const x of [20, 30, 40, 50, 60, 70, 80]) { pet.webContents.sendInputEvent({ type: 'mouseMove', x, y: 60, globalX: 500 + x, globalY: 460 }); await wait(20); }
  await wait(150); check('그냥 지나가면 쓰다듬기가 아님', (await petState()).motion !== 'stroke');
  await wait(1500);
  await run(stage, `petStage.stop()`);
  stage.webContents.send('pet:event', { type: 'look', x: -1, y: -1 }); await wait(500);
  ps = await petState(); check('눈이 마우스를 따라감', ps.current.lx < -2 && ps.current.ly < -1.5, ps.current);
  stage.webContents.send('pet:event', { type: 'look', x: 0, y: 0 }); await wait(300);

  // 처음 열기
  check('켜 두면 누르기 전에 미리 불러 둠', loads[0] === 'https://claude.ai/new', loads);
  const t0 = Date.now(); await toggle(); while (!pop.isVisible()) await wait(5);
  check('누르면 바로 뜸', Date.now() - t0 < 400 && view() && !view().webContents.isLoading(), Date.now() - t0);
  await wait(300);
  const full = () => { const b = view().getBounds(); return b.y === 96 && Math.abs(b.y + b.height - pop.getContentSize()[1]) <= 1; };
  check('대화가 아래 끝까지 참', full(), view().getBounds());
  check('프로젝트를 등록해 두었던 사람도 새 대화로 열림', view().webContents.getURL() === 'https://claude.ai/new', view().webContents.getURL());
  const gone = await run(pop, `document.querySelectorAll('footer, #btnSave, #projectForm, #tabSheets, #tabSchedule, #btnMore').length`);
  await menu(); await wait(100);
  check('창에는 갈래 탭도 메뉴 단추도 없음', gone === 0 && (await run(pop, `document.getElementById('title').textContent`)) === 'Claude' && (await hidden('listPick')) && !item(lastMenu, '프로젝트 관리'), gone);
  check('프로젝트 화면이 아니면 앱에서 열기를 감춤', !item(lastMenu, '클로드 앱에서 열기').visible);
  item(lastMenu, '클로드 프로젝트 목록').click(); await wait(400);
  check('클로드 프로젝트 목록', view().webContents.getURL() === 'https://claude.ai/projects');
  await view().webContents.loadURL(`https://claude.ai/project/${A}`); await wait(200); await menu(); await wait(50); item(lastMenu, '클로드 앱에서 열기').click(); await wait(100);
  check('프로젝트 화면에서는 클로드 앱 링크', external.at(-1) === `claude://claude.ai/project/${A}`, external.at(-1));
  await menu(); await wait(50); item(lastMenu, '새 대화').click(); await wait(400);
  check('새 대화', view().webContents.getURL() === 'https://claude.ai/new');

  // 클로드에 물으면 받아 적고, 답하는 동안 고민하고, 다 되면 전구
  const hear = (state) => stage.webContents.send('pet:event', { type: 'claude', state });
  const doing = async () => (await petState()).motion;
  const skip = () => stage.webContents.executeJavaScript(`{ const real = performance.now; const base = real.call(performance); window.late = (window.late || 0) + 9000; performance.now = () => base + window.late + real.call(performance) - base; } 1`); // 지금 동작이 끝난 때로 건너뜀
  await wait(300); hear('asked'); await wait(700);
  check('물으면 책에 받아 적음', (await doing()) === 'jot' && !(await petState()).waiting, await petState());
  hear('busy'); await wait(300); check('답이 시작돼도 적던 것을 마저 적음', (await doing()) === 'jot' && (await petState()).waiting);
  const seen = []; for (let i = 0; i < 7; i++) { await skip(); await wait(250); seen.push(await doing()); }
  check('기다리는 동안 여러 모습으로 고민함', seen.join() === 'wait,muse,jot,puzzle,wait,muse,jot', seen);
  await skip(); await wait(250); hear('done'); await wait(250);
  check('다 되면 알려 줌', (await doing()) === 'idea' && !(await petState()).waiting, await petState());
  await skip(); await wait(250); hear('asked'); hear('busy'); await wait(300); hear('done'); await wait(300);
  const quick = await doing(); await skip(); await wait(250); check('금세 답해도 적는 모습은 보이고 전구로 이어짐', quick === 'jot' && (await doing()) === 'idea', [quick, await doing()]);
  await skip(); await wait(250); hear('asked'); await wait(200); await skip(); await wait(250); check('답하는 소식을 못 들어도 고민하다 떠올림', (await doing()) === 'ponder', await doing());
  hear('busy'); await wait(200); await skip(); await wait(250); hear('idle'); await wait(200); check('답을 멈추면 그만 고민함', (await doing()) === 'hi', await doing());
  await wait(1300);
  { // 답이 오가는 것을 알아채는지는 진짜 통신으로 본다
    const { watchAnswers } = require('../src/lib/answers.js');
    const server = require('http').createServer((req, res) => {
      if (req.url === '/') return res.end('<p>');
      if (req.url === '/slow') return setTimeout(() => { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.end('data: 1\n\n'); }, 1500);
      if (req.url === '/full') { res.writeHead(429); return res.end('{}'); }
      res.writeHead(200, { 'content-type': req.url === '/plain' ? 'application/json' : 'text/event-stream; charset=utf-8' });
      res.write('data: 1\n\n'); setTimeout(() => res.end('data: 2\n\n'), req.url === '/short' ? 50 : 1500);
    });
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    const base = `http://127.0.0.1:${server.address().port}`;
    const said = [];
    const ses = session.fromPartition('answers-test');
    let from = 0; const answering = watchAnswers(ses, (state) => said.push(state), [`http://127.0.0.1/*`], (page) => { from = page; });
    const win = new BrowserWindow({ show: false, webPreferences: { session: ses } });
    await win.loadURL(base + '/');
    const post = (path, method = 'POST') => run(win, `fetch('${path}', { method: '${method}' }).then((r) => r.text()).then(() => 1)`);
    const going = post('/long'); await wait(500); check('어느 화면에서 답하는 중인지 앎', from === win.webContents.id && answering.busy(win.webContents.id) && !answering.busy(win.webContents.id + 1)); await going; check('답이 끝나면 아님', !answering.busy(win.webContents.id)); said.length = 0;
    await post('/long'); await wait(100); check('긴 답: 시작과 끝을 앎', said.join() === 'busy,done', said);
    said.length = 0; await post('/short'); await wait(100); check('금세 끝난 답에는 알리지 않음', said.join() === 'busy,idle', said);
    said.length = 0; await Promise.all([post('/plain'), post('/long', 'GET')]); await wait(100); check('다른 통신에는 반응하지 않음', !said.length, said);
    said.length = 0; run(win, `{ const c = new AbortController(); fetch('/long', { method: 'POST', signal: c.signal }).then((r) => r.text()).catch(() => 0); setTimeout(() => c.abort(), 600); } 1`); await wait(900);
    check('답을 멈추면 조용히 돌아옴', said.join() === 'busy,idle', said);
    const askFor = (path) => run(win, `fetch('${path}', { method: 'POST', headers: { accept: 'text/event-stream' } }).then((r) => r.text()).then(() => 1)`);
    said.length = 0; from = 0; const slow = askFor('/slow'); await wait(500); check('답이 오기 전, 보낼 때부터 앎', said.join() === 'busy' && !from, said); await slow; await wait(100); check('늦게 온 답도 끝을 앎', said.join() === 'busy,done' && from === win.webContents.id, said);
    said.length = 0; from = 0; await askFor('/full'); await wait(100); check('보내지 못했으면 조용히 거둠', said.join() === 'busy,idle' && !from, said);
    win.destroy(); server.close();
  }

  // 대화 유지
  await view().webContents.loadURL(CHAT);
  await view().webContents.executeJavaScript(`document.querySelector('[data-testid=chat-input]').textContent='쓰던 글'`);
  const size0 = pop.getBounds();
  for (let i = 0; i < 10; i++) { await run(pop, 'claudePet.hidePopup()'); await wait(50); await toggle(); await wait(100); }
  check('10번 여닫아도 대화·쓰던 글·크기 유지', view().webContents.getURL() === CHAT
    && (await view().webContents.executeJavaScript(`document.querySelector('[data-testid=chat-input]').textContent`)) === '쓰던 글'
    && JSON.stringify(pop.getBounds()) === JSON.stringify(size0), pop.getBounds());

  // 디자인
  await menu(); await wait(200);
  check('창 위쪽에서 여는 메뉴', !!item(lastMenu, '꾸미기', '채팅창 디자인', '메신저'));
  const bubble = '.cds-message-bubble';
  check('기본 디자인 적용', (await style(bubble, 'backgroundColor')) === 'rgb(245, 241, 236)', await style(bubble, 'backgroundColor'));
  const inner = '[data-testid="user-message"]';
  check('예전 말풍선에도 적용', (await style('[data-user-message-bubble]', 'backgroundColor')) === 'rgb(245, 241, 236)');
  check('말풍선이 한 겹', (await style(inner, 'backgroundColor')) === 'rgba(0, 0, 0, 0)' && (await style(inner, 'borderTopLeftRadius')) === '0px' && (await style(bubble, 'paddingLeft')) === '16px');
  item(lastMenu, '꾸미기', '채팅창 디자인', '메신저').click(); await wait(300);
  check('메신저로 바꾸기', (await style(bubble, 'backgroundColor')) === 'rgb(207, 227, 251)' && readConfig().theme === 'talk');
  view().webContents.reload(); await wait(700);
  check('새로 고쳐도 디자인 유지', (await style(bubble, 'backgroundColor')) === 'rgb(207, 227, 251)');
  await menu(); await wait(100); item(lastMenu, '꾸미기', '채팅창 디자인', '민트').click(); await menu(); await wait(300);
  item(lastMenu, '꾸미기', '채팅창 디자인', '클로드 원래 화면').click(); await wait(300);
  check('원래 화면으로 되돌리기', (await style(bubble, 'backgroundColor')) === 'rgb(240, 238, 230)', await style(bubble, 'backgroundColor'));
  await view().webContents.executeJavaScript(`document.documentElement.dataset.mode='dark'`);
  await menu(); await wait(100); item(lastMenu, '꾸미기', '채팅창 디자인', '하양').click(); await wait(300);
  check('어두운 화면에는 덧입히지 않음', (await style(bubble, 'backgroundColor')) === 'rgb(240, 238, 230)');
  await view().webContents.executeJavaScript(`document.documentElement.dataset.mode='light'`);

  // 글꼴
  await menu(); await wait(100); item(lastMenu, '꾸미기', '글꼴').click(); await wait(900);
  const rows = `[...document.querySelectorAll('.font-item')]`;
  check('설치된 글꼴 목록', (await run(pop, `${rows}.length`)) > 20 && !view(), await run(pop, `${rows}.length`));
  const names = await run(pop, `${rows}.map(r=>r.firstChild.textContent)`);
  const [fontLabel, query, family] = names.includes('나눔손글씨 펜') ? ['나눔손글씨 펜', '손글씨 펜', 'Nanum Pen Script'] : ['Comic Sans MS', 'comic sans', 'Comic Sans MS'];
  await run(pop, `document.getElementById('fontSearch').value='${query}';document.getElementById('fontSearch').dispatchEvent(new Event('input'))`);
  check('이름으로 글꼴 찾기', (await run(pop, `${rows}.map(r=>r.firstChild.textContent).join()`)) === fontLabel, await run(pop, `${rows}.map(r=>r.firstChild.textContent).join()`));
  await run(pop, `${rows}[0].click()`); await wait(200);
  await click('btnBigger'); await wait(100); await click('btnBigger'); await wait(200);
  check('글꼴·크기 저장', readConfig().font === family && readConfig().fontScale === 120, readConfig());
  if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); await run(pop, `document.getElementById('fontSearch').value='';document.getElementById('fontSearch').dispatchEvent(new Event('input'))`); await wait(500); fs.writeFileSync(path.join(process.env.SHOTS, 'fonts-top.png'), (await pop.webContents.capturePage()).toPNG()); }
  await click('btnFontClose'); await wait(400);
  check('대화 글꼴이 바뀜', (await style('.font-claude-response p', 'fontFamily')).startsWith(`"${family}"`) && (await style('.font-claude-response', 'zoom')) === '1.2');
  const f = `"${family}"`;
  const fonts = await Promise.all(['.prose p', '.prose li', '.prose .w', '.standard-markdown', inner, '[data-testid="chat-input"]'].map((x) => style(x, 'fontFamily')));
  check('새 화면의 답변 글꼴도 바뀜', fonts.every((x) => x.startsWith(f)), fonts);
  check('답변 글자는 한 번만 커짐', (await style('.prose', 'zoom')) === '1.2' && (await style('.standard-markdown', 'zoom')) === '1' && (await style('[data-testid="assistant-message"]', 'zoom')) === '1');
  check('새 화면의 코드와 아이콘은 그대로', (await style('.prose code', 'fontFamily')).startsWith('D2Coding') && (await style('[data-cds="Icon"]', 'fontFamily')).startsWith('Anthropicons'));
  check('내 말풍선 글자도 한 번만 커짐', (await style(inner, 'zoom')) === '1.2' && (await style(bubble, 'zoom')) === '1');
  check('코드는 고정폭', (await style('.font-claude-response code', 'fontFamily')).startsWith('D2Coding'), await style('.font-claude-response code', 'fontFamily'));
  await run(pop, `claudePet.setFont({font:'x"}body{display:none} \\\\',scale:999})`); await wait(200);
  check('이상한 글꼴 이름은 걸러 냄', (await style('body', 'display')) !== 'none' && !/["{}\\]/.test(readConfig().font) && readConfig().fontScale === 120, readConfig());
  await run(pop, `claudePet.setFont({font:'',scale:100})`); await wait(200);
  check('기본 글꼴로 되돌리기', (await style('.font-claude-response', 'zoom')) === '1');

  // 로그인 창·바깥 주소
  const vjs = (c) => view().webContents.executeJavaScript(c, true);
  const child = () => BrowserWindow.getAllWindows().find((w) => ![pet, pop, stage, fan, bubble2].includes(w));
  const toast = () => run(pop, `document.getElementById('toast').classList.contains('hidden') ? '' : document.getElementById('toast').textContent`);
  await vjs(`window.open('https://accounts.google.com/x','_blank','width=400,height=500');1`); await wait(300);
  check('구글 로그인은 열지 않고 이메일로 안내', !child() && (await toast()).includes('이메일로 로그인') && !external.some((u) => u.includes('google')), external);
  await vjs(`window.G=window.open('about:blank');1`); await wait(300); await vjs(`G.location.href='https://accounts.google.com/y';1`); await wait(400);
  check('빈 창을 거친 구글 로그인도 같음', !child() && !external.some((u) => u.includes('google')));
  await vjs(`window.open('https://claude.ai/login','_blank');1`); await wait(500);
  check('클로드 로그인 창은 같은 저장 공간에서 위에 뜸', child() && child().isAlwaysOnTop() && child().webContents.session === view().webContents.session);
  if (child()) child().destroy();
  await vjs(`window.W=window.open('about:blank');1`); await wait(300); await vjs(`W.location.href='https://evil.example/';1`); await wait(500);
  check('빈 창이 다른 사이트로 가면 닫고 브라우저로', !child() && external.includes('https://evil.example/'), external);
  await vjs(`location.href='https://evil.example/x';1`); await wait(400);
  check('클로드 화면은 다른 사이트로 가지 않음', view().webContents.getURL() === CHAT);

  // 인터넷이 끊긴 경우
  online = false; view().webContents.reload(); await wait(700);
  check('안 열리면 알림', !(await hidden('toast')));
  online = true; await run(pop, 'claudePet.hidePopup()'); await toggle(); await wait(700);
  check('다시 누르면 보던 대화를 새로 불러옴', view().webContents.getURL() === CHAT && (await style(bubble, 'backgroundColor')) === 'rgb(245, 241, 236)', view().webContents.getURL());

  // 펼쳐지는 단추
  await run(pop, 'claudePet.hidePopup()'); await wait(200);
  const fanState = () => run(fan, `(() => { const f = document.getElementById('fan'); return { open: f.className, shown: [...f.children].filter((e) => getComputedStyle(e).opacity > 0.9).map((e) => e.id).join() }; })()`);
  const center = (id) => run(fan, `(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
  await press(); await wait(450);
  check('펫을 누르면 세 갈래로 펼쳐짐', fan.isVisible() && !pop.isVisible() && (await fanState()).shown === 'schedule,sheets,claude', await fanState());
  check('펼친 동안 펫은 얌전히', (await petState()).chatOpen);
  const spots = await Promise.all(['schedule', 'sheets', 'claude'].map(center));
  check('왼쪽부터 일정, 시트, Claude', spots[0].x < spots[1].x && spots[1].x < spots[2].x && spots[1].y < spots[0].y, spots);
  await press(); await wait(300);
  check('펫을 다시 누르면 접힘', !fan.isVisible() && !pop.isVisible());
  await press(); await wait(300); await run(pet, 'claudePet.petDragStart()'); fan.emit('blur'); await wait(300); await press(); await wait(250);
  check('누르는 순간 초점을 잃어도 다시 펼쳐지지 않음', !fan.isVisible());
  await press(); await wait(300); fan.emit('blur'); await wait(250);
  check('바깥을 누르면 접힘', !fan.isVisible());
  await wait(100); await press(); await wait(100); fan.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); await wait(300);
  check('Esc 로 접힘', !fan.isVisible());
  await press(); await wait(300); await run(pet, 'claudePet.petDragStart()'); await run(pet, 'claudePet.petDragStep(9,0)'); await wait(50);
  check('끌면 바로 접힘', !fan.isVisible()); await run(pet, 'claudePet.petDragStep(-9,0);claudePet.petDrop()');
  for (let i = 0; i < 9; i++) await press();
  await wait(400); check('마구 눌러도 마지막 상태가 맞음', fan.isVisible() && (await fanState()).open.includes('open'));
  await press(); await wait(300);

  // 소크 연결
  const text = () => run(pop, `document.getElementById('listPanel').innerText`);
  const submit = async (home) => { await run(pop, `document.getElementById('home').value=${JSON.stringify(home)};document.getElementById('connect').requestSubmit()`); await wait(300); };
  await press(); await wait(100); const before = external.length; await choose('sheets'); await wait(300);
  check('시트를 누르면 펫 안에서 연결하는 길이 보임', pop.isVisible() && !view() && external.length === before && !(await hidden('connect')) && (await text()).includes('소크 연결'), await text());
  await submit('http://soc.example'); check('https 가 아니면 거절', (await toast()).includes('주소를 확인') && external.length === before, await toast());
  await submit('https://other.example'); check('소크가 아니면 거절', (await toast()).includes('소크 주소가 아닙니다') && external.length === before, await toast());
  soc.net = false; await submit('soc.example'); check('인터넷이 안 되면 알림', (await toast()).includes('인터넷'), await toast()); soc.net = true;
  await submit('soc.example/#sheets');
  const opened = new URL(external.at(-1)); soc.challenge = opened.searchParams.get('challenge');
  const back = `http://127.0.0.1:${opened.searchParams.get('pet')}/`;
  check('브라우저로 소크의 연결 화면을 엶', opened.origin === 'https://soc.example' && opened.pathname === '/api/auth/widget' && /^[\w-]{43}$/.test(soc.challenge) && !(await hidden('connectNote')), external.at(-1));
  check('엉뚱한 코드는 거절', (await fetch(back)).status === 404 && (await fetch(back + '?code=bad')).status === 400 && !(await hidden('connect')));
  const done = await fetch(back + '?code=' + encodeURIComponent('good+code/1')); await wait(700);
  check('연결하면 바로 시트 목록', done.status === 200 && (await done.text()).includes('연결했습니다') && (await hidden('connect')), await text());
  check('코드를 받은 뒤에는 기다리지 않음', await fetch(back).then(() => false, () => true));
  const picks2 = () => run(pop, `[...document.querySelectorAll('#listPick button')].map((b) => (b.getAttribute('aria-pressed') === 'true' ? '*' : '') + b.textContent)`);
  const years = () => run(pop, `[...document.getElementById('year').options].map((o) => (o.selected ? '*' : '') + o.text).join('|')`);
  const pickList = async (n) => { await run(pop, `document.querySelectorAll('#listPick button')[${n}].click()`); await wait(50); };
  const pickYear = async (id) => { await run(pop, `document.getElementById('year').value='${id}';document.getElementById('year').dispatchEvent(new Event('change'))`); await wait(50); };
  const lines = async () => (await text()).split('\n').map((l) => l.trim()).filter(Boolean);
  check('소크의 폴더와 순서 그대로', (await lines()).join('|') === '독서 기록' && (await picks2()).join('|') === '*개인|학교 업무' && (await years()) === '*2027|2026' && !(await hidden('year')), [await lines(), await picks2(), await years()]);
  const shot = async (n) => { if (!process.env.SHOTS) return; fs.mkdirSync(process.env.SHOTS, { recursive: true }); await wait(200); fs.writeFileSync(path.join(process.env.SHOTS, n + '.png'), (await pop.webContents.capturePage()).toPNG()); };
  check('시트 창은 작게 뜨고 탭이 없음', near(pop.getBounds().width, 360) && near(pop.getBounds().height, 420) && (await hidden('chatPick')) && (await run(pop, `document.getElementById('title').textContent`)) === '시트', pop.getBounds());
  await pickList(1); check('폴더를 고르면 그 폴더만', (await lines()).join('|') === '자리 배치표|수행평가 <b>일정</b>' && (await picks2()).join('|') === '개인|*학교 업무', await lines());
  await shot('sheets');
  const opens = external.length;
  await pickYear('y26'); check('맨 위 폴더를 바꿈', (await lines()).join('|') === '이상한 주소' && (await picks2()).join('|') === '*지난 것', await lines());
  await run(pop, `document.querySelector('.sheet').click()`); await wait(150); check('구글 시트가 아닌 주소는 열지 않음', external.length === opens && pop.isVisible());
  await pickYear('y27'); await pickList(1); await run(pop, `document.querySelectorAll('.sheet')[1].click()`); await wait(250);
  check('이름을 누르면 그 시트가 브라우저로', external.length === opens + 1 && external.at(-1) === SHEET && !pop.isVisible(), external.at(-1));
  await press(); await wait(100); await choose('schedule'); await wait(500);
  const plan = await lines();
  const md = (n) => { const [, m, d] = addDays(today, n).split('-').map(Number); return `${m}/${d}`; };
  check('오늘의 일정과 할 일', plan.slice(0, 6).join('|') === `D-6|협의록 수합|${md(6)}|D-20|평가 계획서|${md(20)}` && plan.slice(6).join('|') === '신정|종일|방학|종일|교과 협의회|15:30|안내문 회수|2일 지남|활동지 인쇄|평가 계획|' + plan[16] + '|책 반납' && /^\d+\/\d+ \(.\)$/.test(plan[16]), plan);
  const days = await picks2();
  check('두 주의 날짜 줄', days.length === 14 && days[0] === '*오늘' + Number(today.slice(8)) && (await run(pop, `[...document.querySelectorAll('#listPick button')].map((b, i) => (b.classList.contains('has') ? i : '')).join('')`)) === '0156', days);
  await shot('schedule');
  await pickList(5); check('날짜를 고르면 그날만', (await lines()).join('|') === '연수|09:00' && (await picks2())[5].startsWith('*'), await lines());
  await pickList(6); check('마감일에는 그날에도', (await lines()).join('|') === '협의록 수합|마감', await lines());
  await pickList(3); check('빈 날', (await lines()).join('|') === '일정 없음', await lines());
  await run(pop, `document.querySelectorAll('#listPick button')[13].focus()`); await pickList(13); await wait(500);
  check('끝 날짜를 고르면 줄이 따라옴', await run(pop, `(() => { const box = document.getElementById('listPick').getBoundingClientRect(), b = document.querySelectorAll('#listPick button')[13].getBoundingClientRect(); return b.right <= box.right + 1 && document.activeElement.getAttribute('aria-pressed') === 'true'; })()`));
  await run(pop, `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await wait(300);
  check('목록에서 Esc 로 대화 화면', !!view() && (await hidden('listPanel')) && view().webContents.isFocused() && full() && near(pop.getBounds().width, 480) && near(pop.getBounds().height, 680), pop.getBounds());
  await press(); await wait(300); check('열린 창에서 펫을 누르면 단추로 접힘', fan.isVisible() && !pop.isVisible());
  await choose('schedule'); await wait(300); check('다시 열면 오늘부터', (await picks2())[0].startsWith('*') && near(pop.getBounds().width, 360), await picks2());
check('일정 창은 조금 더 길게', near(pop.getBounds().height, 512), pop.getBounds());
  pop.setBounds({ ...pop.getBounds(), width: 400, height: 600 }); await wait(600); await press(); await choose('sheets'); await wait(300);
  check('고른 폴더를 기억하고 시트 창의 크기는 그대로', near(pop.getBounds().width, 360) && near(pop.getBounds().height, 420) && (await picks2()).join('|') === '개인|*학교 업무' && pop.webContents.isFocused(), pop.getBounds());
  await press(); await choose('schedule'); await wait(300);
  check('일정 창의 크기를 따로 기억', near(pop.getBounds().width, 400) && near(pop.getBounds().height, 600) && near(readConfig().popupSize.width, 480) && near(readConfig().scheduleSize.height, 600), [pop.getBounds(), readConfig()]);
  await press(); await choose('sheets'); await wait(300);
  await pickList(0);
  const raw = fs.readFileSync(path.join(dir, 'socrates.bin')); const plain = safeStorage.decryptString(raw);
  check('연결 값은 잠가 두고 학생 자료는 남기지 않음', plain.includes('sealed-token') && !raw.toString('latin1').includes('sealed-token') && !plain.includes('가상하나') && !fs.readFileSync(path.join(dir, 'config.json'), 'utf8').includes('soc.example'));
  check('할 일을 적기 전에는 읽기만 함', soc.calls.every((c) => c.startsWith('GET ') || c === 'POST soc.example/api/auth/widget' || c === 'POST other.example/api/auth/widget'), soc.calls.filter((c) => !c.startsWith('GET')));
  const reload = async () => { await menu(); await wait(50); item(lastMenu, '새로 고침').click(); await wait(500); };
  // 한 줄로 할 일 더하기
  await press(); await choose('schedule'); await wait(300);
  const addLine = async (t) => { await run(pop, `document.getElementById('addLine').value=${JSON.stringify(t)};document.getElementById('add').requestSubmit()`); await wait(300); };
  check('소크에 받는 폴더가 없으면 적는 칸도 없음', await hidden('add'));
  soc.inbox = true; await reload();
  check('폴더가 생기면 적는 칸이 보임', !(await hidden('add')) && (await run(pop, `document.getElementById('addLine').placeholder`)) === '오늘 할 일');
  await pickList(3); check('고른 날짜가 적는 칸에 보임', (await run(pop, `document.getElementById('addLine').placeholder`)) === `${md(3)} 할 일`);
  await addLine('출석부 확인'); const sent = soc.sent.at(-1);
  check('고른 날의 할 일로 새 파일 하나만 만듦', soc.sent.length === 1 && sent.meta.parents.join() === 'inbox1' && sent.meta.name === `todo-${sent.body.id}.json` && sent.body.title === '출석부 확인' && sent.body.dueDate === addDays(today, 3) && (await lines()).join('|') === '출석부 확인', [soc.sent, await lines()]);
  await addLine(`${md(5)} 협의록 확인`); check('맨 앞에 적은 날짜로 넣고 그날을 보임', soc.sent.at(-1).body.dueDate === addDays(today, 5) && (await picks2())[5].startsWith('*') && (await lines()).join('|') === '연수|09:00|협의록 확인', await lines());
  await shot('todo');
  soc.lost = true; await addLine('내일 책 반납'); const first = soc.sent.at(-1).body.id;
  check('답을 못 받으면 알리고 적은 것이 남음', (await toast()).includes('보내지 못했습니다') && (await run(pop, `document.getElementById('addLine').value`)) === '내일 책 반납');
  soc.lost = false; await run(pop, `document.getElementById('add').requestSubmit()`); await wait(300);
  check('다시 보내도 같은 할 일', soc.sent.at(-1).body.id === first && (await lines()).join('|') === '방학|종일|책 반납' && (await run(pop, `document.getElementById('addLine').value`)) === '', await lines());
  await reload(); check('소크가 받기 전까지 그대로 보임', (await lines()).includes('책 반납'));
  DATA.todos.push({ id: first, title: '책 반납', done: true, updatedAt: 9 }); soc.modified = '1b'; await reload();
  check('소크가 받은 뒤에는 소크의 상태를 따름', (await lines()).join('|') === '방학|종일' && (await pickList(3), (await lines()).join('|') === '출석부 확인'), await lines());
  check('고치거나 지우는 요청은 없음', soc.calls.every((c) => /^(GET|POST) /.test(c)) && soc.calls.filter((c) => c.startsWith('POST') && c.includes('googleapis')).every((c) => c === 'POST www.googleapis.com/upload/drive/v3/files'), soc.calls.filter((c) => !c.startsWith('GET')));
  soc.inbox = false; await addLine('없어진 폴더'); await wait(100); check('폴더가 없어지면 칸도 사라짐', (await hidden('add')) && (await toast()).includes('보내지 못했습니다'));
  await press(); await choose('sheets'); await wait(300);

  soc.access = 'at2'; DATA.sheetLinks[2].title = '새 이름'; soc.modified = '2'; await reload();
  check('접근 값이 끝나도 새로 받고, 바뀐 이름이 보임', (await lines()).includes('새 이름') && (await hidden('stale')), await lines());
  soc.net = false; await reload(); check('인터넷이 끊기면 받아 둔 목록과 받은 때', (await lines()).includes('새 이름') && !(await hidden('stale')), await lines()); soc.net = true;
  soc.on = false; soc.access = 'at3'; await reload(); check('소크에서 끊으면 다시 연결', (await text()).includes('소크 다시 연결') && (await hidden('home')) && !(await lines()).includes('새 이름'), await text());
  soc.on = true; await run(pop, `document.getElementById('connect').requestSubmit()`); await wait(300);
  soc.challenge = new URL(external.at(-1)).searchParams.get('challenge');
  await fetch(`http://127.0.0.1:${new URL(external.at(-1)).searchParams.get('pet')}/?code=${encodeURIComponent('good+code/1')}`); await wait(600);
  check('주소를 다시 넣지 않고 이어짐', (await lines()).includes('새 이름'));
  await menu(); await wait(50); item(lastMenu, '소크 연결 끊기').click(); await wait(200);
  check('연결 끊기', !(await hidden('connect')) && !(await hidden('home')) && !fs.readFileSync(path.join(dir, 'socrates.bin')).toString('latin1').includes('soc.example')); await menu(); await wait(50);
  check('끊은 뒤에는 메뉴에서 사라짐', !item(lastMenu, '소크 연결 끊기').visible);
  await press(); await press(); await wait(200);
  await run(pet, 'claudePet.petContextMenu()'); item(lastMenu, '꾸미기', '움직임', '낮잠 자기').click(); await wait(3200); await press(); await wait(400);
  check('자는 중에 눌러도 깨면서 펼쳐짐', fan.isVisible() && (await petState()).motion !== 'nap'); await press(); await wait(300);

  // 듀엣
  const DUET = 'https://claude.ai/messages';
  const typed = (v, t) => v.webContents.executeJavaScript(t ? `document.querySelector('[data-testid=chat-input]').textContent=${JSON.stringify(t)}` : `document.querySelector('[data-testid=chat-input]').textContent`);
  await toggle(); await wait(200);
  const projectView = view(); const projectUrlNow = projectView.webContents.getURL(); await typed(projectView, '프로젝트 쓰던 글');
  check('듀엣은 처음 고를 때까지 불러오지 않음', !loads.includes(DUET));
  await click('tabDuet'); await wait(600);
  const duetView = view();
  check('고르는 줄에서 듀엣으로', duetView !== projectView && duetView.webContents.getURL() === DUET && readConfig().lastChat === 'duet', duetView.webContents.getURL());
  check('같은 로그인을 씀', duetView.webContents.session === projectView.webContents.session);
  check('듀엣도 아래 끝까지 참', full(), duetView.getBounds());
  check('듀엣에도 디자인 적용', (await style(bubble, 'backgroundColor')) === 'rgb(245, 241, 236)');
  await menu(); await wait(50); check('듀엣에서는 앱에서 열기를 감춤', !item(lastMenu, '클로드 앱에서 열기').visible);
  await typed(duetView, '듀엣 쓰던 글');
  await click('tabProject'); await wait(200);
  check('프로젝트로 돌아와도 대화와 쓰던 글 유지', view() === projectView && projectView.webContents.getURL() === projectUrlNow && (await typed(projectView)) === '프로젝트 쓰던 글');
  await click('tabDuet'); await wait(200); await press(); await wait(200); await press(); await wait(300); check('펫을 두 번 누르면 모두 닫힘', !pop.isVisible() && !fan.isVisible());
  await press(); await choose('claude'); await wait(300);
  check('Claude 를 고르면 마지막에 보던 듀엣, 쓰던 글 유지', pop.isVisible() && view() === duetView && (await typed(duetView)) === '듀엣 쓰던 글' && loads.filter((u) => u === DUET).length === 1, loads.slice(-4));
  await duetView.webContents.loadURL('https://claude.ai/login?x=1'); await click('tabDuet'); await wait(200);
  check('로그인하는 중에는 그대로', duetView.webContents.getURL().includes('/login'));
  await duetView.webContents.loadURL('https://claude.ai/new').catch(() => {}); await wait(500);
  check('로그인을 마치면 듀엣으로', duetView.webContents.getURL() === DUET, duetView.webContents.getURL());
  await duetView.webContents.loadURL(CHAT); await wait(300); check('듀엣에서 연 다른 화면은 그대로 보임', duetView.webContents.getURL() === CHAT);
  await click('tabDuet'); await wait(400); check('듀엣을 다시 누르면 듀엣으로', duetView.webContents.getURL() === DUET);
  await menu(); await wait(50); item(lastMenu, '꾸미기', '글꼴').click(); await wait(200); await click('tabProject'); await wait(200);
  check('글꼴 화면에서 바로 프로젝트로', view() === projectView && (await hidden('fontPanel'))); await click('tabDuet'); await wait(200);
  online = false; duetView.webContents.reload(); await wait(500); check('듀엣이 안 열리면 알림', !(await hidden('toast'))); online = true;
  await click('tabProject'); await click('tabDuet'); await wait(500); check('다시 고르면 새로 불러옴', duetView.webContents.getURL() === DUET && (await hidden('toast')));
  await click('tabProject'); await wait(200);

  // Esc: 어디서든 클로드 첫 화면으로, 첫 화면이면 창을 닫음
  const NEW = 'https://claude.ai/new';
  const key = (w, code, type = 'keyDown') => w.webContents.sendInputEvent({ type, keyCode: code });
  const esc = async (w = pop) => { w.webContents.focus(); key(w, 'Escape'); key(w, 'Escape', 'keyUp'); await wait(400); };
  const write = async (w, t) => { await w.webContents.executeJavaScript(`document.querySelector('[data-testid=chat-input]').focus()`); w.webContents.focus(); for (const c of t) { key(w, c); key(w, c, 'char'); key(w, c, 'keyUp'); } await wait(100); };
  let here = ''; projectView.webContents.on('did-navigate', (_e, url) => { here = url; });
  const now = () => here;
  const talk = async () => { await click('tabProject'); await projectView.webContents.loadURL(CHAT); await wait(200); };
  const atHome = async () => pop.isVisible() && view() === projectView && now() === NEW && (await hidden('fontPanel')) && (await hidden('listPanel')) && projectView.webContents.isFocused();
  const openPop = async () => { await wait(100); if (!pop.isVisible()) await toggle(); await wait(300); };
  const viaMenu = async (l) => { await menu(); await wait(50); item(lastMenu, '꾸미기', l).click(); await wait(300); };
  await talk(); await esc(projectView); check('지난 대화에서 Esc 로 첫 화면', await atHome(), now());
  await esc(projectView); check('첫 화면에서 Esc 로 창이 닫힘', !pop.isVisible());
  await openPop(); check('다시 열면 첫 화면 그대로', await atHome()); await projectView.webContents.loadURL('https://claude.ai/settings/profile'); await wait(150); await esc(projectView); check('설정 화면에서도 첫 화면', await atHome(), now());
  await talk(); await viaMenu('글꼴'); check('글꼴 화면을 열면 글쇠를 받음', pop.webContents.isFocused() && !view());
  await run(pop, `document.getElementById('fontSearch').focus();document.getElementById('fontSearch').value='나눔'`); await esc(); check('글꼴을 찾던 중에도 한 번에 첫 화면', await atHome(), now());
  await talk(); await run(pop, `claudePet.showPanel('schedule')`); await wait(300); await esc(); check('일정에서도 한 번에 첫 화면', await atHome(), now());
  await click('tabDuet'); await wait(200); await esc(duetView); check('듀엣에서도 첫 화면, 듀엣은 그대로 둠', (await atHome()) && duetView.webContents.getURL() === DUET, now());
  await talk(); pop.webContents.focus(); await esc(); check('위쪽 줄에 초점이 있어도 같음', await atHome());
  const js = (c) => projectView.webContents.executeJavaScript(c);
  await talk(); await js(`window.menu = true; addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu) { menu = false; e.preventDefault(); } }); 1`);
  await esc(projectView); check('클로드의 메뉴가 열려 있으면 메뉴만 닫힘', now() === CHAT && pop.isVisible() && !(await js('menu')) && (await hidden('toast')));
  await esc(projectView); check('메뉴가 닫힌 뒤에는 첫 화면', await atHome());
  await talk(); key(projectView, 'Enter'); await wait(250); const before2 = await doing(); await write(projectView, 'ab'); key(projectView, 'Enter', 'keyDown'); await wait(250);
  check('글을 쓰고 Enter 를 누르면 받아 적음', before2 !== 'jot' && (await doing()) === 'jot', [before2, await doing()]);
  await talk(); await write(projectView, 'ab'); await esc(projectView);
  check('쓰던 글이 있으면 먼저 알림', now() === CHAT && (await toast()).includes('쓰던 글') && (await js(`document.querySelector('[data-testid=chat-input]').textContent`)).includes('ab'), await toast());
  await esc(projectView); check('한 번 더 누르면 첫 화면', await atHome(), now());
  await talk(); await write(projectView, 'ab'); await run(pop, `claudePet.showPanel('sheets')`); await wait(300); await esc();
  check('목록에서 눌러도 쓰던 글을 먼저 보임', view() === projectView && now() === CHAT && (await toast()).includes('쓰던 글')); await wait(3700); await esc(projectView);
  check('시간이 지나면 다시 물음', now() === CHAT && (await toast()).includes('쓰던 글')); await esc(projectView); await wait(100);
  await write(projectView, 'cd'); await esc(projectView); check('첫 화면에서는 쓰던 글이 있어도 창만 닫힘', !pop.isVisible()); await openPop();
  check('닫았다 열어도 쓰던 글 유지', (await atHome()) && (await js(`document.querySelector('[data-testid=chat-input]').textContent`)).includes('cd'));
  await talk(); await js(`onbeforeunload = (e) => { e.preventDefault(); return ''; }; 1`); await wait(3600); await projectView.webContents.executeJavaScript('1', true); await esc(projectView); await wait(200);
  check('클로드가 남은 것이 있다고 하면 먼저 알림', now() === CHAT && pop.isVisible() && (await toast()).includes('쓰던 글'), [now(), await toast()]);
  await esc(projectView); await wait(200); check('그래도 한 번 더 누르면 첫 화면', await atHome(), now());

  // 일정 알림
  {
    const { titleTime, isPrivate, dueAlerts, bubblePlace } = require('../src/lib/alerts.js');
    const { parseLine } = require('../src/lib/line.js');
    const line = (t) => { const r = parseLine(t, '2027-03-05', '2027-03-02'); return r && `${r.due.slice(2)} ${r.title}`; };
    const odd = Object.entries({
      ' 책  반납 ': '27-03-05 책 반납', '3/7 협의록 확인': '27-03-07 협의록 확인', '3월 7일까지 협의록': '27-03-07 협의록', '3/7(일) 협의록': '27-03-07 협의록',
      '1/7 협의록': '28-01-07 협의록', '내일 책 반납': '27-03-03 책 반납', '모레까지 제출': '27-03-04 제출', '오늘의 질문 정리': '27-03-05 오늘의 질문 정리', '내일': '27-03-05 내일',
      '2/30 확인': '27-03-05 2/30 확인', '1/2학기 계획': '27-03-05 1/2학기 계획', '13/2 확인': '27-03-05 13/2 확인', '3/7': '27-03-05 3/7', '  ': null,
    }).filter(([t, want]) => line(t) !== want).map(([t]) => [t, line(t)]);
    check('한 줄에서 날짜와 할 일을 읽음', !odd.length, odd);
    const periods = [{ no: 3, start: '11:05' }, { no: 5, start: '13:40' }];
    const wrong = Object.entries({
      '15:50 사정회 (정보실)': '15:50', '16시 퇴임식': '16:00', '1310 관리위원회': '13:10', '5교시 예방교육': '13:40', '3-4교시 행사': '11:05', '4시 30분 협의회': '16:30', '오전 9시 회의': '09:00',
      '오후 12시 반 모임': '12:30', '12:30~13:20 연수': '12:30', '~ 16:30 제출': '16:30', '8시 등교 지도': '08:00', '2반 3시 청소': '15:00', '4시 반배정 회의': '16:00',
      '방과후 수업': '', '1, 2학년 시험': '', '3시간 대여': '', '노트북 3시간 대여': '', '2027 학사 계획': '', '2030 교육': '', '1:1 상담': '', '7교시 행사': '', '1500 원 정산': '', '1200부 인쇄': '', '1/7 협의': '', '2시기 평가': '', '25:10 오류': '',
    }).filter(([title, time]) => titleTime(title, periods) !== time).map(([title]) => [title, titleTime(title, periods)]);
    check('제목의 시각은 분명할 때만 읽음', !wrong.length, wrong);
    const day = '2027-01-04';
    const plain = (title, start, allDay) => ({ id: title, title, start: allDay ? day : `${day}T${start}`, end: day, allDay });
    const list = (m) => dueAlerts([plain('1310 위원회', '09:00'), plain('연수', '09:05'), plain('15:50 사정회', '', true), plain('종일 행사', '', true)], periods, day, m).map((a) => `${a.time} ${a.title} ${a.left}`).join();
    check('10분 전부터 시작할 때까지만, 제목의 시각이 먼저', list(534) === '' && list(535) === '09:05 연수 10' && list(544) === '09:05 연수 1' && list(545) === '' && list(780) === '13:10 위원회 10' && list(945) === '15:50 사정회 5', [535, 780, 945].map(list));
    check('이름이나 사정이 드러날 제목은 가림', ['방과후 김가나', '김가나 학생 확인', '학부모 상담', '박다라과 면담'].every(isPrivate) && !['15:50 사정회 (정보실)', '교과 협의회', '5교시 예방교육', '전입생 평가 안내', '유인물 등사'].some(isPrivate));
    const area = { x: 0, y: 0, width: 1536, height: 816 }, size = { width: 292, height: 92 };
    const spot = (x, y, avoid) => { const b = bubblePlace({ x, y, width: 108, height: 108 }, area, size, avoid); return [b.x, b.y].join(); };
    check('말풍선 자리', spot(700, 500) === '608,404' && spot(1400, 500) === '1244,404' && spot(700, 10) === '404,18' && spot(700, 600, { x: 560, y: 150, width: 360, height: 440 }) === '404,608', [spot(700, 500), spot(1400, 500), spot(700, 10), spot(700, 600, { x: 560, y: 150, width: 360, height: 440 })]);
  }
  if (!nearMidnight) {
    if (pop.isVisible()) { await press(); await press(); }
    await wait(300);
    const [a, b] = [soon(7), soon(9)];
    EVENTS.push({ id: 'n1', summary: `${a} 사정회`, start: { date: today }, end: { date: addDays(today, 1) } }, { id: 'n2', summary: '학부모 상담', start: { dateTime: at(0, b) }, end: { dateTime: at(0, b) } });
    await press(); await choose('sheets'); await wait(300); await submit('soc.example');
    soc.challenge = new URL(external.at(-1)).searchParams.get('challenge');
    await fetch(`http://127.0.0.1:${new URL(external.at(-1)).searchParams.get('pet')}/?code=${encodeURIComponent('good+code/1')}`); await wait(900);
    const says = () => run(bubble2, `document.getElementById('list').innerText.split('\\n').map((l) => l.trim()).filter(Boolean).join('|')`);
    const apart = (p, q) => p.x >= q.x + q.width || p.x + p.width <= q.x || p.y >= q.y + q.height || p.y + p.height <= q.y;
    check('다가오는 일정을 말풍선으로', bubble2.isVisible() && new RegExp(`^${a} ?사정회\\|[67]분 뒤\\|${b} ?일정\\|[89]분 뒤 · 눌러서 보기$`).test((await says())), await says());
    check('초점을 가져가지 않고 열린 창과 겹치지 않음', !bubble2.isFocusable() && apart(bubble2.getBounds(), pop.getBounds()), [bubble2.getBounds(), pop.getBounds()]);
    if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, 'bubble.png'), (await bubble2.webContents.capturePage()).toPNG());
    await run(bubble2, `document.querySelectorAll('.open')[1].click()`); await wait(100);
    check('누르면 가린 제목이 보임', (await says()).includes('학부모 상담') && bubble2.isVisible(), await says());
    await press(); await wait(300); check('단추가 펼쳐지면 비켜 줌', fan.isVisible() && !bubble2.isVisible());
    await press(); await wait(400); check('접으면 다시 보임', bubble2.isVisible());
    await run(bubble2, `document.querySelectorAll('.close')[0].click()`); await wait(150);
    check('닫으면 그 알림만 사라짐', bubble2.isVisible() && !(await says()).includes('사정회'), await says());
    await run(bubble2, `document.querySelector('.open').click()`); await wait(400);
    check('펼친 알림을 누르면 일정이 열림', !bubble2.isVisible() && pop.isVisible() && (await run(pop, `document.getElementById('title').textContent`)) === '일정');
    await menu(); await wait(50); item(lastMenu, '일정 10분 전에 알리기').click(); await wait(50); check('알림을 끌 수 있음', readConfig().alerts === false);
    await press(); await press(); await wait(300);
  }

  // 펼칠 자리: 화면 어디에 두어도 모두 화면 안에 겹치지 않게
  {
    const { fanLayout } = require('../src/lib/fan.js');
    const bad = [];
    for (const count of [3, 4, 5]) for (const area of [{ x: 0, y: 0, width: 1536, height: 816 }, { x: -1920, y: 40, width: 1920, height: 1040 }]) {
      for (let x = area.x - 110; x <= area.x + area.width - 30; x += 23) for (let y = area.y - 110; y <= area.y + area.height - 30; y += 23) {
        const items = Array.from({ length: count }, (_, i) => ({ id: 'n' + i }));
        const { bounds, spots: at } = fanLayout({ x, y, width: 140, height: 140 }, area, items);
        const cx = bounds.x + bounds.width / 2, cy = bounds.y + bounds.height / 2;
        const inside = at.every((p) => cx + p.x - p.r >= area.x && cx + p.x + p.r <= area.x + area.width && cy + p.y - p.r >= area.y && cy + p.y + p.r <= area.y + area.height);
        const apart = at.every((p, i) => at.every((q, j) => j <= i || Math.hypot(p.x - q.x, p.y - q.y) >= p.r + q.r + 2)) && at.every((p) => Math.hypot(p.x, p.y) > 100 && Math.abs(p.x) + p.r + 20 < bounds.width / 2 && Math.abs(p.y) + p.r + 20 < bounds.height / 2);
        if (!inside || !apart) bad.push([count, x, y, inside, apart]);
      }
    }
    check('단추가 셋이든 다섯이든 화면 안에서 겹치지 않음', !bad.length, [bad.length, bad.slice(0, 5)]);
  }

  // 펫 끌기
  await run(pet, 'claudePet.petDragStart()');
  const p0 = pet.getBounds();
  for (let i = 0; i < 100; i++) await run(pet, `claudePet.petDragStep(${i % 2 ? -7 : 5},${i % 3 ? -2 : 1})`);
  const p1 = pet.getBounds();
  await run(pet, 'claudePet.petDrop()'); await wait(100);
  check('끌고 난 뒤에도 그림이 제자리', sameSpot(), stage.getBounds());
  check('100번 끌어도 펫 크기와 간 거리가 맞음', near(p1.width, 140) && near(p1.height, 140) && near(p1.x - p0.x, -100) && near(p1.y - p0.y, -98), p1);

  if (process.env.SHOTS) {
    fs.mkdirSync(process.env.SHOTS, { recursive: true });
    for (const [n, x, y] of [['mid', 500, 300], ['corner', 10000, 10000]]) {
      const wa = require('electron').screen.getPrimaryDisplay().workArea;
      if (pop.isVisible()) { await press(); await press(); }
      pet.setBounds({ x: Math.min(x, wa.width - 164), y: Math.min(y, wa.height - 188), width: 140, height: 140 }); await wait(200);
      await press(); await wait(700);
      fs.writeFileSync(path.join(process.env.SHOTS, `fan-${n}.png`), (await fan.webContents.capturePage()).toPNG());
      fs.writeFileSync(path.join(process.env.SHOTS, `fan-${n}-stage.png`), (await stage.webContents.capturePage()).toPNG());
      fs.writeFileSync(path.join(process.env.SHOTS, `fan-${n}.json`), JSON.stringify({ fan: fan.getBounds(), stage: stage.getBounds(), wa }));
      await press(); await wait(300);
    }
    await toggle(); await wait(300);
    const names = { white: '하양', talk: '메신저', mint: '민트', none: '클로드 원래 화면' };
    pop.setPosition(60, 60);
    const save = async (n) => {
      await wait(700);
      const v = view();
      const top = await pop.webContents.capturePage();
      fs.writeFileSync(path.join(process.env.SHOTS, n + '-top.png'), top.toPNG());
      if (v) fs.writeFileSync(path.join(process.env.SHOTS, n + '-view.png'), (await v.webContents.capturePage()).toPNG());
    };
    for (const [id, label] of Object.entries(names)) {
      await menu(); await wait(100); item(lastMenu, '꾸미기', '채팅창 디자인', label).click(); await save(id);
    }
    await menu(); await wait(100); item(lastMenu, '꾸미기', '채팅창 디자인', '하양').click();
    await run(pop, `claudePet.setFont({font:'Nanum Pen Script',scale:130})`); await save('pen');
    await run(pop, `claudePet.setFont({font:'',scale:100})`);
  }
  console.log(failed ? `실패 ${failed}개` : '모두 통과');
  app.exit(failed ? 1 : 0);
}).catch((e) => { console.log('ERR', e.stack); app.exit(1); });
