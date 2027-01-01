'use strict';

/**
 * 클로드 펫 — Electron 메인 프로세스
 *
 * 구성
 *  - petWindow   : 누르기·끌기·우클릭을 받는 보이지 않는 창 (140x140, 항상 위)
 *  - stageWindow : 펫을 그리는 창. 백덤블링이 잘리지 않게 더 크고, 마우스는 모두 통과시켜 둘레를 가리지 않는다.
 *  - fanWindow   : 펫을 누르면 둘레로 펼쳐지는 단추들 (일정 · 시트 · Claude 의 프로젝트/듀엣)
 *  - popupWindow : 캐릭터 옆에 뜨는 프레임리스 팝업 (헤더 + 아래 영역에 Claude 웹 뷰)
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
  powerMonitor,
} = require('electron');
const path = require('path');
const fs = require('fs');

const {
  extractProjectIdFromUrl,
  parseProjectInput,
  projectUrl,
  cleanProjectTitle,
  isSameProjectUrl,
} = require('./lib/projects');
const { createUpdater } = require('./lib/updater');
const { fanLayout, SIZE: FAN_SIZE } = require('./lib/fan');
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
const CHATS = ['project', 'duet'];
// 펫을 누르면 펼쳐지는 것. 왼쪽부터 놓인다. url 이 있으면 기본 브라우저로 연다.
// 다음 단계: 시트 목록과 일정은 소크와 이어 붙이면 펫 안에서 보여 준다.
const FAN_ITEMS = [
  { id: 'schedule', url: 'https://calendar.google.com/' },
  { id: 'sheets', url: 'https://docs.google.com/spreadsheets/' },
  { id: 'claude', children: CHATS.map((id) => ({ id })) },
];
const FAN_CLOSE_MS = 150; // fan.css 의 닫히는 시간보다 조금 길게
const PRELOAD_MS = 1500; // 켠 뒤 이만큼 지나면 대화 화면을 미리 불러 둔다
const DESKTOP_DEEPLINK_PREFIX = 'claude://claude.ai/project/';

const PET_SIZE = 140;
const STAGE = { left: 30, top: 66, width: 200, height: 210 }; // 펫 상자 둘레의 그림 자리 (stage.html 의 viewBox 와 같아야 함)
const QUIET_MS = 30 * 60 * 1000; // 대화창이 이만큼 닫혀 있고 자리도 비었을 때만 스스로 다시 켠다
const FRESH_MS = 90 * 1000; // 막 켠 것으로 보는 시간
const AWAY_SECONDS = 300; // PC 를 이만큼 쓰지 않으면 펫이 잠든다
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
const HEADER_HEIGHT = 36; // popup.css 의 --header-height 와 같아야 함
const FOOTER_HEIGHT = 44; // popup.css 의 --footer-height 와 같아야 함
const POPUP_DEFAULT_WIDTH = 480;
const POPUP_DEFAULT_HEIGHT = 680;
const POPUP_MIN_WIDTH = 360;
const POPUP_MIN_HEIGHT = 420;
const POPUP_GAP = 10;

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
let fanClosedAt = 0;
let fanTimer = null;
let fanAtPress = false; // 펫을 누르기 시작할 때 펼쳐져 있었는지 (누르는 순간 초점을 잃어 먼저 닫힌다)
/** 내장 클로드 화면. { view, attached, failed(마지막으로 불러오기에 실패), loading, cssKey(넣은 디자인), login } */
const panes = { project: null, duet: null };
let viewProjectId = null; // 내장 뷰에 마지막으로 연 프로젝트 (대화 주소 /chat/… 에는 프로젝트 ID 가 없어 따로 기억)

/** @type {Tray | null} */
let tray = null;

