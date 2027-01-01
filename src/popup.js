'use strict';

/** 팝업 창(이름과 고르는 줄 + 시트 목록·일정·글꼴 화면). 클로드 화면은 본체가 그 아래에 덮어 그린다. */
(() => {
  const api = window.claudePet;
  const $ = (id) => document.getElementById(id);
  const progress = $('progress');
  const toast = $('toast');

  const tabs = { project: $('tabProject'), duet: $('tabDuet') };
  const NAMES = { sheets: '시트', schedule: '일정', fonts: '글꼴' };
  const year = $('year');
  const listPick = $('listPick');
  const listPanel = $('listPanel');
  const list = $('list');

  let state = null;
  let fontsShown = false;
  let toastTimer = null;

  function showToast(message, note = false) {
    toast.textContent = message;
    toast.classList.toggle('calm', note);
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add('hidden'), 3500);
  }

  function apply(next) {
    if (!next) return;
    state = next;
    document.documentElement.dataset.theme = state.theme;
    document.documentElement.toggleAttribute('data-list', !!state.socrates);
    $('title').textContent = NAMES[state.panel] || 'Claude';
    for (const [name, tab] of Object.entries(tabs)) tab.setAttribute('aria-pressed', String(state.chat === name));
    $('chatPick').classList.toggle('hidden', !!state.panel);
    $('fontPick').classList.toggle('hidden', state.panel !== 'fonts');
    $('btnFontClose').classList.toggle('hidden', state.panel !== 'fonts');
    if (state.loading) toast.classList.add('hidden'); // 다시 불러오면 앞선 오류 알림을 치운다
    progress.classList.toggle('hidden', state.panel ? !(state.socrates && state.socrates.loading) : !state.loading);
    fontPanel.classList.toggle('hidden', state.panel !== 'fonts');
    if ((state.panel === 'fonts') !== fontsShown) {
      fontsShown = !fontsShown;
      if (fontsShown) loadFonts();
    }
    listPanel.classList.toggle('hidden', !state.socrates);
    $('add').classList.toggle('hidden', !(state.panel === 'schedule' && state.socrates && state.socrates.canAdd));
    if (state.panel !== 'schedule') { day = ''; allDues = false; } // 일정은 열 때마다 오늘부터
    if (state.socrates) renderList();
    else for (const node of [listPick, year]) node.classList.add('hidden');
    renderFont();
  }

  // ---- 시트 목록 · 일정 ----
  const el = (tag, cls, ...children) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    node.append(...children);
    return node;
  };
  const note = (text) => el('div', 'row none', text);
  const GO = (() => {
    const box = document.createElement('div');
    box.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 16L16 8M9.5 8H16v6.5"/></svg>';
    return box.firstChild;
  })();
  let listKey = '';
  let top = localStorage.getItem('sheets:top'); // 마지막에 본 맨 위 폴더와 폴더
  let folder = localStorage.getItem('sheets:folder');
  let day = '';
  let allDues = false;
  const DUES = 5; // 마감은 이만큼 먼저 보인다

  function renderList() {
    const s = state.socrates;
    const key = JSON.stringify([state.panel, s, top, folder, day, allDues]);
    if (key === listKey) return; // 그대로면 다시 그리지 않는다(보던 자리가 움직이지 않게)
    const moved = !listKey.startsWith(`["${state.panel}"`);
    listKey = key;
    $('connect').classList.toggle('hidden', s.connected);
    $('home').classList.toggle('hidden', !!s.home);
    $('btnConnect').textContent = s.lost ? '소크 다시 연결' : '소크 연결';
    $('connectNote').classList.toggle('hidden', !s.waiting);
    $('stale').textContent = s.failed ? '받지 못했습니다. 인터넷 연결을 확인해 주세요.' : s.stale ? `${s.stale}에 받은 것입니다.` : '';
    $('stale').classList.toggle('hidden', !$('stale').textContent);
    const empty = { years: [], picks: [], rows: [] };
    const now = !s.connected || s.loading || s.failed ? empty : state.panel === 'sheets' ? sheetList(s.shelf) : dayList(s.agenda);
    year.replaceChildren(...now.years.map((y) => new Option(y.name, y.id, false, y.on)));
    year.disabled = now.years.length < 2;
    year.classList.toggle('hidden', !now.years.length);
    renderPicks(now.picks, moved);
    list.replaceChildren(...now.rows);
    if (moved) listPanel.scrollTop = 0;
  }

  /** 고르는 줄. 고르면 아래에 그것만 나온다 */
  function renderPicks(picks, moved) {
    const left = listPick.scrollLeft;
    const held = listPick.contains(document.activeElement);
    listPick.replaceChildren(...picks.map((p) => {
      const button = el('button', p.cls || '', ...p.face);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(p.on));
      button.addEventListener('click', () => { p.pick(); renderList(); listPanel.scrollTop = 0; });
      return button;
    }));
    listPick.classList.toggle('hidden', !picks.length);
    listPick.scrollLeft = moved ? 0 : left;
    const on = listPick.querySelector('[aria-pressed=true]');
    if (!on) return;
    if (held) on.focus({ preventScroll: true });
    on.scrollIntoView({ inline: moved ? 'nearest' : 'center', block: 'nearest', behavior: held && !still.matches ? 'smooth' : 'instant' });
  }
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  listPick.addEventListener('wheel', (event) => { listPick.scrollLeft += event.deltaY; }, { passive: true }); // 세로 휠로도 넘긴다

  /** 소크의 구글 시트 탭: 이름 옆에서 맨 위 폴더를, 줄에서 그 안의 폴더를 고른다 */
  function sheetList(shelf) {
    const now = shelf.find((f) => f.id === top) || shelf[0];
    if (!now) return { years: [], picks: [], rows: [note('시트 없음')] };
    const open = now.folders.find((f) => f.id === folder) || now.folders[0];
    const rows = (open ? open.sheets : []).map((sheet) => {
      const row = el('button', 'row sheet', el('span', 'text', sheet.title), GO.cloneNode(true));
      row.type = 'button';
      row.addEventListener('click', () => api.openSheet(sheet.id));
      return row;
    });
    return {
      years: shelf.map((f) => ({ id: f.id, name: f.name, on: f === now })),
      picks: now.folders.map((f) => ({ face: [f.name], on: f === open, pick: () => keep('folder', f.id) })),
      rows: rows.length ? rows : [note('시트 없음')],
    };
  }
  function keep(name, id) {
    if (name === 'top') top = id;
    else folder = id;
    localStorage.setItem('sheets:' + name, id);
  }
  year.addEventListener('change', () => { keep('top', year.value); renderList(); });

  /** 마감 모음: 오늘을 볼 때 맨 위에. 남은 날, 제목, 날짜 */
  function dueRows(dues) {
    if (!dues.length) return [];
    const shown = allDues || dues.length <= DUES + 1 ? dues : dues.slice(0, DUES);
    const rows = shown.map((d) => el('div', 'row due', el('b', '', d.left), el('span', 'text', d.title), el('span', 'more', d.date)));
    if (shown.length < dues.length) {
      const more = el('button', 'row due plus', el('b', '', `+${dues.length - shown.length}`));
      more.type = 'button';
      more.title = '마감 더 보기';
      more.addEventListener('click', () => { allDues = true; renderList(); });
      rows.push(more);
    }
    return [el('div', 'dues', ...rows)];
  }

  /** 오늘부터 두 주. 날짜를 고르면 그날의 일정과 할 일만 나온다 */
  function dayList({ days, dues }) {
    const open = days.find((d) => d.date === day) || days[0];
    const [, month, date] = open.date.split('-').map(Number);
    $('addLine').placeholder = `${open === days[0] ? '오늘' : `${month}/${date}`} 할 일`;
    const rows = open.items.map((item) => {
      const dot = el('span', item.color ? 'dot' : 'dot todo');
      if (item.color) dot.style.background = item.color;
      return el('div', 'row', dot, el('span', 'text', item.title), ...(item.note ? [el('span', 'more', item.note)] : []));
    });
    return {
      years: [],
      picks: days.map((d) => ({ cls: 'day' + (d.items.length ? ' has' : ''), face: [el('small', '', d.name), d.num, el('i')], on: d === open, pick: () => { day = d.date; } })),
      rows: [...(open === days[0] ? dueRows(dues) : []), ...(rows.length ? rows : [note('일정 없음')])],
    };
  }

  // 한 줄로 적으면 고른 날짜의 할 일로 더한다. 맨 앞에 날짜를 적으면 그날로
  $('add').addEventListener('submit', async (event) => {
    event.preventDefault();
    const line = $('addLine');
    if (line.readOnly || !line.value.trim()) return;
    toast.classList.add('hidden');
    line.readOnly = true;
    const done = await api.addTodo(line.value, day).finally(() => { line.readOnly = false; });
    if (done.error) return showToast(done.error);
    line.value = '';
    day = done.date || day;
    renderList();
  });

  $('connect').addEventListener('submit', async (event) => {
    event.preventDefault();
    toast.classList.add('hidden');
    $('btnConnect').disabled = true;
    const error = await api.connectSocrates($('home').value).finally(() => { $('btnConnect').disabled = false; });
    if (error) showToast(error);
  });

  // ---- 글꼴 ----
  const fontPanel = $('fontPanel');
  const fontList = $('fontList');
  const fontSearch = $('fontSearch');
  const SCALES = [80, 90, 100, 110, 120, 130, 140, 150];
  // 윈도우가 영어 이름으로 알려 주는 글꼴은 한글 이름으로 보여 준다
  const KOREAN = [
    [/malgun ?gothic/i, '맑은 고딕'], [/^batang$/i, '바탕'], [/^gulim$/i, '굴림'], [/^dotum$/i, '돋움'], [/^gungsuh$/i, '궁서'],
    [/gangwon.*sa+e+um/i, '강원교육새음체'], [/gangwon.*hyeonok/i, '강원교육현옥샘체'], [/gangwon.*(power|teunteun)/i, '강원교육튼튼체'],
    [/gangwon.*(all|modu)/i, '강원교육모두체'], [/nanum ?pen/i, '나눔손글씨 펜'], [/nanum ?brush/i, '나눔손글씨 붓'],
    [/^nanum ?gothic$/i, '나눔고딕'], [/^nanum ?myeongjo$/i, '나눔명조'], [/^nanum ?square$/i, '나눔스퀘어'],
  ];
  let fonts = [];
  let fontKey = '';

  const label = (family) => (KOREAN.find(([re]) => re.test(family)) || [0, family])[1];
  const squash = (t) => t.toLowerCase().replace(/\s/g, '');

  async function loadFonts() {
    fontSearch.value = '';
    const korean = (t) => /[가-힣]/.test(t);
    fonts = (await api.listFonts())
      .filter((f) => !f.startsWith('@'))
      .map((family) => ({ family, name: label(family) }))
      .sort((a, b) => korean(b.name) - korean(a.name) || a.name.localeCompare(b.name, 'ko'));
    fontKey = '';
    renderFont();
    const now = fontList.querySelector('.selected');
    if (now) now.scrollIntoView({ block: 'center' });
  }

  function renderFont() {
    const root = document.documentElement.style;
    if (state.font) root.setProperty('--chat-font', `"${state.font}", 'Malgun Gothic', sans-serif`);
    else root.removeProperty('--chat-font');
    root.setProperty('--scale', state.fontScale / 100);
    $('fontScale').textContent = state.fontScale + '%';
    if (!fontsShown) return;
    const q = squash(fontSearch.value);
    const key = JSON.stringify([q, state.font, fonts.length]);
    if (key === fontKey) return;
    fontKey = key;
    const shown = [{ family: '', name: '기본' }, ...fonts].filter((f) => squash(f.name + ' ' + f.family).includes(q));
    const top = fontList.scrollTop;
    fontList.replaceChildren(
      ...shown.map((f) => {
        const li = document.createElement('li');
        li.className = 'font-item' + (f.family === state.font ? ' selected' : '');
        const name = document.createElement('span');
        name.textContent = f.name;
        const sample = document.createElement('span');
        sample.textContent = '가나다';
        if (f.family) sample.style.fontFamily = `"${f.family}"`;
        li.append(name, sample);
        li.addEventListener('click', async () => apply(await api.setFont({ font: f.family })));
        return li;
      })
    );
    fontList.scrollTop = top;
  }
  const step = async (d) => {
    const next = SCALES[SCALES.indexOf(state.fontScale) + d];
    if (next) apply(await api.setFont({ scale: next }));
  };
  $('btnSmaller').addEventListener('click', () => step(-1));
  $('btnBigger').addEventListener('click', () => step(1));
  $('btnFontClose').addEventListener('click', async () => apply(await api.showPanel('')));
  fontSearch.addEventListener('input', renderFont);
  window.addEventListener('focus', () => fontsShown && !fontSearch.value && loadFonts()); // 글꼴을 새로 설치하고 돌아온 경우

  for (const [chat, tab] of Object.entries(tabs)) tab.addEventListener('click', async () => apply(await api.showChat(chat)));
  $('header').addEventListener('contextmenu', (event) => { event.preventDefault(); api.openMenu(); });
  $('btnHide').addEventListener('click', () => api.hidePopup());
  // Esc 는 어디서든 클로드 첫 화면으로, 첫 화면이면 창을 닫는다 (main.js pressEscape)
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    api.escape();
  });

  api.onStateChanged(apply);
  api.onError((message) => showToast(message));
  api.onNote((message) => showToast(message, true));
  api.getState().then(apply);
})();
