'use strict';

/** 팝업 창(위쪽 줄 + 시트 목록·일정·글꼴 화면). 클로드 화면은 본체가 그 아래에 덮어 그린다. */
(() => {
  const api = window.claudePet;
  const $ = (id) => document.getElementById(id);
  const progress = $('progress');
  const toast = $('toast');

  const tabs = { project: $('tabProject'), duet: $('tabDuet') };
  const panels = { sheets: $('tabSheets'), schedule: $('tabSchedule') };
  const listPanel = $('listPanel');
  const list = $('list');

  let state = null;
  let fontsShown = false;
  let toastTimer = null;

  function showError(message) {
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add('hidden'), 3500);
  }

  function apply(next) {
    if (!next) return;
    state = next;
    document.documentElement.dataset.theme = state.theme;
    const shown = state.panel in panels ? state.panel : state.chat;
    for (const [name, tab] of Object.entries({ ...tabs, ...panels })) {
      tab.classList.toggle('accent', shown === name);
      tab.setAttribute('aria-pressed', String(shown === name));
    }
    if (state.loading) toast.classList.add('hidden'); // 다시 불러오면 앞선 오류 알림을 치운다
    progress.classList.toggle('hidden', state.panel ? !(state.socrates && state.socrates.loading) : !state.loading);
    fontPanel.classList.toggle('hidden', state.panel !== 'fonts');
    if ((state.panel === 'fonts') !== fontsShown) {
      fontsShown = !fontsShown;
      if (fontsShown) loadFonts();
    }
    listPanel.classList.toggle('hidden', !state.socrates);
    if (state.socrates) renderList();
    renderFont();
  }

  // ---- 시트 목록 · 일정 ----
  const el = (tag, cls, ...children) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    node.append(...children);
    return node;
  };
  const SHEET_ICON = $('tabSheets').querySelector('svg');
  let listKey = '';
  let top = localStorage.getItem('sheets:top'); // 마지막에 본 맨 위 폴더

  function renderList() {
    const s = state.socrates;
    const key = JSON.stringify([state.panel, s, top]);
    if (key === listKey) return; // 그대로면 다시 그리지 않는다(보던 자리가 움직이지 않게)
    const moved = !listKey.startsWith(`["${state.panel}"`);
    listKey = key;
    $('connect').classList.toggle('hidden', s.connected);
    $('home').classList.toggle('hidden', !!s.home);
    $('btnConnect').textContent = s.lost ? '소크 다시 연결' : '소크 연결';
    $('connectNote').classList.toggle('hidden', !s.waiting);
    $('stale').textContent = s.failed ? '받지 못했습니다. 인터넷 연결을 확인해 주세요.' : s.stale ? `${s.stale}에 받은 것입니다.` : '';
    $('stale').classList.toggle('hidden', !$('stale').textContent);
    list.replaceChildren(...(!s.connected ? [] : state.panel === 'sheets' ? sheetCards(s.shelf) : agendaDays(s.agenda)));
    if (moved) listPanel.scrollTop = 0;
  }

  /** 소크의 구글 시트 탭: 맨 위 폴더를 고르면 그 안의 폴더가 카드로, 시트가 줄로 보인다 */
  function sheetCards(shelf) {
    const now = shelf.find((f) => f.id === top) || shelf[0];
    if (!now) return state.socrates.loading || state.socrates.failed ? [] : [el('p', 'note', '시트가 없습니다.')];
    const chips = shelf.map((f) => {
      const chip = el('button', 'chip' + (f === now ? ' on' : ''), f.name);
      chip.addEventListener('click', () => {
        top = f.id;
        localStorage.setItem('sheets:top', top);
        renderList();
      });
      return chip;
    });
    const cards = now.folders.map((folder) => el('section', 'card', el('h2', '', folder.name), ...folder.sheets.map((sheet) => {
      const row = el('button', 'sheet', SHEET_ICON.cloneNode(true), el('span', '', sheet.title));
      row.addEventListener('click', () => api.openSheet(sheet.id));
      return row;
    })));
    return [el('div', 'chips', ...chips), ...cards];
  }

  const todoRow = (title, note) => el('div', 'row', el('span', 'box'), el('span', 'text', title), ...(note ? [el('span', 'time', note)] : []));
  const block = (name, sub, rows) => el('section', 'day', el('h2', '', name, ...(sub ? [el('span', '', sub)] : [])), ...rows);

  function agendaDays({ days, late, rest }) {
    if (state.socrates.loading || state.socrates.failed) return [];
    const events = days.map((day) => {
      const rows = day.events.map((e) => {
        const bar = el('span', 'bar');
        bar.style.background = e.color;
        return el('div', 'row', bar, ...(e.time ? [el('span', 'time', e.time)] : []), el('span', 'text', e.title));
      });
      rows.push(...day.todos.map((t) => todoRow(t)));
      return block(day.name, day.sub, rows.length ? rows : [el('div', 'row', el('span', 'time', '일정 없음'))]);
    });
    return [
      ...(late.length ? [block('지난 할 일', '', late.map((t) => todoRow(t.title, t.note)))] : []),
      ...events,
      ...(rest.length ? [block('할 일', '', rest.map((t) => todoRow(t.title, t.note)))] : []),
    ];
  }

  $('connect').addEventListener('submit', async (event) => {
    event.preventDefault();
    toast.classList.add('hidden');
    $('btnConnect').disabled = true;
    const error = await api.connectSocrates($('home').value).finally(() => { $('btnConnect').disabled = false; });
    if (error) showError(error);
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
  for (const [name, tab] of Object.entries(panels)) tab.addEventListener('click', async () => apply(await api.showPanel(name)));
  $('btnMore').addEventListener('click', () => api.openMenu());
  $('btnHide').addEventListener('click', () => api.hidePopup());
  // Esc 는 어디서든 대화 화면으로. 이미 대화 화면이면 글 쓰는 곳으로 초점만 돌아간다.
  window.addEventListener('keydown', async (event) => {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    apply(await api.showPanel(''));
  });

  api.onStateChanged(apply);
  api.onError(showError);
  api.getState().then(apply);
})();