let updater = null;
const startedAt = Date.now();
let popupUsedAt = 0; // 대화창을 마지막으로 열거나 닫은 때. 0 이면 켠 뒤로 연 적 없음
let isQuitting = false;
let drawerOpen = false;
let drawerMode = 'projects'; // 'projects' | 'fonts'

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
    projects: [],
    lastSelectedProjectId: null,
    lastChat: 'project', // 마지막으로 본 대화: project | duet
    alwaysOnTop: true,
    theme: DEFAULT_THEME,
    font: '', // 비어 있으면 기본 글꼴
    fontScale: 100,
    character: CHARACTERS[0].id,
    level: 'normal', // 움직임: lively | normal | calm
    characterImage: null, // userData/character/ 안의 파일 이름
    petPosition: null, // { x, y }
    popupSize: { width: POPUP_DEFAULT_WIDTH, height: POPUP_DEFAULT_HEIGHT },
    updateTries: {}, // { version, count } 자동으로 바꿔 본 횟수
  };
}

function normalizeConfig(raw) {
  const base = defaultConfig();
  if (!raw || typeof raw !== 'object') return base;

  if (Array.isArray(raw.projects)) {
    const seen = new Set();
    for (const item of raw.projects) {
      if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
      const id = item.id.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      base.projects.push({
        id,
        name: item.name.trim().slice(0, 80) || `프로젝트 ${id.slice(0, 8)}`,
        url: projectUrl(id),
      });
    }
  }
  if (typeof raw.lastSelectedProjectId === 'string' && base.projects.some((p) => p.id === raw.lastSelectedProjectId)) {
    base.lastSelectedProjectId = raw.lastSelectedProjectId;
  } else if (base.projects.length > 0 && !raw.lastSelectedProjectId) {
    base.lastSelectedProjectId = null; // 사용자가 아직 고르지 않은 상태 유지
  }
  if (CHATS.includes(raw.lastChat)) base.lastChat = raw.lastChat;
  if (typeof raw.alwaysOnTop === 'boolean') base.alwaysOnTop = raw.alwaysOnTop;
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
  if (raw.popupSize && Number.isFinite(raw.popupSize.width) && Number.isFinite(raw.popupSize.height)) {
    base.popupSize = {
      width: Math.max(POPUP_MIN_WIDTH, Math.round(raw.popupSize.width)),
      height: Math.max(POPUP_MIN_HEIGHT, Math.round(raw.popupSize.height)),
    };
  }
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

function getSelectedProject() {
  if (!config || !config.lastSelectedProjectId) return null;
  return config.projects.find((p) => p.id === config.lastSelectedProjectId) || null;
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

let petAway = false;
function sendPetSettings() {
  if (!petWindow || petWindow.isDestroyed()) return;
  const [x, y] = petWindow.getPosition();
  const area = screen.getDisplayMatching({ x, y, width: PET_SIZE, height: PET_SIZE }).bounds;
  tellPet({ type: 'settings', level: config.level, chatOpen: fanOpen || isPopupVisible(), away: petAway, headroom: y - area.y });
}

function setAway(value) {
  if (petAway === value) return;
  petAway = value;
  sendPetSettings();
}

function watchAway() {
  setInterval(() => setAway(powerMonitor.getSystemIdleTime() >= AWAY_SECONDS), 15000);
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
  // 펫은 그 위에 두어 다시 누르거나 끌 수 있게 한다
  petWindow.moveTop();
  stageWindow.moveTop();
  fanWindow.webContents.send('fan:event', { open: true, spots });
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
  if (CHATS.includes(id)) return showChat(id);
  const item = FAN_ITEMS.find((i) => i.id === id);
  if (item && item.url) openExternalSafe(item.url);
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

  if (typeof popupWindow.setMenuBarVisibility === 'function') popupWindow.setMenuBarVisibility(false);

  hardenLocalWindow(popupWindow);
  popupWindow.loadFile(path.join(__dirname, 'popup.html'));

  popupWindow.on('resize', () => {
    updateViewBounds();
    clearTimeout(popupSizeTimer);
    popupSizeTimer = setTimeout(savePopupSize, 400);
  });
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

function savePopupSize() {
  if (!popupWindow || popupWindow.isDestroyed()) return;
  const [width, height] = popupWindow.getSize();
  // 화면 배율 때문에 생기는 1~2px 차이는 저장하지 않는다 (열 때마다 조금씩 커지는 것을 막음).
  const old = config.popupSize;
  if (old && Math.abs(old.width - width) <= 2 && Math.abs(old.height - height) <= 2) return;
  config.popupSize = { width, height };
  saveConfig();
}

/** 캐릭터 옆에 붙이고, 화면(작업 영역) 밖으로 나가지 않게 보정 */
function positionPopup() {
  if (!popupWindow || popupWindow.isDestroyed()) return;
  const petBounds = getPetBounds();
  const wa = screen.getDisplayMatching(petBounds).workArea;

  const w = Math.min(config.popupSize.width, wa.width);
  const h = Math.min(config.popupSize.height, wa.height);

  const petCenterX = petBounds.x + petBounds.width / 2;
  const placeRight = petCenterX <= wa.x + wa.width / 2;
  let x = placeRight ? petBounds.x + petBounds.width + POPUP_GAP : petBounds.x - w - POPUP_GAP;
  x = Math.min(Math.max(x, wa.x + 4), wa.x + wa.width - w - 4);

  let y = Math.round(petBounds.y + petBounds.height / 2 - h / 2);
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
  const pane = { view, attached: false, failed: false, loading: false, cssKey: null, login: false };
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
  wc.on('did-start-loading', () => setLoading(pane, true));
  wc.on('did-stop-loading', () => setLoading(pane, false));
  wc.on('did-navigate', (_event, url) => {
    pane.failed = false;
    if (chat === 'duet') backToDuet(pane, url);
    scheduleViewStateBroadcast();
  });
  wc.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (chat === 'duet' && isMainFrame) backToDuet(pane, url);
    scheduleViewStateBroadcast();
  });
  wc.on('page-title-updated', () => scheduleViewStateBroadcast());
  wc.on('did-finish-load', () => scheduleViewStateBroadcast());
  wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (isMainFrame && errorCode !== -3) {
      console.warn(`[view] 로드 실패 (${errorCode} ${errorDescription}) ${validatedURL}`);
      if (chat === 'project') viewProjectId = null; // 다시 열 때 새로 불러온다
      pane.failed = true;
      if (pane === activePane()) sendError('클로드 화면을 열지 못했습니다. 인터넷 연결을 확인해 주세요.');
    }
  });
  wc.on('context-menu', (_event, params) => showViewContextMenu(wc, params));
  wc.on('render-process-gone', (_event, details) => {
    console.warn('[view] 렌더러가 종료되었습니다:', details && details.reason);
    if (chat === 'project') viewProjectId = null;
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
const isLoginUrl = (url) => /^\/(login|magic-link|verify|sso|oauth|onboarding)/.test(claudePath(url));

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

function getViewState() {
  const pane = panes.project;
  if (!paneAlive(pane)) {
    return { url: '', title: '', uuid: null, isProject: false, suggestedName: '' };
  }
  const url = pane.view.webContents.getURL() || '';
  const rawTitle = pane.view.webContents.getTitle() || '';
  const uuid = extractProjectIdFromUrl(url);
  const title = cleanProjectTitle(rawTitle);
  const suggestedName = uuid ? title || `프로젝트 ${uuid.slice(0, 8)}` : '';
  return { url, title, uuid, isProject: !!uuid, suggestedName };
}

/** 팝업의 위쪽 줄과 아래쪽 줄 사이를 뷰가 덮도록 위치/크기 동기화. 듀엣에는 고를 프로젝트가 없어 아래쪽 줄도 덮는다. */
function updateViewBounds() {
  const pane = activePane();
  if (!pane || !popupWindow || popupWindow.isDestroyed()) return;
  const [width, height] = popupWindow.getContentSize();
  const footer = config.lastChat === 'project' ? FOOTER_HEIGHT : 0;
  pane.view.setBounds({
    x: 0,
    y: HEADER_HEIGHT,
    width: Math.max(0, Math.round(width)),
    height: Math.max(0, Math.round(height - HEADER_HEIGHT - footer)),
  });
}

/**
 * 뷰를 팝업 contentView 에 붙이거나 뗀다.
 * 프로젝트 관리 드로어가 열려 있을 때는 뷰를 떼어내 팝업 HTML(드로어)이 그 영역에 보이게 한다.
 */
function syncViewAttachment() {
  if (!popupWindow || popupWindow.isDestroyed()) return;
  const visible = popupWindow.isVisible() && !drawerOpen && !popupWindow.isMinimized();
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
  if (config.lastChat === 'duet') {
    if (!current || pane.failed) loadUrlSafe(pane.view, DUET_URL);
    return;
  }
  const selected = getSelectedProject();
  if (selected) {
    if (!current || viewProjectId !== selected.id) loadProject(selected.id);
  } else if (!current || pane.failed) {
    loadProjectView(CLAUDE_NEW_URL);
  }
}

function setChat(chat) {
  if (config.lastChat === chat) return;
  config.lastChat = chat;
  saveConfig();
}

/** 프로젝트나 듀엣을 골라서 연다 (펼친 단추, 대화창 위쪽 줄) */
function showChat(chat) {
  setChat(chat);
  drawerOpen = false;
  const pane = panes[chat];
  // 듀엣 화면에서 다른 곳으로 가 있었다면 듀엣으로 돌아온다 (로그인하는 중이면 그대로)
  if (chat === 'duet' && paneAlive(pane) && !pane.failed) {
    const url = pane.view.webContents.getURL();
    if (url && !isDuetUrl(url) && !isLoginUrl(url) && !pane.loading) loadUrlSafe(pane.view, DUET_URL);
  }
  if (!isPopupVisible()) return showPopup();
  ensureViewLoaded();
  syncViewAttachment();
  focusView();
  broadcastState();
  refreshTrayMenu();
}

/** 고른 프로젝트(없으면 보통 대화)에서 새 대화 */
function startNewChat() {
  const selected = getSelectedProject();
  showChat('project');
  if (selected) loadProject(selected.id);
  else loadProjectView(CLAUDE_NEW_URL);
}

function loadProject(id) {
  viewProjectId = id;
  loadProjectView(projectUrl(id));
}

function loadProjectView(url) {
  loadUrlSafe((panes.project || createClaudeView('project')).view, url);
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
// 팝업 열기/닫기 · 드로어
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

  if (!drawerOpen) ensureViewLoaded();
  syncViewAttachment();
  focusView();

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
  }
  drawerOpen = false;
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

function setDrawer(open, mode = 'projects') {
  drawerOpen = !!open;
  drawerMode = mode;
  if (drawerOpen && mode === 'projects') setChat('project');
  if (!drawerOpen) ensureViewLoaded();
  syncViewAttachment();
  if (!drawerOpen) focusView();
  broadcastState();
}

// ---------------------------------------------------------------------------
// 프로젝트 관리
// ---------------------------------------------------------------------------

function buildState() {
  return {
    projects: config.projects.map((p) => ({ id: p.id, name: p.name, url: p.url })),
    selectedProjectId: config.lastSelectedProjectId || null,
    chat: config.lastChat,
    viewState: getViewState(),
    drawerOpen,
    drawerMode,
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

function addProjectFromInput(payload) {
  const rawName = String((payload && payload.name) || '').trim();
  const parsed = parseProjectInput(payload && payload.urlOrId);
  if (parsed.error) return { ok: false, error: parsed.error, state: buildState() };

  let name = rawName.slice(0, 80);
  if (!name) {
    // 이름을 비워 보내면 지금 내장 뷰에 열려 있는 프로젝트의 페이지 제목을 이름으로 쓴다.
    const current = getViewState();
    if (current.isProject && current.uuid === parsed.id && current.suggestedName) {
      name = current.suggestedName.slice(0, 80);
    }
  }
  if (!name) name = `프로젝트 ${parsed.id.slice(0, 8)}`;
  const existing = config.projects.find((p) => p.id === parsed.id);
  let project;
  let updated = false;

  if (existing) {
    existing.name = name;
    existing.url = parsed.url;
    project = existing;
    updated = true;
  } else {
    project = { id: parsed.id, name, url: parsed.url };
    config.projects.push(project);
  }
  config.lastSelectedProjectId = project.id;
  saveConfig();

  setChat('project');
  drawerOpen = false;
  if (isSameProjectUrl(getViewState().url, project.id)) viewProjectId = project.id;
  else loadProject(project.id);
  syncViewAttachment();
  focusView();
  refreshTrayMenu();
  broadcastState();
  return { ok: true, updated, project: { ...project }, state: buildState() };
}

function updateProjectFromInput(payload) {
  const id = String((payload && payload.id) || '');
  const project = config.projects.find((p) => p.id === id);
  if (!project) return { ok: false, error: '프로젝트를 찾을 수 없어요.', state: buildState() };

  const name = String((payload && payload.name) || '').trim().slice(0, 80);
  if (!name) return { ok: false, error: '프로젝트 이름을 입력해 주세요.', state: buildState() };

  let newId = project.id;
  const rawInput = String((payload && payload.urlOrId) || '').trim();
  if (rawInput) {
    const parsed = parseProjectInput(rawInput);
    if (parsed.error) return { ok: false, error: parsed.error, state: buildState() };
    if (parsed.id !== project.id) {
      if (config.projects.some((p) => p.id === parsed.id)) {
        return { ok: false, error: '같은 주소의 프로젝트가 이미 목록에 있어요.', state: buildState() };
      }
      newId = parsed.id;
    }
  }

  const oldId = project.id;
  project.id = newId;
  project.url = projectUrl(newId);
  project.name = name;
  if (config.lastSelectedProjectId === oldId) config.lastSelectedProjectId = newId;
  saveConfig();
  refreshTrayMenu();
  broadcastState();
  return { ok: true, project: { ...project }, state: buildState() };
}

function removeProjectById(id) {
  const before = config.projects.length;
  config.projects = config.projects.filter((p) => p.id !== id);
  if (config.projects.length === before) {
    return { ok: false, error: '프로젝트를 찾을 수 없어요.', state: buildState() };
  }
  if (config.lastSelectedProjectId === id) {
    config.lastSelectedProjectId = config.projects.length ? config.projects[0].id : null;
  }
  saveConfig();
  refreshTrayMenu();
  broadcastState();
  return { ok: true, state: buildState() };
}

function selectProjectById(id) {
  if (!id) {
    config.lastSelectedProjectId = null;
    viewProjectId = null;
    config.lastChat = 'project';
    saveConfig();
    drawerOpen = false;
    loadProjectView(CLAUDE_NEW_URL);
    syncViewAttachment();
    focusView();
    broadcastState();
    return { ok: true, state: buildState() };
  }
  const project = config.projects.find((p) => p.id === id);
  if (!project) return { ok: false, error: '프로젝트를 찾을 수 없어요.', state: buildState() };

  config.lastSelectedProjectId = project.id;
  config.lastChat = 'project';
  saveConfig();

  drawerOpen = false;
  if (isSameProjectUrl(getViewState().url, project.id)) viewProjectId = project.id;
  else loadProject(project.id);
  syncViewAttachment();
  focusView();
  broadcastState();
  return { ok: true, state: buildState() };
}

function openProjectsPage() {
  showChat('project');
  viewProjectId = config.lastSelectedProjectId; // 목록을 보던 중 창을 숨겼다 열어도 그대로 둔다.
  loadProjectView(CLAUDE_PROJECTS_URL);
  broadcastState();
  return buildState();
}

async function openInDesktopApp() {
  const selected = getSelectedProject();
  const id = extractProjectIdFromUrl(getViewState().url) || (selected && selected.id);
  if (!id) return sendError('먼저 프로젝트를 골라 주세요.');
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

/** 펫·트레이·헤더의 ⋯ 가 함께 쓰는 메뉴 */
function buildMenuTemplate() {
  const page = isPopupVisible()
    ? [
        { label: '새로 고침', click: () => activePane().view.webContents.reload() },
        { label: '클로드 앱에서 열기', visible: config.lastChat === 'project', click: () => openInDesktopApp() },
      ]
    : [{ label: '열기', accelerator: HOTKEY, registerAccelerator: false, click: () => showPopup() }];
  return [
    { label: '새 대화', click: () => startNewChat() },
    ...page,
    { type: 'separator' },
    { label: '클로드 프로젝트 목록', click: () => openProjectsPage() },
    {
      label: '프로젝트 관리',
      click: () => {
        showPopup();
        setDrawer(true);
      },
    },
    { type: 'separator' },
    {
      label: '채팅창 디자인',
      submenu: themeMenu.map((t) => ({ label: t.label, type: 'radio', checked: config.theme === t.id, click: () => setTheme(t.id) })),
    },
    {
      label: '글꼴',
      click: () => {
        showPopup();
        setDrawer(true, 'fonts');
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

function showViewContextMenu(wc, params) {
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
      { label: '붙여넣기', role: 'paste', enabled: flags.canPaste !== false },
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

  // --- 프로젝트 ---
  ipcMain.handle('projects:add', (_event, payload) => {
    try {
      return addProjectFromInput(payload || {});
    } catch (err) {
      return { ok: false, error: err.message, state: buildState() };
    }
  });

  ipcMain.handle('projects:update', (_event, payload) => {
    try {
      return updateProjectFromInput(payload || {});
    } catch (err) {
      return { ok: false, error: err.message, state: buildState() };
    }
  });

  ipcMain.handle('projects:remove', (_event, payload) => {
    try {
      return removeProjectById(String((payload && payload.id) || ''));
    } catch (err) {
      return { ok: false, error: err.message, state: buildState() };
    }
  });

  ipcMain.handle('projects:select', (_event, payload) => {
    try {
      return selectProjectById(String((payload && payload.id) || ''));
    } catch (err) {
      return { ok: false, error: err.message, state: buildState() };
    }
  });

  // --- 프로젝트 / 듀엣 ---
  ipcMain.handle('chat:show', (_event, chat) => {
    if (CHATS.includes(chat)) showChat(chat);
    return buildState();
  });

  // --- 펼친 단추 ---
  ipcMain.on('fan:pick', (_event, id) => fanOpen && pickFromFan(id));
  ipcMain.on('fan:close', () => closeFan());

  // --- 드로어 ---
  ipcMain.handle('drawer:open', () => {
    setDrawer(true);
    return buildState();
  });

  ipcMain.handle('drawer:close', () => {
    setDrawer(false);
    return buildState();
  });

  // --- 글꼴 ---
  ipcMain.handle('fonts:list', () => listFonts().catch(() => []));
  ipcMain.handle('fonts:set', (_event, payload) => setFont(payload));

  // --- 팝업 ---
  ipcMain.handle('menu:open', () => {
    // ⋯ 단추 바로 아래에 펼친다 (단추 자리: popup.css 의 오른쪽 여백 8 + 단추 30 + 틈 2 + 단추 30)
    const [width] = popupWindow.getContentSize();
    Menu.buildFromTemplate(buildMenuTemplate()).popup({ window: popupWindow, x: width - 70, y: HEADER_HEIGHT - 4 });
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
    if (isPopupVisible()) hidePopup();
    else if (fanOpen || fanAtPress) closeFan();
    else openFan();
    fanAtPress = false;
  });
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
  registerIpc();
  createPetWindow();
  createPopupWindow();
  createFanWindow();
  configureClaude();
  setTimeout(() => {
    ensureViewLoaded();
    updateViewBounds();
  }, PRELOAD_MS);
  createTray();
  registerShortcuts();
  watchAway();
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
