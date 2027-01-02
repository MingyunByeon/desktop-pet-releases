'use strict';

/**
 * 클로드 펫 — Electron 메인 프로세스
 *
 * 구성
 *  - petWindow   : 누르기·끌기·우클릭을 받는 보이지 않는 창 (140x140, 항상 위)
 *  - stageWindow : 펫을 그리는 창. 백덤블링이 잘리지 않게 더 크고, 마우스는 모두 통과시켜 둘레를 가리지 않는다.
 *  - fanWindow   : 펫을 누르면 둘레로 펼쳐지는 단추들 (일정 · 시트 · Claude). 갈래를 오가는 길은 이것 하나뿐이다.
 *  - bubbleWindow: 일정이 다가오면 펫 머리 위에 뜨는 말풍선
 *  - popupWindow : 고른 것 하나만 담는 프레임리스 창 (이름과 고르는 줄 + 아래에 목록이나 Claude 웹 뷰)
 *  - panes       : WebContentsView (partition: 'persist:claude') 둘. 프로젝트 대화와 듀엣을 따로 두어 오가도 그대로 남는다.
 *                  사용자가 내장 뷰의 실제 Claude 입력창에 입력하므로, 그 대화는 Claude 계정의 해당 프로젝트에
 *                  그대로 저장된다. 겉모습은 lib/themes.js 의 CSS 만 덧입힌다. (쿠키 스크래핑 / 비공식 API 호출 없음 — 실제 웹 세션만 사용)
 */

const {
  app,
  BrowserWindow,
  WebContentsView,
  ipcMain,
  Menu,
  Tray,
  dialog,
  shell,
  screen,
  session,
  globalShortcut,
  nativeImage,
  nativeTheme,
  clipboard,
  net,
  safeStorage,
  powerMonitor,
} = require('electron');
const path = require('path');
const fs = require('fs');

const { projectIdFromUrl } = require('./lib/projects');
const { createSocrates } = require('./lib/socrates');
const { createUpdater } = require('./lib/updater');
const { fanLayout, fanSize } = require('./lib/fan');
const { bubblePlace } = require('./lib/alerts');
const { watchAnswers } = require('./lib/answers');
const { MOTIONS } = require('./lib/motions');
const { FONT_SCALES, cleanFont, fontCss, DEFAULT_THEME, isTheme, themeCss, themePage, themeMenu } = require('./lib/themes');

// ---------------------------------------------------------------------------
// 상수
// ---------------------------------------------------------------------------

const APP_ID = 'com.byunmingyun.claudepet';
const CLAUDE_PARTITION = 'persist:claude';
const CLAUDE_PROJECTS_URL = 'https://claude.ai/projects';
const CLAUDE_NEW_URL = 'https://claude.ai/new';
const DUET_URL = 'https://claude.ai/messages';
// 프로젝트는 클로드의 새 대화 화면에서 연다. 어느 프로젝트에 넣을지는 클로드 화면에서 고른다.
const HOME = { project: CLAUDE_NEW_URL, duet: DUET_URL };
const CHATS = Object.keys(HOME);
// 펫을 누르면 펼쳐지는 것. 왼쪽부터 놓인다. 더하려면 여기와 fan.html 에 한 줄씩 더한다.
const FAN_ITEMS = [{ id: 'schedule' }, { id: 'sheets' }, { id: 'claude' }];
const FAN_SIZE = fanSize(FAN_ITEMS.length);
const PANELS = ['schedule', 'sheets'];
const FAN_CLOSE_MS = 150; // fan.css 의 닫히는 시간보다 조금 길게
const PRELOAD_MS = 1500; // 켠 뒤 이만큼 지나면 대화 화면을 미리 불러 둔다
const DESKTOP_DEEPLINK_PREFIX = 'claude://claude.ai/project/';

const PET_SIZE = 140;
const STAGE = { left: 30, top: 66, width: 200, height: 210 }; // 펫 상자 둘레의 그림 자리 (stage.html 의 viewBox 와 같아야 함)
const QUIET_MS = 30 * 60 * 1000; // 대화창이 이만큼 닫혀 있고 자리도 비었을 때만 스스로 다시 켠다
const FRESH_MS = 90 * 1000; // 막 켠 것으로 보는 시간
const AWAY_SECONDS = 300; // PC 를 이만큼 쓰지 않으면 펫이 잠든다
const WORK_TICK = 15 * 1000;
const BREAK_SECONDS = 180; // 이만큼 쉬면 일한 시간을 처음부터 센다
const BUSY_MS = 3 * 60 * 1000; // 이만큼 이어서 일하면 펫도 읽고 적는다
const REST_MS = 50 * 60 * 1000; // 이만큼 이어서 일할 때마다 기지개나 차로 쉬자고 한다
const GAZE_RANGE = 420; // 마우스가 이 안에 있으면 눈으로 따라간다
const CHARACTERS = [
  { id: 'socrates', label: '소크라테스', only: ['ask', 'beard'] },
  { id: 'kant', label: '칸트', only: ['star', 'walk'] },
  { id: 'mint', label: '민트', only: [] },
];
const LEVELS = [
  { id: 'lively', label: '활발하게' },
  { id: 'normal', label: '보통' },
  { id: 'calm', label: '조용히' },
];
const HEADER_HEIGHT = 96; // popup.css 의 --chat-header 와 같아야 함
const POPUP_DEFAULT_WIDTH = 480;
const POPUP_DEFAULT_HEIGHT = 680;
const POPUP_MIN_WIDTH = 360;
const POPUP_MIN_HEIGHT = 420;
const POPUP_GAP = 10;
const PANEL_SIZE = { width: 360, height: 420 }; // 시트와 일정은 작은 창으로 뜬다
const SCHEDULE_HEIGHT = 512; // 일정은 마감과 적는 칸이 있어 조금 더 길다

const BUBBLE = { width: 292, edge: 16, pad: 6, row: 48, max: 3 }; // bubble.css 와 같아야 함
const ALERT_TICK = 15 * 1000;
const REFRESH_MS = 10 * 60 * 1000; // 알림이 늦지 않게 일정을 이만큼마다 새로 받는다

const HOTKEY = 'CommandOrControl+Shift+Space';
const HOTKEY_LABEL = 'Ctrl+Shift+Space';

const MAX_CHARACTER_IMAGE_BYTES = 12 * 1024 * 1024;
const CHARACTER_EXTENSIONS = ['.png', '.gif', '.webp'];

// 인증 팝업을 앱 안(같은 persist:claude 세션)에서 열어 줄 호스트들. 나머지는 기본 브라우저로 보낸다.
const AUTH_HOSTS = ['claude.ai', 'anthropic.com'];
// 내장 화면이 직접 이동해도 되는 호스트들. 그 밖의 주소는 기본 브라우저로 보낸다.
const VIEW_HOSTS = [...AUTH_HOSTS, 'claude.com'];

// ---------------------------------------------------------------------------
// 상태
// ---------------------------------------------------------------------------

let config = null;
let configPath = '';

/** @type {BrowserWindow | null} */
let petWindow = null;
/** @type {BrowserWindow | null} */
let stageWindow = null;
/** @type {BrowserWindow | null} */
let popupWindow = null;
/** @type {BrowserWindow | null} */
let fanWindow = null;
let fanOpen = false;
/** @type {BrowserWindow | null} */
let bubbleWindow = null;
let alerts = []; // 지금 떠 있는 알림
const closedAlerts = new Set(); // 눌렀거나 닫은 알림
let fanClosedAt = 0;
let fanTimer = null;
let fanAtPress = false; // 펫을 누르기 시작할 때 펼쳐져 있었는지 (누르는 순간 초점을 잃어 먼저 닫힌다)
/** 내장 클로드 화면. { view, attached, failed(마지막으로 불러오기에 실패), loading, cssKey(넣은 디자인), login } */
const panes = { project: null, duet: null };

/** @type {Tray | null} */
let tray = null;

let updater = null;
const startedAt = Date.now();
let popupUsedAt = 0; // 대화창을 마지막으로 열거나 닫은 때. 0 이면 켠 뒤로 연 적 없음
let isQuitting = false;
let panel = ''; // 대화 대신 보이는 화면: '' | 'fonts' | 'schedule' | 'sheets'
let socrates = null; // 소크와 잇기 (lib/socrates.js)

let dragAt = null; // 끄는 동안의 펫 자리. 창에서 되읽지 않아야 배율 125%·150% 에서 어긋나지 않는다
let popupSizeTimer = null;
let petPosTimer = null;
let viewStateTimer = null;
let trayClickAt = 0;

// ---------------------------------------------------------------------------
// 설정 (userData/config.json)
// ---------------------------------------------------------------------------

function defaultConfig() {
  return {
    version: 1,
    lastChat: 'project', // 마지막으로 본 대화: project | duet
    alwaysOnTop: true,
    alerts: true, // 일정 10분 전에 알리기
    theme: DEFAULT_THEME,
    font: '', // 비어 있으면 기본 글꼴
    fontScale: 100,
    character: CHARACTERS[0].id,
    level: 'normal', // 움직임: lively | normal | calm
    characterImage: null, // userData/character/ 안의 파일 이름
    petPosition: null, // { x, y }
    popupSize: { width: POPUP_DEFAULT_WIDTH, height: POPUP_DEFAULT_HEIGHT }, // 대화와 글꼴 화면
    panelSize: { ...PANEL_SIZE }, // 시트
    scheduleSize: { ...PANEL_SIZE, height: SCHEDULE_HEIGHT }, // 일정
    updateTries: {}, // { version, count } 자동으로 바꿔 본 횟수
  };
}

