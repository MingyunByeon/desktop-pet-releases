'use strict';
/**
 * 진짜 Electron 으로 앱을 띄워 확인한다. claude.ai 는 fake-claude.html 로 바꿔치기한다.
 * 실행: npm test        그림만: SHOTS=폴더 npm test
 */
const { app, session, BrowserWindow, Menu, shell, dialog } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const A = '12345678-1234-4abc-9def-123456789abc';
const B = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const CHAT = 'https://claude.ai/chat/99999999-1111-4222-8333-444444444444';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-test-'));
app.setPath('userData', dir);
// 시험하는 PC 의 '애니메이션 효과' 설정과 상관없이 같은 결과가 나오게 한다
app.commandLine.appendSwitch(process.env.STILL ? 'force-prefers-reduced-motion' : 'force-prefers-no-reduced-motion');
// 1.2.0 을 쓰던 사람이 새 판으로 바꾼 경우: 동작·캐릭터 설정이 없는 옛 설정 파일
const OLD = { version: 1, projects: [], lastSelectedProjectId: null, alwaysOnTop: true, theme: 'white', font: '', fontScale: 100, characterImage: null, petPosition: { x: 500, y: 400 }, popupSize: { width: 480, height: 680 } };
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
require('../src/main.js');

app.whenReady().then(async () => {
  await wait(1500);
  const pet = BrowserWindow.getAllWindows().find((w) => w.getTitle().includes('캐릭터'));
  const stage = BrowserWindow.getAllWindows().find((w) => w.getTitle().includes('무대'));
  const fan = BrowserWindow.getAllWindows().find((w) => w.getTitle().includes('고르기'));
  const pop = BrowserWindow.getAllWindows().find((w) => ![pet, stage, fan].includes(w));
  const run = (w, code) => w.webContents.executeJavaScript(code, true);
  const click = (id) => run(pop, `document.getElementById('${id}').click()`);
  const hidden = (id) => run(pop, `document.getElementById('${id}').classList.contains('hidden')`);
  const view = () => pop.contentView.children.find((c) => c.webContents && c.webContents !== pop.webContents);
  const style = (sel, prop) => view().webContents.executeJavaScript(`getComputedStyle(document.querySelector(${JSON.stringify(sel)}))[${JSON.stringify(prop)}]`);
  const press = () => run(pet, 'claudePet.petClick()');
  const choose = (id) => run(fan, `document.getElementById('${id}').click()`);
  // 대화창 여닫기: 열 때는 펫을 누르고 프로젝트를 고른다
  const toggle = async () => { const open = pop.isVisible(); await press(); if (!open) await choose('project'); };

  // 펫 그림과 움직임
  const near = (a, b) => Math.abs(a - b) <= 2; // 배율 125% 에서는 1~2px 어긋나게 읽힌다
  const petState = () => run(stage, 'petStage.state()');
  const sameSpot = () => { const a = pet.getBounds(), b = stage.getBounds(); return near(a.x - b.x, 30) && near(a.y - b.y, 66) && near(a.width, 140) && near(b.width, 200) && near(b.height, 210); };
  check('옛 설정에서 자리를 이어받고 소크라테스가 나옴', pet.getBounds().x === 500 && (await run(stage, `!!document.querySelector('#char .sign') && document.querySelectorAll('#char .hand').length`)) === 2, pet.getBounds());
  check('그림 창이 펫 자리에 맞음', sameSpot(), [pet.getBounds(), stage.getBounds()]);
  check('그림 창은 초점을 받지 않음', !stage.isFocusable());
  check('켜면 손을 흔듦', (await petState()).motion === 'wave', await petState());
  await run(pet, 'claudePet.petContextMenu()'); await wait(100);
  const labels = item(lastMenu, '움직임').submenu.items.map((i) => i.label).filter(Boolean);
  check('움직임 메뉴', ['활발하게', '보통', '조용히', '낮잠 자기', '고민하기', '백덤블링', '질문하기', '수염 쓰다듬기'].every((l) => labels.includes(l)) && !labels.includes('별 가리키기'), labels);
  item(lastMenu, '움직임', '백덤블링').click(); await wait(700);
  let ps = await petState();
  check('백덤블링을 시키면 뛰어서 돎', ps.motion === 'backflip' && ps.current.y < -20 && ps.current.r < -60, ps);
  await toggle(); await wait(150);
  check('도는 중에 눌러도 창이 바로 열림', pop.isVisible() && ['press', null].includes((await petState()).motion));
  await toggle(); await wait(700);
  item(lastMenu, '움직임', '낮잠 자기').click(); await wait(3600);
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
  await run(pet, 'claudePet.petContextMenu()'); await wait(50); item(lastMenu, '캐릭터', '칸트').click(); await wait(200);
  await run(pet, 'claudePet.petContextMenu()'); await wait(50);
  check('칸트로 바꾸면 산책이 메뉴에 나옴', readConfig().character === 'kant' && !!item(lastMenu, '움직임', '시간 맞춰 산책하기') && !item(lastMenu, '움직임', '질문하기'));
  item(lastMenu, '캐릭터', '민트').click(); await wait(200);
  check('민트도 그대로 고를 수 있음', readConfig().character === 'mint' && (await run(stage, `document.querySelectorAll('#char .hand').length`)) === 0);
  await run(pet, 'claudePet.petContextMenu()'); await wait(50); item(lastMenu, '움직임', '조용히').click(); item(lastMenu, '캐릭터', '소크라테스').click(); await wait(200);
  check('조용히로 바꾸면 저장되고 전달됨', readConfig().level === 'calm' && (await petState()).level === 'calm' && readConfig().character === 'socrates');
  const picks = await run(stage, `Object.keys(petStage.MOTIONS).filter((i) => petStage.canPlay(i)).length`);
  check('소크라테스 동작 수', picks === 12, picks);
  await wait(2500);

  // 처음 실행: 관리 화면 대신 클로드 프로젝트 목록
  check('켜 두면 누르기 전에 미리 불러 둠', loads[0] === 'https://claude.ai/new', loads);
  const t0 = Date.now(); await toggle(); while (!pop.isVisible()) await wait(5);
  check('누르면 바로 뜸', Date.now() - t0 < 400 && view() && !view().webContents.isLoading(), Date.now() - t0);
  await wait(300);
  const foot = await run(pop, `(()=>{const r=document.getElementById('projectSelect').getBoundingClientRect();return [r.left,innerHeight-r.bottom]})()`);
  const vb = view().getBounds();
  check('프로젝트 고르기가 왼쪽 아래에 있고 대화가 가리지 않음', foot[0] < 20 && foot[1] < 12 && vb.y === 36 && Math.abs(vb.y + vb.height + 44 - pop.getContentSize()[1]) <= 1, [foot, vb]);
  check('처음 열면 바로 새 대화', view() && view().webContents.getURL() === 'https://claude.ai/new', view() && view().webContents.getURL());
  check('프로젝트가 아니면 + 숨김', await hidden('btnSave'));
  await view().webContents.loadURL(`https://claude.ai/project/${A}`); await wait(400);
  check('프로젝트를 열면 + 보임', !(await hidden('btnSave')));
  await click('btnSave'); await wait(400);
  check('+ 한 번으로 저장', readConfig().projects[0]?.id === A && readConfig().projects[0].name === '예시 프로젝트', readConfig().projects);
  check('저장 뒤 + 숨김', await hidden('btnSave'));

  // 관리 화면
  await run(pop, `s=document.getElementById('projectSelect');s.value='__manage__';s.dispatchEvent(new Event('change'))`); await wait(300);
  check('관리 화면이 보이고 클로드 화면은 내려감', !(await hidden('drawer')) && !view());
  const submit = (name, url) => run(pop, `document.getElementById('formName').value=${JSON.stringify(name)};document.getElementById('formUrl').value=${JSON.stringify(url)};document.getElementById('projectForm').requestSubmit()`);
  await submit('나쁜 주소', 'https://example.com/project/' + B); await wait(200);
  check('다른 사이트 주소는 거절하고 빨간 테두리', readConfig().projects.length === 1 && (await run(pop, `document.getElementById('formUrl').classList.contains('bad')`)));
  await submit('두 번째 프로젝트', B); await wait(500);
  check('주소로 추가하면 바로 열림', readConfig().projects.length === 2 && view().webContents.getURL().endsWith(B));
  await run(pop, 'claudePet.openDrawer()'); await wait(200);
  await run(pop, `document.querySelectorAll('.edit')[1].click()`);
  await run(pop, `document.getElementById('formName').value='쓰는 중'`);
  pop.webContents.send('state:changed', await run(pop, 'claudePet.getState()')); await wait(100);
  check('고치는 중 화면이 바뀌어도 글이 남음', (await run(pop, `document.getElementById('formName').value`)) === '쓰는 중');
  await run(pop, `document.getElementById('projectForm').requestSubmit()`); await wait(200);
  check('이름 고치기', readConfig().projects[1].name === '쓰는 중');
  await run(pop, `window.confirm=()=>true;document.querySelectorAll('.del')[1].click()`); await wait(200);
  check('목록에서 빼기', readConfig().projects.length === 1);
  await submit('두 번째 프로젝트', B); await wait(400);

  // 왼쪽 아래에서 고르기
  const pick = (v) => run(pop, `s=document.getElementById('projectSelect');s.value='${v}';s.dispatchEvent(new Event('change'))`);
  check('고르기에 설정한 프로젝트가 모두 있음', (await run(pop, `[...document.getElementById('projectSelect').options].map(o=>o.textContent).join()`)) === '예시 프로젝트,두 번째 프로젝트,프로젝트 없이,프로젝트 추가·관리', await run(pop, `[...document.getElementById('projectSelect').options].map(o=>o.textContent).join()`));
  await pick(A); await wait(400); check('고르면 그 프로젝트로', view().webContents.getURL().endsWith(A) && readConfig().lastSelectedProjectId === A);
  await pick(''); await wait(400); check('프로젝트 없이를 고르면 보통 대화', view().webContents.getURL() === 'https://claude.ai/new' && readConfig().lastSelectedProjectId === null);
  await pick(B); await wait(400); check('다시 프로젝트로', view().webContents.getURL().endsWith(B));

  // 대화 유지
  await view().webContents.loadURL(CHAT);
  await view().webContents.executeJavaScript(`document.querySelector('[data-testid=chat-input]').textContent='쓰던 글'`);
  const size0 = pop.getBounds();
  for (let i = 0; i < 10; i++) { await run(pop, 'claudePet.hidePopup()'); await wait(50); await toggle(); await wait(100); }
  check('10번 여닫아도 대화·쓰던 글·크기 유지', view().webContents.getURL() === CHAT
    && (await view().webContents.executeJavaScript(`document.querySelector('[data-testid=chat-input]').textContent`)) === '쓰던 글'
    && JSON.stringify(pop.getBounds()) === JSON.stringify(size0), pop.getBounds());

  // 디자인
  await click('btnMore'); await wait(200);
  check('⋯ 메뉴', !!item(lastMenu, '채팅창 디자인', '메신저'));
  const bubble = '.cds-message-bubble';
  check('기본 디자인 적용', (await style(bubble, 'backgroundColor')) === 'rgb(232, 243, 255)', await style(bubble, 'backgroundColor'));
  const inner = '[data-testid="user-message"]';
  check('예전 말풍선에도 적용', (await style('[data-user-message-bubble]', 'backgroundColor')) === 'rgb(232, 243, 255)');
  check('말풍선이 한 겹', (await style(inner, 'backgroundColor')) === 'rgba(0, 0, 0, 0)' && (await style(inner, 'borderTopLeftRadius')) === '0px' && (await style(bubble, 'paddingLeft')) === '16px');
  item(lastMenu, '채팅창 디자인', '메신저').click(); await wait(300);
  check('메신저로 바꾸기', (await style(bubble, 'backgroundColor')) === 'rgb(207, 227, 251)' && readConfig().theme === 'talk');
  view().webContents.reload(); await wait(700);
  check('새로 고쳐도 디자인 유지', (await style(bubble, 'backgroundColor')) === 'rgb(207, 227, 251)');
  await click('btnMore'); await wait(100); item(lastMenu, '채팅창 디자인', '민트').click(); await click('btnMore'); await wait(300);
  item(lastMenu, '채팅창 디자인', '클로드 원래 화면').click(); await wait(300);
  check('원래 화면으로 되돌리기', (await style(bubble, 'backgroundColor')) === 'rgb(240, 238, 230)', await style(bubble, 'backgroundColor'));
  await view().webContents.executeJavaScript(`document.documentElement.dataset.mode='dark'`);
  await click('btnMore'); await wait(100); item(lastMenu, '채팅창 디자인', '하양').click(); await wait(300);
  check('어두운 화면에는 덧입히지 않음', (await style(bubble, 'backgroundColor')) === 'rgb(240, 238, 230)');
  await view().webContents.executeJavaScript(`document.documentElement.dataset.mode='light'`);

  // 글꼴
  await click('btnMore'); await wait(100); item(lastMenu, '글꼴').click(); await wait(900);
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
  check('위쪽 줄 글꼴이 바뀜', (await run(pop, `getComputedStyle(document.getElementById('projectSelect')).fontFamily`)).startsWith(`"${family}"`));
  check('코드는 고정폭', (await style('.font-claude-response code', 'fontFamily')).startsWith('D2Coding'), await style('.font-claude-response code', 'fontFamily'));
  await run(pop, `claudePet.setFont({font:'x"}body{display:none} \\\\',scale:999})`); await wait(200);
  check('이상한 글꼴 이름은 걸러 냄', (await style('body', 'display')) !== 'none' && !/["{}\\]/.test(readConfig().font) && readConfig().fontScale === 120, readConfig());
  await run(pop, `claudePet.setFont({font:'',scale:100})`); await wait(200);
  check('기본 글꼴로 되돌리기', (await style('.font-claude-response', 'zoom')) === '1');

  // 로그인 창·바깥 주소
  const vjs = (c) => view().webContents.executeJavaScript(c, true);
  const child = () => BrowserWindow.getAllWindows().find((w) => ![pet, pop, stage, fan].includes(w));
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
  await click('btnMore'); await wait(100); item(lastMenu, '클로드 앱에서 열기').click(); await wait(100);
  check('클로드 앱 링크', external.at(-1) === `claude://claude.ai/project/${B}`, external.at(-1));

  // 인터넷이 끊긴 경우
  online = false; view().webContents.reload(); await wait(700);
  check('안 열리면 알림', !(await hidden('toast')));
  online = true; await run(pop, 'claudePet.hidePopup()'); await toggle(); await wait(700);
  check('다시 누르면 새로 불러옴', view().webContents.getURL().endsWith(B) && (await style(bubble, 'backgroundColor')) === 'rgb(232, 243, 255)', view().webContents.getURL());

  // 펼쳐지는 단추
  await run(pop, 'claudePet.hidePopup()'); await wait(200);
  const fanState = () => run(fan, `(() => { const f = document.getElementById('fan'); return { open: f.className, shown: [...f.children].filter((e) => getComputedStyle(e).opacity > 0.9).map((e) => e.id).join() }; })()`);
  const center = (id) => run(fan, `(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
  await press(); await wait(450);
  check('펫을 누르면 세 갈래로 펼쳐짐', fan.isVisible() && !pop.isVisible() && (await fanState()).shown === 'schedule,sheets,claude', await fanState());
  check('펼친 동안 펫은 얌전히', (await petState()).chatOpen);
  const spots = await Promise.all(['schedule', 'sheets', 'claude'].map(center));
  check('왼쪽부터 일정, 시트, Claude', spots[0].x < spots[1].x && spots[1].x < spots[2].x && spots[1].y < spots[0].y, spots);
  const mouse = async (id, ...types) => { const c = await center(id); for (const type of types) fan.webContents.sendInputEvent({ type, ...c, button: 'left', clickCount: 1 }); };
  await mouse('claude', 'mouseMove'); await wait(400);
  check('Claude 에 마우스를 올리면 프로젝트와 듀엣', (await fanState()).shown === 'schedule,sheets,claude,project,duet', await fanState());
  await mouse('sheets', 'mouseMove'); await wait(300);
  check('다른 단추로 가면 접힘', (await fanState()).shown === 'schedule,sheets,claude', await fanState());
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
  await choose('sheets'); await wait(300);
  check('시트는 브라우저로 열고 접힘', external.at(-1) === 'https://docs.google.com/spreadsheets/' && !fan.isVisible() && !pop.isVisible());
  await press(); await wait(100); await choose('schedule'); await wait(300);
  check('일정도 브라우저로', external.at(-1) === 'https://calendar.google.com/' && !fan.isVisible());
  await run(pet, 'claudePet.petContextMenu()'); item(lastMenu, '움직임', '낮잠 자기').click(); await wait(3200); await press(); await wait(400);
  check('자는 중에 눌러도 깨면서 펼쳐짐', fan.isVisible() && (await petState()).motion !== 'nap'); await press(); await wait(300);

  // 듀엣
  const DUET = 'https://claude.ai/messages';
  const typed = (v, t) => v.webContents.executeJavaScript(t ? `document.querySelector('[data-testid=chat-input]').textContent=${JSON.stringify(t)}` : `document.querySelector('[data-testid=chat-input]').textContent`);
  await toggle(); await wait(200);
  const projectView = view(); const projectUrlNow = projectView.webContents.getURL(); await typed(projectView, '프로젝트 쓰던 글');
  check('듀엣은 처음 고를 때까지 불러오지 않음', !loads.includes(DUET));
  await click('tabDuet'); await wait(600);
  const duetView = view();
  check('위쪽 줄에서 듀엣으로', duetView !== projectView && duetView.webContents.getURL() === DUET && readConfig().lastChat === 'duet', duetView.webContents.getURL());
  check('같은 로그인을 씀', duetView.webContents.session === projectView.webContents.session);
  check('듀엣에서는 아래쪽 줄이 없고 끝까지 참', (await hidden('footer')) && Math.abs(duetView.getBounds().y + duetView.getBounds().height - pop.getContentSize()[1]) <= 1, duetView.getBounds());
  check('듀엣에도 디자인 적용', (await style(bubble, 'backgroundColor')) === 'rgb(232, 243, 255)');
  await click('btnMore'); await wait(50); check('듀엣에서는 앱에서 열기를 감춤', !item(lastMenu, '클로드 앱에서 열기').visible);
  await typed(duetView, '듀엣 쓰던 글');
  await click('tabProject'); await wait(200);
  check('프로젝트로 돌아와도 대화와 쓰던 글 유지', view() === projectView && projectView.webContents.getURL() === projectUrlNow && (await typed(projectView)) === '프로젝트 쓰던 글' && !(await hidden('footer')));
  await press(); await wait(200); check('대화창이 열려 있을 때 펫을 누르면 닫힘', !pop.isVisible() && !fan.isVisible());
  await press(); await choose('duet'); await wait(300);
  check('펼친 단추에서 듀엣, 쓰던 글 유지', pop.isVisible() && view() === duetView && (await typed(duetView)) === '듀엣 쓰던 글' && loads.filter((u) => u === DUET).length === 1, loads.slice(-4));
  await duetView.webContents.loadURL('https://claude.ai/login?x=1'); await click('tabDuet'); await wait(200);
  check('로그인하는 중에는 그대로', duetView.webContents.getURL().includes('/login'));
  await duetView.webContents.loadURL('https://claude.ai/new').catch(() => {}); await wait(500);
  check('로그인을 마치면 듀엣으로', duetView.webContents.getURL() === DUET, duetView.webContents.getURL());
  await duetView.webContents.loadURL(CHAT); await wait(300); check('듀엣에서 연 다른 화면은 그대로 보임', duetView.webContents.getURL() === CHAT);
  await click('tabDuet'); await wait(400); check('듀엣을 다시 누르면 듀엣으로', duetView.webContents.getURL() === DUET);
  await click('btnMore'); await wait(50); item(lastMenu, '프로젝트 관리').click(); await wait(200);
  check('프로젝트 관리는 프로젝트 쪽에서', readConfig().lastChat === 'project' && !(await hidden('drawer')) && !view());
  await click('tabDuet'); await wait(200); check('관리 화면에서 바로 듀엣으로', view() === duetView && (await hidden('drawer')));
  online = false; duetView.webContents.reload(); await wait(500); check('듀엣이 안 열리면 알림', !(await hidden('toast'))); online = true;
  await click('tabProject'); await click('tabDuet'); await wait(500); check('다시 고르면 새로 불러옴', duetView.webContents.getURL() === DUET && (await hidden('toast')));
  await click('tabProject'); await wait(200);

  // 펼칠 자리: 화면 어디에 두어도 모두 화면 안에 겹치지 않게
  {
    const { fanLayout } = require('../src/lib/fan.js');
    const items = [{ id: 'a' }, { id: 'b' }, { id: 'c', children: [{ id: 'd' }, { id: 'e' }] }];
    const bad = [];
    for (const area of [{ x: 0, y: 0, width: 1536, height: 816 }, { x: -1920, y: 40, width: 1920, height: 1040 }]) {
      for (let x = area.x - 110; x <= area.x + area.width - 30; x += 23) for (let y = area.y - 110; y <= area.y + area.height - 30; y += 23) {
        const { bounds, spots: at } = fanLayout({ x, y, width: 140, height: 140 }, area, items);
        const cx = bounds.x + bounds.width / 2, cy = bounds.y + bounds.height / 2;
        const inside = at.every((p) => cx + p.x - p.r >= area.x && cx + p.x + p.r <= area.x + area.width && cy + p.y - p.r >= area.y && cy + p.y + p.r <= area.y + area.height);
        const apart = at.every((p, i) => at.every((q, j) => j <= i || Math.hypot(p.x - q.x, p.y - q.y) >= p.r + q.r + 4)) && at.every((p) => Math.hypot(p.x, p.y) > 100);
        if (!inside || !apart) bad.push([x, y, inside, apart]);
      }
    }
    check('화면 어디서나 단추가 화면 안에서 겹치지 않음', !bad.length, [bad.length, bad.slice(0, 5)]);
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
      if (pop.isVisible()) await press();
      pet.setBounds({ x: Math.min(x, wa.width - 164), y: Math.min(y, wa.height - 188), width: 140, height: 140 }); await wait(200);
      await press(); await wait(300); await choose('claude'); await wait(700);
      fs.writeFileSync(path.join(process.env.SHOTS, `fan-${n}.png`), (await fan.webContents.capturePage()).toPNG());
      fs.writeFileSync(path.join(process.env.SHOTS, `fan-${n}-stage.png`), (await stage.webContents.capturePage()).toPNG());
      fs.writeFileSync(path.join(process.env.SHOTS, `fan-${n}.json`), JSON.stringify({ fan: fan.getBounds(), stage: stage.getBounds(), wa }));
      await press(); await wait(300);
    }
    await toggle(); await wait(300);
    const names = { white: '하양', talk: '메신저', mint: '민트', none: '클로드 원래 화면' };
    await run(pop, `claudePet.updateProject({id:'${A}',name:'예시 프로젝트',urlOrId:'${A}'}).then(()=>claudePet.selectProject('${A}'))`); await wait(800);
    pop.setPosition(60, 60);
    const save = async (n) => {
      await wait(700);
      const v = view();
      const top = await pop.webContents.capturePage();
      fs.writeFileSync(path.join(process.env.SHOTS, n + '-top.png'), top.toPNG());
      if (v) fs.writeFileSync(path.join(process.env.SHOTS, n + '-view.png'), (await v.webContents.capturePage()).toPNG());
    };
    for (const [id, label] of Object.entries(names)) {
      await click('btnMore'); await wait(100); item(lastMenu, '채팅창 디자인', label).click(); await save(id);
    }
    await click('btnMore'); await wait(100); item(lastMenu, '채팅창 디자인', '하양').click();
    await run(pop, `claudePet.setFont({font:'Nanum Pen Script',scale:130})`); await save('pen');
    await run(pop, `claudePet.setFont({font:'',scale:100})`);
    await run(pop, 'claudePet.openDrawer()'); await save('manage');
  }
  console.log(failed ? `실패 ${failed}개` : '모두 통과');
  app.exit(failed ? 1 : 0);
}).catch((e) => { console.log('ERR', e.stack); app.exit(1); });
