'use strict';

/**
 * 소크(교사 대시보드)와 잇기. 시트 목록, 일정, 할 일을 읽는다.
 *
 *  - 연결: 브라우저로 소크의 연결 화면을 열고, 사용자가 [펫에 연결]을 누르면 이 PC 안(127.0.0.1)에서 코드를 받는다.
 *    코드는 이 프로그램이 만든 임의 값(verifier)이 있어야만 쓸 수 있다.
 *  - 소크가 암호화해 준 연결 값과 받아 둔 목록은 윈도우 계정으로 잠가 이 PC 에만 둔다. 구글 접근 토큰은 메모리에만 둔다.
 *  - 쓰는 것은 할 일 더하기 하나뿐이다. 소크의 자료(data.json)는 건드리지 않고, 소크가 만든 inbox 폴더에 파일 하나를 새로 넣는다.
 *    소크가 그 파일을 받아 할 일로 더하고 지운다. 그때까지는 pending 에 두고 여기에서만 보인다. 폴더가 없으면 더할 수 없다.
 *  - 자료는 구글에서 바로 받는다. 받지 못하면 지난번 것을 그대로 보인다.
 */
const http = require('http');
const crypto = require('crypto');
const { AHEAD, SHAPE, toDate, shelf, pick, toEvent, agenda } = require('./agenda');
const { dueAlerts } = require('./alerts');
const { parseLine } = require('./line');

const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';
const CALENDAR = 'https://www.googleapis.com/calendar/v3';
const WAIT_MS = 10 * 60 * 1000; // 브라우저에서 연결을 마칠 때까지 기다리는 시간
const ACCESS_MS = 45 * 60 * 1000;
const FRESH_MS = 30 * 1000; // 이 안에 다시 열면 새로 받지 않는다

class Lost extends Error {}

/** 붙여 넣은 소크 주소를 다듬는다. https 주소가 아니면 '' */
function cleanHome(input) {
  const text = String(input || '').trim();
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
    return url.protocol === 'https:' && url.hostname.includes('.') && !url.username ? url.origin : '';
  } catch (_) {
    return '';
  }
}