function normalizeConfig(raw) {
  const base = defaultConfig();
  if (!raw || typeof raw !== 'object') return base;

  if (CHATS.includes(raw.lastChat)) base.lastChat = raw.lastChat;
  if (typeof raw.alwaysOnTop === 'boolean') base.alwaysOnTop = raw.alwaysOnTop;
  if (typeof raw.alerts === 'boolean') base.alerts = raw.alerts;
  if (isTheme(raw.theme)) base.theme = raw.theme;
  base.font = cleanFont(raw.font);
  if (FONT_SCALES.includes(raw.fontScale)) base.fontScale = raw.fontScale;
  if (CHARACTERS.some((c) => c.id === raw.character)) base.character = raw.character;
  if (LEVELS.some((l) => l.id === raw.level)) base.level = raw.level;
  if (typeof raw.characterImage === 'string' && /^[A-Za-z0-9._-]+$/.test(raw.characterImage)) {
    base.characterImage = raw.characterImage;
  }
  if (raw.petPosition && Number.isFinite(raw.petPosition.x) && Number.isFinite(raw.petPosition.y)) {
    base.petPosition = { x: Math.round(raw.petPosition.x), y: Math.round(raw.petPosition.y) };
  }
  for (const key of ['popupSize', 'panelSize', 'scheduleSize']) {
    const size = raw[key];
    if (!size || !Number.isFinite(size.width) || !Number.isFinite(size.height)) continue;
    base[key] = {
      width: Math.max(POPUP_MIN_WIDTH, Math.round(size.width)),
      height: Math.max(POPUP_MIN_HEIGHT, Math.round(size.height)),
    };
  }
  // 1.10.0까지는 시트와 일정이 크기를 함께 썼다. 늘려 둔 크기는 이어받는다
  if (!raw.scheduleSize) base.scheduleSize = { width: base.panelSize.width, height: Math.max(base.panelSize.height, SCHEDULE_HEIGHT) };
  if (raw.updateTries && typeof raw.updateTries.version === 'string' && Number.isInteger(raw.updateTries.count)) {
    base.updateTries = { version: raw.updateTries.version, count: raw.updateTries.count };
  }
  return base;
}

function loadConfig() {
  configPath = path.join(app.getPath('userData'), 'config.json');
  try {
    const text = fs.readFileSync(configPath, 'utf8');
    config = normalizeConfig(JSON.parse(text));
  } catch (err) {
    if (err && err.code !== 'ENOENT') {
      console.warn('[config] 설정을 읽지 못해 기본값을 사용합니다:', err.message);
    }
    config = defaultConfig();
    // 읽기 실패한 기존 파일이 있으면 덮어쓰기 전에 백업해 둔다.
    if (err && err.code !== 'ENOENT') {
      try {
        fs.copyFileSync(configPath, configPath + '.broken-' + Date.now());
      } catch (_) {
        /* 백업 실패는 무시 */
      }
    }
  }
}

function saveConfig() {
  if (!configPath) return;
  try {
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    const tmp = configPath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(config, null, 2), 'utf8');
    fs.renameSync(tmp, configPath);
  } catch (err) {
    console.error('[config] 설정을 저장하지 못했습니다:', err);
  }
}

// ---------------------------------------------------------------------------
// User-Agent (claude.ai 가 보통 크롬과 같은 화면을 주도록)
// ---------------------------------------------------------------------------

function buildChromeUserAgent() {
  const platform =
    process.platform === 'win32'
      ? 'Windows NT 10.0; Win64; x64'
      : process.platform === 'darwin'
        ? 'Macintosh; Intel Mac OS X 10_15_7'
        : 'X11; Linux x86_64';
  const chromeVersion = process.versions.chrome || '130.0.0.0';
  return `Mozilla/5.0 (${platform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;
}

function isAuthHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  return AUTH_HOSTS.some((domain) => h === domain || h.endsWith('.' + domain));
}

// ---------------------------------------------------------------------------
// 캐릭터 창 (petWindow)
// ---------------------------------------------------------------------------

function defaultPetPosition() {
  const wa = screen.getPrimaryDisplay().workArea;
  return {
    x: Math.round(wa.x + wa.width - PET_SIZE - 24),
    y: Math.round(wa.y + wa.height - PET_SIZE - 48),
  };
}

function resolvePetPosition(saved) {
  if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
    const rect = { x: saved.x, y: saved.y, width: PET_SIZE, height: PET_SIZE };
    const display = screen.getDisplayMatching(rect);
    const wa = display.workArea;
    // 캐릭터가 화면 밖으로 완전히 나가 있으면 기본 위치로 되돌린다.
    const visible =
      rect.x + rect.width > wa.x + 20 &&
      rect.x < wa.x + wa.width - 20 &&
      rect.y + rect.height > wa.y + 20 &&
      rect.y < wa.y + wa.height - 20;
    if (visible) return { x: saved.x, y: saved.y };
  }
  return defaultPetPosition();
}

function createPetWindow() {
  const pos = resolvePetPosition(config.petPosition);
  petWindow = new BrowserWindow({
    width: PET_SIZE,
    height: PET_SIZE,
    x: pos.x,
    y: pos.y,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: true,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: !!config.alwaysOnTop,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    title: 'Claude Pet',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  try {
    petWindow.setAlwaysOnTop(!!config.alwaysOnTop, 'floating');
  } catch (_) {
    /* 일부 환경에서 level 인자를 무시할 수 있음 */
  }

  hardenLocalWindow(petWindow);
  petWindow.loadFile(path.join(__dirname, 'pet.html'));

  petWindow.once('ready-to-show', () => {
    if (!petWindow || petWindow.isDestroyed()) return;
    petWindow.showInactive(); // 시작할 때 다른 창의 포커스를 뺏지 않는다.
    movePet(...petWindow.getPosition()); // 배율 125% 에서 처음 크기가 조금 크게 잡히는 것을 바로잡는다
    placeStage();
  });

  createStageWindow();

  // 드래그로 움직인 위치를 기억 (move 는 이동 중 계속 발생하므로 디바운스)
  petWindow.on('move', () => {
    placeStage();
    placeBubble();
    clearTimeout(petPosTimer);
    petPosTimer = setTimeout(savePetPosition, 500);
  });

  petWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault(); // Alt+F4 로 실수로 닫혀도 캐릭터는 유지 (종료는 트레이/메뉴에서)
    }
  });
  petWindow.on('closed', () => {
    petWindow = null;
  });
}

function stageBounds() {
  const [x, y] = petWindow.getPosition();
  return { x: x - STAGE.left, y: y - STAGE.top, width: STAGE.width, height: STAGE.height };
}

/** 그림 창을 펫 자리에 맞춘다 */
function placeStage() {
  if (!stageWindow || stageWindow.isDestroyed() || !petWindow || petWindow.isDestroyed()) return;
  stageWindow.setBounds(stageBounds());
}

function createStageWindow() {
  stageWindow = new BrowserWindow({
    ...stageBounds(),
    parent: petWindow, // 늘 펫 창 바로 위에 붙어 다닌다
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    focusable: false,
    alwaysOnTop: !!config.alwaysOnTop,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    title: '클로드 펫 무대',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  stageWindow.setIgnoreMouseEvents(true); // 누르기는 모두 아래로 통과
  hardenLocalWindow(stageWindow);
  stageWindow.loadFile(path.join(__dirname, 'stage.html'));
  stageWindow.webContents.on('did-finish-load', () => sendPetSettings());
  stageWindow.once('ready-to-show', () => {
    if (!stageWindow || stageWindow.isDestroyed()) return;
    stageWindow.showInactive();
    placeStage();
  });
  // 그림 창이 멈추면 다시 띄운다 (펫이 안 보이게 되는 것을 막음)
  stageWindow.webContents.on('render-process-gone', (_event, details) => {
    console.warn('[stage] 다시 불러옵니다:', details && details.reason);
    setTimeout(() => stageWindow && !stageWindow.isDestroyed() && stageWindow.webContents.reload(), 1000);
  });
  stageWindow.on('close', (event) => {
    if (!isQuitting) event.preventDefault();
  });
  stageWindow.on('closed', () => {
    stageWindow = null;
  });
}

/** 펫에게 소식 보내기: hover, click, drag, drop, play, settings */
function tellPet(message) {
  if (stageWindow && !stageWindow.isDestroyed() && !stageWindow.webContents.isDestroyed()) stageWindow.webContents.send('pet:event', message);
}

/** 쉬지 않고 일한 시간을 어림한다. 얼마나 오래 입력이 없었는지만 보고, 무엇을 하는지는 보지 않는다. */
let workedMs = 0;
function watchWork(idle) {
  const before = workedMs;
  workedMs = idle >= BREAK_SECONDS ? 0 : workedMs + WORK_TICK;
  if ((before >= BUSY_MS) !== (workedMs >= BUSY_MS)) sendPetSettings();
  if (Math.floor(before / REST_MS) < Math.floor(workedMs / REST_MS)) tellPet({ type: 'react', id: Math.floor(workedMs / REST_MS) % 2 ? 'stretch' : 'tea' });
}

/** 마우스가 가까이 있으면 펫이 눈으로 따라간다 */
let gazeKey = '';
function watchCursor() {
  setInterval(() => {
    if (petAway || !petWindow || petWindow.isDestroyed()) return;
    const at = screen.getCursorScreenPoint();
    const [px, py] = petWindow.getPosition();
    const dx = at.x - px - PET_SIZE / 2;
    const dy = at.y - py - 60;
    const far = Math.hypot(dx, dy);
    const near = far < GAZE_RANGE;
    const x = near ? Math.round((dx / Math.max(far, 90)) * 10) / 10 : 0;
    const y = near ? Math.round((dy / Math.max(far, 90)) * 10) / 10 : 0;
    const key = `${x},${y}`;
    if (key === gazeKey) return;
    gazeKey = key;
    tellPet({ type: 'look', x, y });
  }, 160);
}

let petAway = false;
function sendPetSettings() {
  if (!petWindow || petWindow.isDestroyed()) return;
  const [x, y] = petWindow.getPosition();
  const area = screen.getDisplayMatching({ x, y, width: PET_SIZE, height: PET_SIZE }).bounds;
  tellPet({ type: 'settings', level: config.level, chatOpen: fanOpen || isPopupVisible(), away: petAway, busy: workedMs >= BUSY_MS, headroom: y - area.y });
}

function setAway(value) {
  if (petAway === value) return;
  petAway = value;
  sendPetSettings();
}

function watchAway() {
  setInterval(() => {
    const idle = powerMonitor.getSystemIdleTime();
    setAway(idle >= AWAY_SECONDS);
    watchWork(idle);
  }, WORK_TICK);
  powerMonitor.on('lock-screen', () => setAway(true));
  powerMonitor.on('unlock-screen', () => setAway(false));
}

function savePetPosition() {
  if (!petWindow || petWindow.isDestroyed()) return;
  const [x, y] = petWindow.getPosition();
  sendPetSettings();
  if (config.petPosition && config.petPosition.x === x && config.petPosition.y === y) return;
  config.petPosition = { x, y };
  saveConfig();
}

/** 배율 125%·150% 에서 setPosition 을 반복하면 창이 커지므로 크기를 항상 함께 고정한다. */
function movePet(x, y) {
  petWindow.setBounds({ x, y, width: PET_SIZE, height: PET_SIZE });
}

function resetPetPosition() {
  if (!petWindow || petWindow.isDestroyed()) return;
  const pos = defaultPetPosition();
  movePet(pos.x, pos.y);
  config.petPosition = { x: pos.x, y: pos.y };
  saveConfig();
}

function getPetBounds() {
  if (petWindow && !petWindow.isDestroyed()) return petWindow.getBounds();
  return { x: 0, y: 0, ...defaultPetPosition(), width: PET_SIZE, height: PET_SIZE };
}

// ---------------------------------------------------------------------------
// 펼치는 단추 (fanWindow)
// ---------------------------------------------------------------------------

/** 누를 때 바로 펼쳐지도록 미리 만들어 숨겨 둔다 */
function createFanWindow() {
  fanWindow = new BrowserWindow({
    width: FAN_SIZE,
    height: FAN_SIZE,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: !!config.alwaysOnTop,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    title: '클로드 펫 고르기',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  hardenLocalWindow(fanWindow);
  fanWindow.loadFile(path.join(__dirname, 'fan.html'));
  fanWindow.on('blur', () => closeFan()); // 바깥을 누르면 닫힌다
  fanWindow.webContents.on('render-process-gone', () => {
    closeFan(true);
    setTimeout(() => fanWindow && !fanWindow.isDestroyed() && fanWindow.webContents.reload(), 1000);
  });
  fanWindow.on('close', (event) => {
    if (isQuitting) return;
    event.preventDefault();
    closeFan(true);
  });
  fanWindow.on('closed', () => {
    fanWindow = null;
  });
}

function openFan() {
  if (!fanWindow || fanWindow.isDestroyed()) return;
  clearTimeout(fanTimer);
  const pet = getPetBounds();
  const { bounds, spots } = fanLayout(pet, screen.getDisplayMatching(pet).workArea, FAN_ITEMS);
  fanOpen = true;
  fanWindow.setBounds(bounds);
  fanWindow.show();
  fanWindow.focus();
  fanWindow.webContents.focus();
  // 펫은 그 위에 두어 다시 누르거나 끌 수 있게 한다
  petWindow.moveTop();
  stageWindow.moveTop();
  fanWindow.webContents.send('fan:event', { open: true, spots });
  showAlerts();
  sendPetSettings();
}

function closeFan(now = false) {
  if (!fanWindow || fanWindow.isDestroyed()) return;
  if (fanOpen) {
    fanOpen = false;
    fanClosedAt = Date.now();
    fanWindow.webContents.send('fan:event', { open: false });
    clearTimeout(fanTimer);
    fanTimer = setTimeout(hideFan, FAN_CLOSE_MS);
    setTimeout(showAlerts, FAN_CLOSE_MS);
    sendPetSettings();
  }
  if (now) hideFan();
}

function hideFan() {
  clearTimeout(fanTimer);
  if (!fanOpen && fanWindow && !fanWindow.isDestroyed()) fanWindow.hide();
}

function pickFromFan(id) {
  closeFan();
  if (id === 'claude') showChat(config.lastChat); // 마지막에 보던 쪽
  else if (PANELS.includes(id)) showPanel(id);
}

// ---------------------------------------------------------------------------
// 일정 알림 말풍선 (bubbleWindow)
// ---------------------------------------------------------------------------

function createBubbleWindow() {
  bubbleWindow = new BrowserWindow({
    width: BUBBLE.width,
    height: 92,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    focusable: false, // 쓰던 글이 끊기지 않게 초점을 가져가지 않는다
    alwaysOnTop: true, // 다른 창에 가려지면 알림이 아니다
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    title: '클로드 펫 알림',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  hardenLocalWindow(bubbleWindow);
  bubbleWindow.loadFile(path.join(__dirname, 'bubble.html'));
  bubbleWindow.webContents.on('did-finish-load', () => showAlerts());
  bubbleWindow.on('close', (event) => {
    if (!isQuitting) event.preventDefault();
  });
  bubbleWindow.on('closed', () => {
    bubbleWindow = null;
  });
}

function placeBubble() {
  if (!alerts.length || !bubbleWindow || bubbleWindow.isDestroyed()) return;
  const pet = getPetBounds();
  const size = { width: BUBBLE.width, height: 2 * (BUBBLE.edge + BUBBLE.pad) + BUBBLE.row * alerts.length };
  // 둘레 16은 그림자라 비어 있으므로 그만큼 펫에 붙인다
  const near = { x: pet.x + BUBBLE.edge, y: pet.y + BUBBLE.edge, width: pet.width - 2 * BUBBLE.edge, height: pet.height - 2 * BUBBLE.edge };
  bubbleWindow.setBounds(bubblePlace(near, screen.getDisplayMatching(pet).workArea, size, isPopupVisible() ? popupWindow.getBounds() : null));
}

/** 떠 있는 알림을 그린다. 단추가 펼쳐진 동안에는 자리를 비켜 준다 */
function showAlerts() {
  if (!bubbleWindow || bubbleWindow.isDestroyed()) return;
  if (!alerts.length || fanOpen) {
    bubbleWindow.hide();
    return;
  }
  bubbleWindow.webContents.send('alerts:show', alerts);
  placeBubble();
  if (!bubbleWindow.isVisible()) bubbleWindow.showInactive();
}

/** 알릴 것이 생겼는지 본다 */
function checkAlerts() {
  const now = config.alerts ? socrates.alerts().filter((a) => !closedAlerts.has(a.id)).slice(0, BUBBLE.max) : [];
  const fresh = now.some((a) => !alerts.some((b) => b.id === a.id));
  if (!fresh && JSON.stringify(now) === JSON.stringify(alerts)) return;
  alerts = now;
  showAlerts();
  if (fresh) tellPet({ type: 'react', id: 'glance' });
}

function closeAlert(id) {
  closedAlerts.add(id);
  checkAlerts();
}

function watchAlerts() {
  let refreshedAt = Date.now();
  setInterval(() => {
    if (!petAway && Date.now() - refreshedAt >= REFRESH_MS) {
      refreshedAt = Date.now();
      socrates.refresh();
    }
    checkAlerts();
  }, ALERT_TICK);
}

// ---------------------------------------------------------------------------
// 팝업 창 (popupWindow)
// ---------------------------------------------------------------------------

function isPopupVisible() {
  return !!popupWindow && !popupWindow.isDestroyed() && popupWindow.isVisible();
}

function createPopupWindow() {
  const size = config.popupSize || { width: POPUP_DEFAULT_WIDTH, height: POPUP_DEFAULT_HEIGHT };
  popupWindow = new BrowserWindow({
    width: Math.max(POPUP_MIN_WIDTH, size.width),
    height: Math.max(POPUP_MIN_HEIGHT, size.height),
    minWidth: POPUP_MIN_WIDTH,
    minHeight: POPUP_MIN_HEIGHT,
    frame: false,
    transparent: false,
    backgroundColor: '#FFFFFF',
    show: false,
    resizable: true,
    movable: true,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: !!config.alwaysOnTop,
    skipTaskbar: true,
    title: '클로드 펫',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  // 보이지 않는 메뉴. 전자의 기본 단축키에 Esc 를 더한다. 단축키는 화면이 그 글쇠를 쓰지 않았을 때만 오므로,
  // 클로드의 메뉴나 창을 닫는 Esc 는 클로드가 쓰고 여기까지 오지 않는다. 클로드 화면 안은 들여다보지 않는다.
  popupWindow.setMenu(Menu.buildFromTemplate([
    { role: 'fileMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' },
    { label: '펫', submenu: [{ label: '첫 화면', accelerator: 'Escape', click: () => pressEscape() }] },
  ]));
  if (typeof popupWindow.setMenuBarVisibility === 'function') popupWindow.setMenuBarVisibility(false);

  hardenLocalWindow(popupWindow);
  popupWindow.loadFile(path.join(__dirname, 'popup.html'));

  popupWindow.on('resize', () => {
    updateViewBounds();
    clearTimeout(popupSizeTimer);
    popupSizeTimer = setTimeout(savePopupSize, 400);
  });
  popupWindow.on('focus', () => panel && focusPanel()); // 다른 프로그램에 다녀온 뒤
  popupWindow.on('show', () => {
    updateViewBounds();
  });
  popupWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      hidePopup();
    }
  });
  popupWindow.on('closed', () => {
    popupWindow = null;
  });
}

const sizeKeyNow = () => (panel === 'schedule' ? 'scheduleSize' : PANELS.includes(panel) ? 'panelSize' : 'popupSize');
let sizeKey = 'popupSize'; // 지금 창이 따르는 크기
function savePopupSize() {
  if (!popupWindow || popupWindow.isDestroyed()) return;
  const [width, height] = popupWindow.getSize();
  // 화면 배율 때문에 생기는 1~2px 차이는 저장하지 않는다 (열 때마다 조금씩 커지는 것을 막음).
  const old = config[sizeKey];
  if (old && Math.abs(old.width - width) <= 2 && Math.abs(old.height - height) <= 2) return;
  config[sizeKey] = { width, height };
  saveConfig();
}

/** 캐릭터 옆에 붙이고(작은 창은 자리가 있으면 머리 위에), 화면(작업 영역) 밖으로 나가지 않게 보정 */
function positionPopup() {
  if (!popupWindow || popupWindow.isDestroyed()) return;
  const petBounds = getPetBounds();
  const wa = screen.getDisplayMatching(petBounds).workArea;

  clearTimeout(popupSizeTimer);
  sizeKey = sizeKeyNow();
  const w = Math.min(config[sizeKey].width, wa.width);
  const h = Math.min(config[sizeKey].height, wa.height);
  const above = sizeKey !== 'popupSize' && petBounds.y - h - POPUP_GAP >= wa.y + 4;

  const petCenterX = petBounds.x + petBounds.width / 2;
  const placeRight = petCenterX <= wa.x + wa.width / 2;
  let x = above ? petCenterX - w / 2 : placeRight ? petBounds.x + petBounds.width + POPUP_GAP : petBounds.x - w - POPUP_GAP;
  x = Math.min(Math.max(x, wa.x + 4), wa.x + wa.width - w - 4);

  let y = above ? petBounds.y - h - POPUP_GAP : Math.round(petBounds.y + petBounds.height / 2 - h / 2);
  y = Math.min(Math.max(y, wa.y + 4), wa.y + wa.height - h - 4);

  popupWindow.setBounds({ x: Math.round(x), y: Math.round(y), width: w, height: h });
}

// ---------------------------------------------------------------------------
// 내장 Claude 뷰 (WebContentsView + persist:claude)
// ---------------------------------------------------------------------------

function configureClaudeSession(claudeSession) {
  // 알림/클립보드 쓰기/전체화면만 허용하고 위치·카메라·마이크 등은 요청하지 않는다.
  const allowed = new Set(['notifications', 'clipboard-sanitized-write', 'fullscreen']);
  try {
    claudeSession.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(allowed.has(permission));
    });
    claudeSession.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));
  } catch (err) {
    console.warn('[session] 권한 핸들러를 설정하지 못했습니다:', err.message);
  }
}

/** 지금 고른 대화의 화면 */
function activePane() {
  return panes[config.lastChat];
}

function paneAlive(pane) {
  return !!pane && !pane.view.webContents.isDestroyed();
}

function configureClaude() {
  const claudeSession = session.fromPartition(CLAUDE_PARTITION);
  const chromeUA = buildChromeUserAgent();
  try {
    claudeSession.setUserAgent(chromeUA);
  } catch (err) {
    console.warn('[session] User-Agent 설정 실패:', err.message);
  }
  configureClaudeSession(claudeSession);
  answers = watchAnswers(claudeSession, (state) => tellPet({ type: 'claude', state }), undefined, (page) => {
    const pane = Object.values(panes).find((p) => paneAlive(p) && p.view.webContents.id === page);
    if (pane) pane.draft = false; // 쓰던 글을 보냈다
  });
}

function createClaudeView(chat) {
  const view = new WebContentsView({
    webPreferences: {
      partition: CLAUDE_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: true,
      backgroundThrottling: false,
    },
  });
  view.setBackgroundColor(themePage(config.theme));
  const pane = { view, attached: false, failed: false, loading: false, cssKey: null, login: false, draft: false, path: '', goingHome: false };
  panes[chat] = pane;

  const wc = view.webContents;
  try {
    wc.setUserAgent(buildChromeUserAgent());
  } catch (_) {
    /* 세션 UA가 이미 적용됨 */
  }
  wc.setWindowOpenHandler(handleClaudeWindowOpen);
  wc.on('did-create-window', (child) => setupChildWindow(child));
  wc.on('will-attach-webview', (event) => event.preventDefault());
  wc.on('will-navigate', (event, url) => {
    if (canNavigate(url)) return;
    event.preventDefault();
    openExternalSafe(url);
  });

  wc.on('dom-ready', () => {
    pane.cssKey = null; // 새 문서가 열리면 앞서 넣은 CSS 는 사라져 있다
    applyTheme();
  });
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'Escape') {
      composing = input.isComposing;
      if (composing || !answers.busy(wc.id)) return;
      event.preventDefault(); // 답하는 중의 Esc 는 클로드가 답을 멈추는 데 쓰므로 넘기지 않는다
      pressEscape();
    } else if (input.key === 'Enter' && !input.shift && !input.isComposing) {
      // 글을 쓰고 Enter 를 누르면 물은 것으로 본다. 답이 오가는 것을 알아채지 못해도 받아 적는 모습은 보인다
      if (pane.draft && !isLogin(pane.path)) tellPet({ type: 'claude', state: 'asked' });
    } else if (typesText(input)) pane.draft = true;
  });
  wc.on('will-prevent-unload', (event) => {
    if (!pane.goingHome) return;
    if (pane.leave) return event.preventDefault(); // 두 번째 누름이면 그대로 간다
    pane.goingHome = false;
    askFirst(DRAFT_NOTE);
  });
  wc.on('did-start-loading', () => setLoading(pane, true));
  wc.on('did-stop-loading', () => { pane.goingHome = false; setLoading(pane, false); });
  const moved = (url) => { // 다른 화면으로 갔으면 쓰던 글은 그 화면의 것이다
    if (claudePath(url) !== pane.path) pane.draft = false;
    pane.path = claudePath(url);
  };
  wc.on('did-navigate', (_event, url) => {
    pane.failed = false;
    moved(url);
    if (chat === 'duet') backToDuet(pane, url);
    scheduleViewStateBroadcast();
  });
  wc.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (isMainFrame) moved(url);
    if (chat === 'duet' && isMainFrame) backToDuet(pane, url);
    scheduleViewStateBroadcast();
  });
  wc.on('page-title-updated', () => scheduleViewStateBroadcast());
  wc.on('did-finish-load', () => scheduleViewStateBroadcast());
  wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (isMainFrame && errorCode !== -3) {
      console.warn(`[view] 로드 실패 (${errorCode} ${errorDescription}) ${validatedURL}`);
      pane.failed = true;
      if (pane === activePane()) sendError('클로드 화면을 열지 못했습니다. 인터넷 연결을 확인해 주세요.');
    }
  });
  wc.on('context-menu', (_event, params) => showViewContextMenu(wc, params, () => { pane.draft = true; }));
  wc.on('render-process-gone', (_event, details) => {
    console.warn('[view] 렌더러가 종료되었습니다:', details && details.reason);
    pane.failed = true; // 다시 열 때 새로 불러온다
    scheduleViewStateBroadcast();
  });
  return pane;
}

function setLoading(pane, value) {
  if (pane.loading === value) return;
  pane.loading = value;
  scheduleViewStateBroadcast();
}

function claudePath(url) {
  const parsed = parseUrl(url);
  return parsed && parsed.hostname === 'claude.ai' ? parsed.pathname : '';
}
const isDuetUrl = (url) => /^\/messages(\/|$)/.test(claudePath(url));
const isLogin = (path) => /^\/(login|magic-link|verify|sso|oauth|onboarding)/.test(path);
const isLoginUrl = (url) => isLogin(claudePath(url));

/** 듀엣 화면에서 로그인하면 보통 대화로 넘어가므로, 로그인이 끝난 때 한 번 듀엣으로 데려온다 */
function backToDuet(pane, url) {
  if (isLoginUrl(url)) pane.login = true;
  else if (claudePath(url)) {
    if (pane.login && !isDuetUrl(url)) setImmediate(() => loadUrlSafe(pane.view, DUET_URL));
    pane.login = false;
  }
}

function sendError(message) {
  if (popupWindow && !popupWindow.isDestroyed()) popupWindow.webContents.send('app:error', message);
}
const sendNote = (message) => { if (popupWindow && !popupWindow.isDestroyed()) popupWindow.webContents.send('app:note', message); };

// ---------------------------------------------------------------------------
// Esc: 어디서든 클로드 첫 화면으로, 첫 화면이면 창을 닫는다
// ---------------------------------------------------------------------------

const ASK_MS = 3500; // 알림이 떠 있는 동안 한 번 더 누르면 간다 (popup.js 의 알림 시간과 같다)
const DRAFT_NOTE = '쓰던 글이 있습니다. Esc를 한 번 더 누르면 첫 화면으로 갑니다.';
const BUSY_NOTE = '답하는 중입니다. Esc를 한 번 더 누르면 첫 화면으로 갑니다.';
let answers = { busy: () => false };
let composing = false; // 한글을 조합하는 중의 Esc 였나
let askedAt = 0;

/** 글이 들어가는 글쇠인지. 무엇을 눌렀는지는 남기지 않는다 */
function typesText({ key, control, meta, alt, shift }) {
  if (control || meta) return key.toLowerCase() === 'v';
  return !alt && (key.length === 1 || key === 'Process' || (shift && key === 'Insert'));
}

const isHome = (path) => path === '/' || path === '/new';

function askFirst(message) {
  askedAt = Date.now();
  sendNote(message);
}

function pressEscape() {
  if (!isPopupVisible()) return;
  if (composing) { composing = false; return; }
  const pane = panes.project;
  const alive = paneAlive(pane) && !pane.failed;
  // 주소는 실제로 옮겨 간 것만 본다(path). getURL 은 가려다 만 주소를 돌려주기도 한다
  const home = !alive || pane.goingHome || isHome(pane.path);
  const login = paneAlive(activePane()) && isLogin(activePane().path);
  // 첫 화면과 로그인 화면에서는 창만 숨긴다. 쓰던 글과 나오던 답은 그대로 남는다
  if (!panel && (login || (config.lastChat === 'project' && home))) return hidePopup();
  const again = Date.now() - askedAt < ASK_MS;
  askedAt = 0;
  if (home || isLogin(pane.path)) return showChat('project');
  const why = again ? '' : answers.busy(pane.view.webContents.id) ? BUSY_NOTE : pane.draft ? DRAFT_NOTE : '';
  if (!why) {
    pane.goingHome = true;
    pane.leave = again;
    return openClaudePage(CLAUDE_NEW_URL);
  }
  showChat('project'); // 무엇이 남아 있는지 보이게 그 화면을 연다
  askFirst(why);
}

/** 고른 디자인의 CSS 를 claude.ai 화면에만 넣는다. 로그인 창과 다른 사이트에는 넣지 않는다. */
let themeJob = Promise.resolve();
function applyTheme() {
  for (const pane of Object.values(panes)) {
    themeJob = themeJob.then(() => applyThemeTo(pane)).catch((err) => console.warn('[theme] 디자인을 넣지 못했습니다:', err.message));
  }
  return themeJob;
}

async function applyThemeTo(pane) {
  if (!paneAlive(pane)) return;
  const wc = pane.view.webContents;
  pane.view.setBackgroundColor(themePage(config.theme));
  const url = parseUrl(wc.getURL());
  if (pane.cssKey) {
    const key = pane.cssKey;
    pane.cssKey = null;
    await wc.removeInsertedCSS(key);
  }
  const css = [themeCss(config.theme), fontCss(config.theme, config.font, config.fontScale)].filter(Boolean).join('\n');
  if (css && url && url.hostname === 'claude.ai') pane.cssKey = await wc.insertCSS(css);
}

function setTheme(id) {
  if (!isTheme(id)) return;
  config.theme = id;
  saveConfig();
  applyTheme();
  refreshTrayMenu();
  broadcastState();
}

function setFont(payload) {
  const scale = Number(payload && payload.scale);
  if (payload && typeof payload.font === 'string') config.font = cleanFont(payload.font);
  if (FONT_SCALES.includes(scale)) config.fontScale = scale;
  saveConfig();
  applyTheme();
  broadcastState();
  return buildState();
}

/** PC 에 설치된 글꼴 이름. 브라우저 기능(queryLocalFonts)이라 우리 팝업 화면에서 부른다. */
function listFonts() {
  return popupWindow.webContents.executeJavaScript(
    'queryLocalFonts().then((all) => [...new Set(all.map((f) => f.family))])', true);
}

function parseUrl(url) {
  try {
    return new URL(url);
  } catch (_) {
    return null;
  }
}

/** 클로드 주소만 앱 안에서 이동 */
function canNavigate(toUrl) {
  const to = parseUrl(toUrl);
  if (!to || to.protocol !== 'https:') return false;
  const host = to.hostname.toLowerCase();
  return VIEW_HOSTS.some((d) => host === d || host.endsWith('.' + d));
}

function openExternalSafe(url) {
  const parsed = parseUrl(url);
  if (!parsed || !['https:', 'http:', 'mailto:', 'claude:'].includes(parsed.protocol)) return;
  if (parsed.hostname === 'accounts.google.com') {
    // 구글은 다른 프로그램에 들어 있는 창에서의 로그인을 막는다. 우회하지 않고 되는 길을 알려 준다.
    sendError('구글 로그인은 여기서 안 됩니다. 이메일로 로그인해 주세요.');
    return;
  }
  shell.openExternal(url).catch(() => {});
}

/** 인증 팝업은 같은 persist:claude 세션의 자식 창으로 열고, 그 외 외부 링크는 기본 브라우저로 */
function handleClaudeWindowOpen(details) {
  const url = details && details.url;
  if (!url) return { action: 'deny' };

  let parsed;
  try {
    parsed = new URL(url);
  } catch (_) {
    return { action: 'deny' };
  }

  if (parsed.protocol === 'claude:') {
    shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  }
  if (parsed.protocol === 'mailto:') {
    shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  }
  // 빈 창을 먼저 연 뒤 로그인 주소로 이동하는 방식도 허용한다. 이동할 주소는 setupChildWindow 에서 거른다.
  const isBlank = url === 'about:blank';
  if (!isBlank && parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { action: 'deny' };
  }

  if (isBlank || isAuthHost(parsed.hostname)) {
    const parent = popupWindow && !popupWindow.isDestroyed() ? popupWindow : undefined;
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        parent, // '항상 위' 팝업 뒤로 가려지지 않게 한다.
        alwaysOnTop: !!config.alwaysOnTop,
        width: 520,
        height: 720,
        minWidth: 400,
        minHeight: 480,
        autoHideMenuBar: true,
        backgroundColor: '#FFFFFF',
        title: 'Claude 로그인',
        // webPreferences(partition 포함)는 부모 뷰의 persist:claude 세션을 그대로 상속한다.
        // 여기서 partition 을 지정하면 다른 세션으로 열릴 수 있으므로 건드리지 않는다.
      },
    };
  }

  openExternalSafe(url);
  return { action: 'deny' };
}

function setupChildWindow(child) {
  try {
    if (typeof child.setMenuBarVisibility === 'function') child.setMenuBarVisibility(false);
    const cwc = child.webContents;
    cwc.setWindowOpenHandler(handleClaudeWindowOpen);
    cwc.on('did-create-window', (grandChild) => setupChildWindow(grandChild));
    cwc.on('will-attach-webview', (event) => event.preventDefault());
    // 허용한 창이 다른 사이트로 가면 기본 브라우저로 넘기고, 빈 창이었다면 닫는다.
    const guard = (event, url) => {
      const from = cwc.getURL();
      if (url === 'about:blank' || canNavigate(url)) return;
      event.preventDefault();
      openExternalSafe(url);
      if (!from || from === 'about:blank') setImmediate(() => !child.isDestroyed() && child.close());
    };
    cwc.on('will-navigate', guard);
  } catch (err) {
    console.warn('[auth-window] 자식 창 설정 실패:', err.message);
  }
}

function scheduleViewStateBroadcast() {
  clearTimeout(viewStateTimer);
  viewStateTimer = setTimeout(() => {
    if (isPopupVisible()) broadcastState();
  }, 120);
}

/** 팝업의 위쪽 줄 아래를 뷰가 모두 덮도록 위치/크기 동기화 */
function updateViewBounds() {
  const pane = activePane();
  if (!pane || !popupWindow || popupWindow.isDestroyed()) return;
  const [width, height] = popupWindow.getContentSize();
  pane.view.setBounds({
    x: 0,
    y: HEADER_HEIGHT,
    width: Math.max(0, Math.round(width)),
    height: Math.max(0, Math.round(height - HEADER_HEIGHT)),
  });
}

/**
 * 뷰를 팝업 contentView 에 붙이거나 뗀다.
 * 글꼴·시트·일정 화면이 열려 있을 때는 뷰를 떼어내 팝업 HTML 이 그 영역에 보이게 한다.
 */
function syncViewAttachment() {
  if (!popupWindow || popupWindow.isDestroyed()) return;
  const visible = popupWindow.isVisible() && !panel && !popupWindow.isMinimized();
  const active = activePane();

  // 새 화면을 먼저 붙이고 앞의 것을 떼어야 바꿀 때 빈 바탕이 비치지 않는다
  if (visible && active && !active.attached) {
    updateViewBounds();
    popupWindow.contentView.addChildView(active.view);
    active.attached = true;
  }
  for (const pane of Object.values(panes)) {
    if (pane && pane.attached && !(visible && pane === active)) {
      popupWindow.contentView.removeChildView(pane.view);
      pane.attached = false;
    }
  }
  if (active && active.attached) updateViewBounds();
}

/** 보이는 대화에 바로 쓸 수 있게 초점을 준다 */
function focusView() {
  const pane = activePane();
  if (!paneAlive(pane) || !pane.attached) return;
  try {
    pane.view.webContents.focus();
  } catch (_) {
    /* 포커스 실패는 치명적이지 않음 */
  }
}

/** 고른 대화의 화면을 (처음이면 만들고) 불러 둔다. 이미 열려 있으면 보던 대화와 쓰던 글을 그대로 둔다. */
function ensureViewLoaded() {
  const pane = activePane() || createClaudeView(config.lastChat);
  if (!paneAlive(pane)) return;
  const current = pane.view.webContents.getURL();
  if (!current || pane.failed) loadUrlSafe(pane.view, canNavigate(current) ? current : HOME[config.lastChat]);
}

function setChat(chat) {
  if (config.lastChat === chat) return;
  config.lastChat = chat;
  saveConfig();
}

/** 시트·일정과 대화는 창 크기가 다르므로, 열린 채 바뀌면 그 자리에 맞게 다시 놓는다 */
function fitPopup() {
  if (isPopupVisible() && sizeKey !== sizeKeyNow()) {
    savePopupSize();
    positionPopup();
  }
}

/** 프로젝트나 듀엣을 골라서 연다 (대화창의 고르는 줄, 메뉴) */
function showChat(chat) {
  setChat(chat);
  panel = '';
  const pane = panes[chat];
  // 듀엣 화면에서 다른 곳으로 가 있었다면 듀엣으로 돌아온다 (로그인하는 중이면 그대로)
  if (chat === 'duet' && paneAlive(pane) && !pane.failed) {
    const url = pane.view.webContents.getURL();
    if (url && !isDuetUrl(url) && !isLoginUrl(url) && !pane.loading) loadUrlSafe(pane.view, DUET_URL);
  }
  if (!isPopupVisible()) return showPopup();
  fitPopup();
  ensureViewLoaded();
  syncViewAttachment();
  focusView();
  broadcastState();
  refreshTrayMenu();
}

/** 클로드의 정해진 화면을 연다: 새 대화, 프로젝트 목록 */
function openClaudePage(url) {
  showChat('project');
  loadUrlSafe(panes.project.view, url);
}

function loadUrlSafe(webContentsView, url) {
  try {
    const p = webContentsView.webContents.loadURL(url);
    if (p && typeof p.catch === 'function') {
      p.catch((err) => {
        if (err && err.code !== 'ERR_ABORTED') console.warn('[view] 페이지를 열지 못했습니다:', err.message);
      });
    }
  } catch (err) {
    console.warn('[view] 페이지를 열지 못했습니다:', err.message);
  }
}

// ---------------------------------------------------------------------------
// 팝업 열기/닫기 · 글꼴 화면
// ---------------------------------------------------------------------------

function showPopup() {
  if (!popupWindow || popupWindow.isDestroyed()) return;

  closeFan();
  positionPopup();
  try {
    popupWindow.setAlwaysOnTop(!!config.alwaysOnTop, 'floating');
  } catch (_) {
    /* 선택 사항 */
  }
  popupUsedAt = Date.now();
  popupWindow.show();
  popupWindow.focus();

  if (!panel) ensureViewLoaded();
  syncViewAttachment();
  if (panel) focusPanel();
  else focusView();

  showAlerts();
  sendPetSettings();
  broadcastState();
  refreshTrayMenu();
}

function hidePopup() {
  if (!popupWindow || popupWindow.isDestroyed()) return;
  if (popupWindow.isVisible()) {
    clearTimeout(popupSizeTimer);
    savePopupSize();
    popupUsedAt = Date.now();
    popupWindow.hide();
    placeBubble();
  }
  panel = '';
  // 숨긴 동안에는 뷰를 떼어 둔다. 다시 열 때 syncViewAttachment() 가 새로 붙여 그리기 문제를 막는다.
  syncViewAttachment();
  sendPetSettings();
  broadcastState();
  refreshTrayMenu();
}

function togglePopup() {
  if (!popupWindow || popupWindow.isDestroyed()) return;
  if (popupWindow.isVisible()) hidePopup();
  else showPopup();
}

/** 클로드 화면을 떼면 초점이 사라져 Esc 가 아무 데도 가지 않으므로, 목록·글꼴 화면에 초점을 준다 */
function focusPanel() {
  if (popupWindow && !popupWindow.isDestroyed()) popupWindow.webContents.focus();
}

/** 글꼴·일정·시트 화면을 연다. ''이면 대화 화면으로 돌아간다 */
function showPanel(name) {
  panel = name;
  if (PANELS.includes(name)) {
    socrates.refresh();
    tellPet({ type: 'react', id: name === 'sheets' ? 'browse' : 'glance' });
  }
  if (!isPopupVisible()) return showPopup();
  fitPopup();
  if (!panel) ensureViewLoaded();
  syncViewAttachment();
  if (panel) focusPanel();
  else focusView();
  broadcastState();
}

// ---------------------------------------------------------------------------
// 소크 (시트 목록 · 일정)
// ---------------------------------------------------------------------------

function startSocrates() {
  const file = path.join(app.getPath('userData'), 'socrates.bin');
  socrates = createSocrates({
    fetch: (url, init) => net.fetch(url, init),
    openExternal: (url) => openExternalSafe(url),
    // 윈도우 계정으로 잠가 둔다. 잠글 수 없는 PC 라면 파일로 남기지 않는다.
    load: () => {
      try {
        return JSON.parse(safeStorage.decryptString(fs.readFileSync(file)));
      } catch (_) {
        return null;
      }
    },
    save: (data) => {
      try {
        if (!safeStorage.isEncryptionAvailable()) return;
        fs.writeFileSync(file + '.tmp', safeStorage.encryptString(JSON.stringify(data)));
        fs.renameSync(file + '.tmp', file);
      } catch (err) {
        console.warn('[socrates] 저장하지 못했습니다:', err.message);
      }
    },
    onChange: () => {
      checkAlerts();
      if (isPopupVisible() && PANELS.includes(panel)) broadcastState();
    },
    onConnected: () => showPanel(PANELS.includes(panel) ? panel : 'sheets'),
  });
}

function openSheet(id) {
  const url = socrates.sheetUrl(String(id));
  if (!url) return;
  openExternalSafe(url);
  hidePopup(); // 브라우저를 가리지 않게
}

// ---------------------------------------------------------------------------
// 팝업에 알리는 상태
// ---------------------------------------------------------------------------

function buildState() {
  return {
    chat: config.lastChat,
    panel,
    socrates: PANELS.includes(panel) ? socrates.view() : null,
    theme: config.theme,
    font: config.font,
    fontScale: config.fontScale,
    loading: !!activePane() && activePane().loading,
  };
}

function broadcastState() {
  if (popupWindow && !popupWindow.isDestroyed() && !popupWindow.webContents.isDestroyed()) {
    popupWindow.webContents.send('state:changed', buildState());
  }
}

/** 보고 있는 프로젝트의 ID. 프로젝트 화면이 아니면 null */
function openProjectId() {
  return config.lastChat === 'project' && paneAlive(panes.project) ? projectIdFromUrl(panes.project.view.webContents.getURL()) : null;
}

async function openInDesktopApp() {
  const id = openProjectId();
  if (!id) return;
  try {
    await shell.openExternal(DESKTOP_DEEPLINK_PREFIX + id);
  } catch (_) {
    sendError('클로드 앱을 열지 못했습니다. 설치되어 있는지 확인해 주세요.');
  }
}

// ---------------------------------------------------------------------------
// 캐릭터 이미지
// ---------------------------------------------------------------------------

function characterDir() {
  return path.join(app.getPath('userData'), 'character');
}

function getCharacterFilePath() {
  if (!config || !config.characterImage) return null;
  const p = path.join(characterDir(), config.characterImage);
  try {
    if (fs.statSync(p).isFile()) return p;
  } catch (_) {
    /* 파일 없음 */
  }
  return null;
}

function getCharacterPayload() {
  const filePath = getCharacterFilePath();
  if (filePath) {
    try {
      const data = fs.readFileSync(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const mime = ext === '.gif' ? 'image/gif' : ext === '.webp' ? 'image/webp' : 'image/png';
      return {
        type: 'image',
        dataUrl: `data:${mime};base64,${data.toString('base64')}`,
        fileName: config.characterImage,
      };
    } catch (err) {
      console.warn('[character] 캐릭터 이미지를 읽지 못했습니다:', err.message);
    }
  }
  return { type: 'builtin', id: config.character };
}

function sendCharacterToPet() {
  if (stageWindow && !stageWindow.isDestroyed() && !stageWindow.webContents.isDestroyed()) {
    stageWindow.webContents.send('character:changed', getCharacterPayload());
  }
}

async function pickCharacter() {
  const res = await dialog.showOpenDialog({
    title: '캐릭터 그림',
    properties: ['openFile'],
    filters: [{ name: '그림 (PNG, GIF, WebP)', extensions: ['png', 'gif', 'webp'] }],
  });
  refreshTrayMenu(); // 취소하면 메뉴의 고른 표시를 되돌린다
  if (res.canceled || !res.filePaths.length) return;

  const src = res.filePaths[0];
  const ext = path.extname(src).toLowerCase();
  try {
    if (!CHARACTER_EXTENSIONS.includes(ext) || nativeImageLooksBroken(src, ext)) throw new Error('PNG, GIF, WebP 그림만 쓸 수 있습니다.');
    if (fs.statSync(src).size > MAX_CHARACTER_IMAGE_BYTES) throw new Error('12MB 이하의 그림만 쓸 수 있습니다.');
    fs.mkdirSync(characterDir(), { recursive: true });
    const oldFile = config.characterImage;
    const fileName = `character-${Date.now()}${ext}`;
    fs.copyFileSync(src, path.join(characterDir(), fileName));
    config.characterImage = fileName;
    saveConfig();
    if (oldFile) fs.rmSync(path.join(characterDir(), oldFile), { force: true });
    sendCharacterToPet();
    refreshTrayMenu();
  } catch (err) {
    dialog.showErrorBox('클로드 펫', err.message);
  }
}

/** 확장자만 그림인 파일을 거른다 */
function nativeImageLooksBroken(file, ext) {
  return ext === '.png' && nativeImage.createFromPath(file).isEmpty();
}

function setCharacter(id) {
  const oldFile = config.characterImage;
  config.character = id;
  config.characterImage = null;
  saveConfig();
  if (oldFile) fs.rmSync(path.join(characterDir(), oldFile), { force: true });
  sendCharacterToPet();
  refreshTrayMenu();
}

// ---------------------------------------------------------------------------
// 메뉴 · 트레이 · 단축키
// ---------------------------------------------------------------------------

/** 펫·트레이·창 위쪽을 오른쪽 클릭하면 나오는 메뉴. 설정은 모두 여기 모은다 */
function buildMenuTemplate() {
  const page = isPopupVisible()
    ? [
        { label: '새로 고침', click: () => (PANELS.includes(panel) ? socrates.refresh(true) : activePane() && activePane().view.webContents.reload()) },
        { label: '클로드 앱에서 열기', visible: !!openProjectId(), click: () => openInDesktopApp() },
      ]
    : [{ label: '열기', accelerator: HOTKEY, registerAccelerator: false, click: () => showPopup() }];
  return [
    { label: '새 대화', click: () => openClaudePage(CLAUDE_NEW_URL) },
    ...page,
    { type: 'separator' },
    { label: '클로드 프로젝트 목록', click: () => openClaudePage(CLAUDE_PROJECTS_URL) },
    { label: '소크 연결 끊기', sublabel: socrates.account() || undefined, visible: socrates.account() !== null, click: () => socrates.disconnect() },
    { type: 'separator' },
    {
      label: '꾸미기',
      submenu: [
        {
          label: '채팅창 디자인',
          submenu: themeMenu.map((t) => ({ label: t.label, type: 'radio', checked: config.theme === t.id, click: () => setTheme(t.id) })),
        },
        {
          label: '글꼴',
          click: () => {
            showPanel('fonts');
          },
        },
        {
          label: '캐릭터',
          submenu: [
            ...CHARACTERS.map((c) => ({ label: c.label, type: 'radio', checked: !getCharacterFilePath() && config.character === c.id, click: () => setCharacter(c.id) })),
            { label: '내 그림…', type: 'radio', checked: !!getCharacterFilePath(), click: () => pickCharacter() },
          ],
        },
        {
          label: '움직임',
          submenu: [
            ...LEVELS.map((l) => ({ label: l.label, type: 'radio', checked: config.level === l.id, click: () => setLevel(l.id) })),
            { type: 'separator' },
            ...petMotions().map((m) => ({ label: m.label, click: () => tellPet({ type: 'play', id: m.id }) })),
          ],
        },
      ],
    },
    { label: '일정 10분 전에 알리기', type: 'checkbox', visible: socrates.account() !== null, checked: config.alerts, click: (item) => setAlerts(item.checked) },
    { label: '항상 위', type: 'checkbox', checked: !!config.alwaysOnTop, click: (item) => setAlwaysOnTop(item.checked) },
    {
      label: '윈도우 시작할 때 켜기',
      type: 'checkbox',
      visible: app.isPackaged,
      checked: app.isPackaged && app.getLoginItemSettings().openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked, path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath }),
    },
    updateMenuItem(),
    { type: 'separator' },
    { label: '종료', click: () => quitApp() },
  ];
}

function setAlerts(value) {
  config.alerts = value;
  saveConfig();
  checkAlerts();
  refreshTrayMenu();
}

function setLevel(id) {
  config.level = id;
  saveConfig();
  sendPetSettings();
  refreshTrayMenu();
}

/** 지금 캐릭터가 할 수 있는 동작 (메뉴에서 바로 시켜 볼 수 있다) */
function petMotions() {
  const image = !!getCharacterFilePath();
  const only = image ? [] : CHARACTERS.find((c) => c.id === config.character).only;
  const hands = !image && config.character !== 'mint';
  const special = CHARACTERS.flatMap((c) => c.only);
  return Object.values(MOTIONS)
    .filter((m) => m.label && (hands || !(m.hands || m.id === 'wave')) && (!special.includes(m.id) || only.includes(m.id)))
    .sort((a, b) => only.includes(b.id) - only.includes(a.id));
}

// ---------------------------------------------------------------------------
// 자동 업데이트
// ---------------------------------------------------------------------------

/** 대화창이 열려 있으면 그 위에 띄운다 (항상 위 창에 가려지지 않게) */
function ask(options) {
  return isPopupVisible() ? dialog.showMessageBox(popupWindow, options) : dialog.showMessageBox(options);
}

function startUpdater() {
  if (!app.isPackaged) return;
  const { autoUpdater } = require('electron-updater');
  updater = createUpdater({
    autoUpdater,
    tries: config.updateTries,
    saveTries: (tries) => {
      config.updateTries = tries;
      saveConfig();
    },
    canRestart: () => {
      if (!popupWindow || popupWindow.isDestroyed() || isPopupVisible() || fanOpen) return false;
      if (!popupUsedAt) return Date.now() - startedAt < FRESH_MS || petAway;
      return petAway && Date.now() - popupUsedAt > QUIET_MS;
    },
    onChange: () => refreshTrayMenu(),
    onManualResult: async (result, version) => {
      if (result !== 'ready') {
        const message = result === 'latest' ? `최신 버전입니다. (${app.getVersion()})` : '업데이트를 확인하지 못했습니다. 인터넷 연결을 확인해 주세요.';
        ask({ type: result === 'latest' ? 'info' : 'warning', title: '클로드 펫', message, buttons: ['확인'] });
        return;
      }
      const { response } = await ask({ type: 'question', title: '클로드 펫', message: `새 버전 ${version}으로 바꿀까요?`, detail: '펫이 잠깐 꺼졌다 켜집니다.', buttons: ['바꾸기', '나중에'], defaultId: 0, cancelId: 1 });
      if (response === 0) updater.install();
    },
  });
}

function updateMenuItem() {
  const { state, version } = updater ? updater.status() : { state: 'idle', version: '' };
  const label = { idle: `업데이트 확인 (${app.getVersion()})`, checking: '업데이트 확인 중…', downloading: `새 버전 ${version} 받는 중…`, ready: `새 버전 ${version}으로 바꾸기` }[state];
  return { label, visible: !!updater, enabled: state === 'idle' || state === 'ready', click: () => updater.check(true) };
}

function refreshTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  tray.setContextMenu(Menu.buildFromTemplate(buildMenuTemplate()));
}

function getTrayIconPath() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'tray.png');
  return path.join(__dirname, '..', 'assets', 'tray.png');
}

function createTray() {
  let icon = nativeImage.createFromPath(getTrayIconPath());
  if (icon.isEmpty()) icon = nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.setToolTip('클로드 펫');
  tray.on('click', () => {
    // 더블클릭으로 두 번 토글되는 것을 막는다.
    const now = Date.now();
    if (now - trayClickAt < 350) return;
    trayClickAt = now;
    togglePopup();
  });
  refreshTrayMenu();
}

function setAlwaysOnTop(value) {
  config.alwaysOnTop = !!value;
  saveConfig();
  for (const win of [petWindow, stageWindow, fanWindow, popupWindow]) {
    if (win && !win.isDestroyed()) {
      try {
        win.setAlwaysOnTop(config.alwaysOnTop, 'floating');
      } catch (_) {
        /* 무시 */
      }
    }
  }
  refreshTrayMenu();
  broadcastState();
}

function registerShortcuts() {
  try {
    const ok = globalShortcut.register(HOTKEY, () => togglePopup());
    if (!ok) {
      console.warn(`[shortcut] ${HOTKEY_LABEL} 단축키를 다른 앱이 쓰고 있어 등록하지 못했습니다.`);
    }
  } catch (err) {
    console.warn('[shortcut] 전역 단축키를 등록하지 못했습니다:', err.message);
  }
}

function quitApp() {
  isQuitting = true;
  saveConfig();
  app.quit();
}

// ---------------------------------------------------------------------------
// 내장 뷰 우클릭 메뉴 (복사/붙여넣기 등)
// ---------------------------------------------------------------------------

function showViewContextMenu(wc, params, onPaste) {
  if (!popupWindow || popupWindow.isDestroyed()) return;
  const template = [];

  if (wc.navigationHistory) {
    if (wc.navigationHistory.canGoBack()) {
      template.push({ label: '뒤로', click: () => wc.navigationHistory.goBack() });
    }
    if (wc.navigationHistory.canGoForward()) {
      template.push({ label: '앞으로', click: () => wc.navigationHistory.goForward() });
    }
    if (template.length) template.push({ type: 'separator' });
  }

  if (params.isEditable) {
    const flags = params.editFlags || {};
    template.push(
      { label: '실행 취소', role: 'undo', enabled: flags.canUndo !== false },
      { label: '다시 실행', role: 'redo', enabled: flags.canRedo !== false },
      { type: 'separator' },
      { label: '잘라내기', role: 'cut', enabled: flags.canCut !== false },
      { label: '복사', role: 'copy', enabled: flags.canCopy !== false },
      { label: '붙여넣기', enabled: flags.canPaste !== false, click: () => { onPaste(); wc.paste(); } },
      { label: '모두 선택', role: 'selectAll', enabled: flags.canSelectAll !== false }
    );
  } else if (params.selectionText && params.selectionText.trim()) {
    template.push({ label: '복사', role: 'copy' });
  }

  if (params.linkURL) {
    if (template.length) template.push({ type: 'separator' });
    template.push({
      label: '링크 주소 복사',
      click: () => {
        try {
          clipboard.writeText(params.linkURL);
        } catch (_) {
          /* 무시 */
        }
      },
    });
  }

  if (template.length === 0) return;
  Menu.buildFromTemplate(template).popup({ window: popupWindow });
}

// ---------------------------------------------------------------------------
// 로컬 UI 창 보안 (popup.html / pet.html 은 로컬 파일만 표시)
// ---------------------------------------------------------------------------

function hardenLocalWindow(win) {
  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });
  wc.on('will-navigate', (event) => {
    event.preventDefault();
  });
  wc.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

function registerIpc() {
  // --- 공통 상태 ---
  ipcMain.handle('app:get-state', () => buildState());

  // --- 프로젝트 / 듀엣 ---
  ipcMain.handle('chat:show', (_event, chat) => {
    if (CHATS.includes(chat)) showChat(chat);
    return buildState();
  });

  // --- 일정 · 시트 · 글꼴 화면 ---
  ipcMain.handle('panel:show', (_event, name) => {
    if (name === '' || PANELS.includes(name)) showPanel(name);
    return buildState();
  });
  ipcMain.on('escape', () => { composing = false; pressEscape(); });
  ipcMain.handle('socrates:connect', (_event, home) => socrates.connect(home));
  ipcMain.handle('todo:add', (_event, text, day) => socrates.add(String(text), String(day)));
  ipcMain.on('sheet:open', (_event, id) => openSheet(id));

  // --- 펼친 단추 ---
  ipcMain.on('fan:pick', (_event, id) => fanOpen && pickFromFan(id));
  ipcMain.on('fan:close', () => closeFan());

  // --- 일정 알림 ---
  ipcMain.on('alerts:open', (_event, id) => {
    closeAlert(String(id));
    showPanel('schedule');
  });
  ipcMain.on('alerts:close', (_event, id) => closeAlert(String(id)));

  // --- 글꼴 ---
  ipcMain.handle('fonts:list', () => listFonts().catch(() => []));
  ipcMain.handle('fonts:set', (_event, payload) => setFont(payload));

  // --- 팝업 ---
  ipcMain.handle('menu:open', () => {
    Menu.buildFromTemplate(buildMenuTemplate()).popup({ window: popupWindow });
  });

  ipcMain.handle('popup:hide', () => {
    hidePopup();
    return { ok: true };
  });

  // --- 캐릭터 ---
  ipcMain.handle('character:get', () => getCharacterPayload());

  // --- 캐릭터 창 이벤트 ---
  ipcMain.on('pet:click', () => {
    tellPet({ type: 'click' });
    if (!isPopupVisible() && (fanOpen || fanAtPress)) closeFan();
    else {
      hidePopup(); // 열려 있던 창은 단추로 접힌다
      openFan();
    }
    fanAtPress = false;
  });
  ipcMain.on('pet:stroke', () => tellPet({ type: 'stroke' }));
  ipcMain.on('pet:hover', () => tellPet({ type: 'hover' }));
  ipcMain.on('pet:drop', () => {
    dragAt = null;
    fanAtPress = false;
    tellPet({ type: 'drop' });
  });

  ipcMain.on('pet:drag-start', () => {
    if (!petWindow || petWindow.isDestroyed()) return;
    fanAtPress = fanOpen || Date.now() - fanClosedAt < 250;
    const [x, y] = petWindow.getPosition();
    dragAt = { x, y };
  });

  ipcMain.on('pet:drag-step', (_event, delta) => {
    if (!petWindow || petWindow.isDestroyed()) return;
    const dx = Number(delta && delta.dx) || 0;
    const dy = Number(delta && delta.dy) || 0;
    if (!dx && !dy) return;
    closeFan(true);
    tellPet({ type: 'drag', dx });
    if (!dragAt) {
      const [x, y] = petWindow.getPosition();
      dragAt = { x, y };
    }
    dragAt.x += dx;
    dragAt.y += dy;
    movePet(Math.round(dragAt.x), Math.round(dragAt.y));
  });

  ipcMain.on('pet:context-menu', () => {
    if (!petWindow || petWindow.isDestroyed()) return;
    closeFan();
    Menu.buildFromTemplate(buildMenuTemplate()).popup({ window: petWindow });
  });
}

// ---------------------------------------------------------------------------
// 앱 시작
// ---------------------------------------------------------------------------

function init() {
  try {
    app.setAppUserModelId(APP_ID);
  } catch (_) {
    /* Windows 전용 */
  }
  nativeTheme.themeSource = 'light'; // 디자인이 밝은 화면 기준이다
  app.userAgentFallback = buildChromeUserAgent();

  loadConfig();
  startSocrates();
  registerIpc();
  createPetWindow();
  createPopupWindow();
  createFanWindow();
  createBubbleWindow();
  configureClaude();
  setTimeout(() => {
    ensureViewLoaded();
    updateViewBounds();
    socrates.refresh();
  }, PRELOAD_MS);
  createTray();
  registerShortcuts();
  watchAway();
  watchCursor();
  watchAlerts();
  startUpdater();

  // 모니터를 빼거나 해상도를 바꿔 펫이 화면 밖에 남으면 제자리로 데려온다
  const keepPetVisible = () => {
    if (!petWindow || petWindow.isDestroyed()) return;
    const [x, y] = petWindow.getPosition();
    const pos = resolvePetPosition({ x, y });
    if (pos.x !== x || pos.y !== y) resetPetPosition();
  };
  screen.on('display-removed', keepPetVisible);
  screen.on('display-metrics-changed', keepPetVisible);

  app.on('before-quit', () => {
    isQuitting = true;
    savePetPosition();
    savePopupSize();
  });
  app.on('will-quit', () => {
    socrates.stop();
    try {
      globalShortcut.unregisterAll();
    } catch (_) {
      /* 무시 */
    }
    if (tray && !tray.isDestroyed()) {
      try {
        tray.destroy();
      } catch (_) {
        /* 무시 */
      }
    }
  });
  // 캐릭터 창이 상주하므로 창이 모두 닫혀도 종료하지 않는다 (종료는 트레이/메뉴에서).
  app.on('window-all-closed', () => {});
  app.on('activate', () => showPopup());
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showPopup();
  });

  app
    .whenReady()
    .then(() => {
      init();
    })
    .catch((err) => {
      console.error('[init] 앱을 시작하지 못했습니다:', err);
      try {
        dialog.showErrorBox('클로드 펫', '프로그램을 시작하지 못했습니다.\n' + (err && err.message ? err.message : String(err)));
      } catch (_) {
        /* 무시 */
      }
      app.quit();
    });
}