const reply = (message) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>클로드 펫</title></head>
<body style="margin:0;font-family:sans-serif;display:grid;place-items:center;min-height:90vh;color:#333d4b"><p style="font-size:18px">${message}</p></body></html>`;

/**
 * @param fetch        전자 세션의 fetch
 * @param openExternal 기본 브라우저로 열기
 * @param load, save   잠가 둔 자료 읽기·쓰기
 * @param onChange     보일 것이 바뀜
 * @param onConnected  연결을 마침
 */
function createSocrates({ fetch, openExternal, load, save, onChange, onConnected }) {
  let data = load() || {};
  let access = null; // { token, at }
  let waiting = null; // { server, timer }
  let job = null;
  let triedAt = 0;
  let failed = false;
  let lastTry = null; // 못 보낸 할 일. 같은 것을 다시 보내면 같은 id 로 보내 두 번 들어가지 않게 한다
  let turn = 0; // 연결을 끊거나 새로 이으면 는다. 그 전에 보낸 요청의 답은 버린다

  const store = (next) => {
    data = next;
    save(data);
  };

  async function request(url, init = {}) {
    const res = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
    return res.json();
  }

  async function server(home, body) {
    try {
      return await request(`${home}/api/auth/widget`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    } catch (err) {
      throw err.status === 401 ? new Lost() : err;
    }
  }

  async function google(url, init = {}) {
    for (let again = false; ; again = true) {
      if (!access || Date.now() - access.at > ACCESS_MS) access = { token: (await server(data.home, { token: data.token })).access_token, at: Date.now() };
      try {
        return await request(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${access.token}` } });
      } catch (err) {
        if (err.status !== 401 || again) throw err;
        access = null; // 접근 토큰만 끝난 것이면 새로 받아 한 번 더
      }
    }
  }

  const find = async (q) => (await google(`${DRIVE}/files?${new URLSearchParams({ q: `${q} and trashed = false`, fields: 'files(id,modifiedTime)' })}`)).files?.[0];

  /** 소크가 드라이브에 둔 자료. 바뀌지 않았으면 받지 않는다 */
  async function readFile(today) {
    let file = null;
    if (data.file) file = await google(`${DRIVE}/files/${data.file}?fields=id,modifiedTime,trashed`).catch((err) => { if (err.status === 404) return null; throw err; });
    if (!file || file.trashed) {
      const folder = await find(`name = '교사대시보드' and mimeType = 'application/vnd.google-apps.folder' and 'root' in parents`);
      file = folder && (await find(`name = 'data.json' and '${folder.id}' in parents`));
    }
    if (!file) return {};
    if (file.id === data.file && file.modifiedTime === data.modified && data.pickedOn === today && data.shape === SHAPE) return {};
    const all = await google(`${DRIVE}/files/${file.id}?alt=media`);
    const got = new Set((Array.isArray(all.todos) ? all.todos : []).map((t) => t && t.id)); // 끝냈거나 지운 것도 소크가 받은 것이다
    return { ...pick(all, today), got, file: file.id, modified: file.modifiedTime, pickedOn: today };
  }

  /** 소크가 만들어 둔 inbox 폴더 */
  async function findInbox() {
    const root = data.file && (await google(`${DRIVE}/files/${data.file}?fields=parents`)).parents?.[0];
    return (root && (await find(`name = 'inbox' and mimeType = 'application/vnd.google-apps.folder' and '${root}' in parents`)))?.id;
  }

  /** 할 일 하나를 더한다. @returns {{ error?: string, date?: string }} */
  async function add(text, day) {
    const today = toDate(new Date());
    const line = data.token && data.inbox && parseLine(text, /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= today ? day : today, today);
    if (!line) return { error: '할 일을 적어 주세요.' };
    const key = JSON.stringify(line);
    if (!lastTry || lastTry.key !== key) lastTry = { key, id: crypto.randomUUID() };
    const { id } = lastTry;
    const mine = turn;
    const part = (body) => `--${id}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(body)}\r\n`;
    try {
      await google(UPLOAD, {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${id}` },
        body: part({ name: `todo-${id}.json`, parents: [data.inbox], mimeType: 'application/json' }) + part({ id, title: line.title, dueDate: line.due }) + `--${id}--`,
      });
    } catch (err) {
      if (mine !== turn) return {};
      if (err instanceof Lost) drop(true);
      else if (err.status === 404) { store({ ...data, inbox: undefined }); onChange(); }
      return { error: '보내지 못했습니다. 인터넷 연결을 확인해 주세요.' };
    }
    if (mine !== turn) return {};
    lastTry = null;
    store({ ...data, pending: [...(data.pending || []), { id, title: line.title, due: line.due, updatedAt: Date.now() }] });
    onChange();
    return { date: line.due };
  }

  async function readEvents(ids, today) {
    const list = ((await google(`${CALENDAR}/users/me/calendarList?minAccessRole=reader`)).items || []).map((c) => ({ id: c.id, color: c.backgroundColor, primary: !!c.primary }));
    const chosen = list.filter((c) => (ids.length ? ids.includes(c.id) : c.primary));
    const [y, m, d] = today.split('-').map(Number);
    const query = new URLSearchParams({ timeMin: new Date(y, m - 1, d).toISOString(), timeMax: new Date(y, m - 1, d + AHEAD).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '250' });
    const events = await Promise.all(chosen.map(async (c) => ((await google(`${CALENDAR}/calendars/${encodeURIComponent(c.id)}/events?${query}`)).items || []).filter((e) => e.status !== 'cancelled').map((e) => toEvent(c, e))));
    return events.flat();
  }

  async function update() {
    const mine = turn;
    const today = toDate(new Date());
    failed = false;
    try {
      if (!data.account) {
        const account = (await google(`${DRIVE}/about?fields=user(emailAddress)`)).user?.emailAddress || '';
        if (mine !== turn) return;
        store({ ...data, account });
      }
      const { got, ...file } = await readFile(today);
      if (mine !== turn) return;
      if (file.file) { store({ ...data, ...file, pending: (data.pending || []).filter((t) => !got.has(t.id)) }); onChange(); }
      if (!data.inbox) {
        const inbox = await findInbox();
        if (mine !== turn) return;
        store({ ...data, inbox });
      }
      const events = await readEvents(data.calendarIds || [], today);
      if (mine !== turn) return;
      store({ ...data, events, syncedAt: Date.now() });
    } catch (err) {
      if (mine !== turn) return;
      if (err instanceof Lost) drop(true);
      else failed = true;
      console.warn('[socrates] 받지 못했습니다:', err.message || '연결 끊김');
    }
  }

  function refresh(force = false) {
    if (!data.token || (!force && Date.now() - triedAt < FRESH_MS)) return job || Promise.resolve();
    if (!job) {
      triedAt = Date.now();
      const mine = update().finally(() => {
        if (job === mine) job = null;
        onChange();
      });
      job = mine;
    }
    return job;
  }

  /** 받아 둔 것을 지운다. 저절로 끊긴 때에는 소크 주소를 남겨 다시 잇기 쉽게 한다 */
  function drop(lost) {
    turn++;
    access = null;
    job = null;
    store(lost ? { home: data.home, lost } : {});
    onChange();
  }

  function stopWaiting() {
    if (!waiting) return;
    clearTimeout(waiting.timer);
    waiting.server.close();
    waiting = null;
  }

  /** @returns 오류 문구. 잘 시작했으면 '' */
  async function connect(input) {
    const home = cleanHome(input || data.home);
    if (!home) return '소크 주소를 확인해 주세요.';
    try {
      await server(home, {});
      return '소크 주소가 아닙니다.';
    } catch (err) {
      if (!(err instanceof Lost)) return err.status || err instanceof SyntaxError ? '소크 주소가 아닙니다.' : '소크에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.';
    }
    stopWaiting();
    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const listener = http.createServer(async (req, res) => {
      const code = /^\/\?code=([^&]+)$/.exec(req.url)?.[1];
      const send = (status, message) => res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', Connection: 'close' }).end(reply(message));
      if (!code) return send(404, '');
      try {
        const { token } = await server(home, { code: decodeURIComponent(code), verifier });
        if (!waiting || waiting.server !== listener) return send(410, '펫에서 다시 연결해 주세요.');
        send(200, '펫에 연결했습니다. 이 창은 닫아도 됩니다.');
        stopWaiting();
        turn++;
        access = null;
        job = null;
        store({ home, token });
        refresh(true);
        onConnected();
      } catch (_) {
        send(400, '연결하지 못했습니다. 펫에서 다시 연결해 주세요.');
      }
    });
    try {
      await new Promise((ok, no) => listener.once('error', no).listen(0, '127.0.0.1', ok));
    } catch (_) {
      return '연결을 시작하지 못했습니다.';
    }
    waiting = { server: listener, timer: setTimeout(() => { stopWaiting(); onChange(); }, WAIT_MS) };
    if (home !== data.home) store({ home });
    openExternal(`${home}/api/auth/widget?challenge=${challenge}&pet=${listener.address().port}`);
    onChange();
    return '';
  }

  /** 화면에 보일 것 */
  function view() {
    if (!data.token) return { connected: false, home: data.home || '', lost: !!data.lost, waiting: !!waiting };
    const today = toDate(new Date());
    return {
      connected: true,
      loading: !!job && !data.syncedAt,
      stale: failed && data.syncedAt ? new Date(data.syncedAt).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '',
      failed: failed && !data.syncedAt,
      canAdd: !!data.inbox,
      shelf: shelf(data.folders || [], data.links || []),
      agenda: agenda(data.events || [], [...(data.todos || []), ...(data.pending || [])], data.marks || {}, today),
    };
  }

  return {
    connect,
    refresh,
    add,
    view,
    disconnect: () => { stopWaiting(); drop(false); },
    account: () => (data.token ? data.account || '' : null),
    /** 지금 알릴 일정 [{ id, time, title, hidden, left }] */
    alerts: (now = new Date()) => {
      if (!data.token) return [];
      const minutes = now.getHours() * 60 + now.getMinutes();
      return dueAlerts(data.events || [], data.periods || [], toDate(now), minutes);
    },
    /** 구글 시트 주소만 돌려준다 */
    sheetUrl: (id) => {
      const link = (data.links || []).find((l) => l.id === id);
      return link && /^https:\/\/docs\.google\.com\/spreadsheets\//.test(link.url) ? link.url : '';
    },
    stop: stopWaiting,
  };
}

module.exports = { createSocrates, cleanHome };
