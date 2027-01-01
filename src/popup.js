'use strict';

/** 팝업 창(위·아래 줄 + 관리 화면). 클로드 화면은 본체가 두 줄 사이에 덮어 그린다. */
(() => {
  const api = window.claudePet;
  const $ = (id) => document.getElementById(id);
  const select = $('projectSelect');
  const btnSave = $('btnSave');
  const progress = $('progress');
  const drawer = $('drawer');
  const list = $('projectList');
  const form = $('projectForm');
  const formName = $('formName');
  const formUrl = $('formUrl');
  const btnSubmit = $('btnSubmit');
  const toast = $('toast');

  const tabs = { project: $('tabProject'), duet: $('tabDuet') };

  let state = null;
  let editingId = null;
  let shownDrawer = '';
  let selectKey = '';
  let listKey = '';
  let toastTimer = null;

  function showError(message) {
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add('hidden'), 3500);
  }

  /** 본체의 답을 반영한다. 실패하면 이유를 보여 주고 false */
  function take(res) {
    if (!res) return false;
    if (res.state) apply(res.state);
    if (res.ok === false) {
      if (res.error) showError(res.error);
      return false;
    }
    return true;
  }

  function apply(next) {
    if (!next) return;
    state = next;
    document.documentElement.dataset.theme = state.theme;
    for (const [chat, tab] of Object.entries(tabs)) {
      tab.classList.toggle('accent', state.chat === chat);
      tab.setAttribute('aria-pressed', String(state.chat === chat));
    }
    $('footer').classList.toggle('hidden', state.chat !== 'project');
    renderSelect();
    const view = state.viewState || {};
    btnSave.classList.toggle('hidden', state.drawerOpen || !view.isProject || state.projects.some((p) => p.id === view.uuid));
    if (state.loading) toast.classList.add('hidden'); // 다시 불러오면 앞선 오류 알림을 치운다
    progress.classList.toggle('hidden', !state.loading || state.drawerOpen);
    const open = state.drawerOpen ? state.drawerMode : '';
    drawer.classList.toggle('hidden', open !== 'projects');
    fontPanel.classList.toggle('hidden', open !== 'fonts');
    if (open !== shownDrawer) {
      shownDrawer = open;
      if (open === 'projects') resetForm();
      if (open === 'fonts') loadFonts();
    }
    if (open === 'projects') renderList();
    renderFont();
  }

  function option(value, text) {
    const el = document.createElement('option');
    el.value = value;
    el.textContent = text;
    return el;
  }

  function renderSelect() {
    const value = state.selectedProjectId || '';
    const key = JSON.stringify(state.projects);
    if (key !== selectKey) {
      selectKey = key; // 목록이 그대로면 다시 그리지 않는다(펼친 목록이 닫히지 않게)
      const items = state.projects.map((p) => option(p.id, p.name));
      items.push(option('', '프로젝트 없이'), document.createElement('hr'), option('__manage__', '프로젝트 추가·관리'));
      select.replaceChildren(...items);
    }
    select.value = value;
  }

  function iconButton(cls, title, path, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon-btn ' + cls;
    b.title = title;
    b.setAttribute('aria-label', title);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', path);
    svg.append(p);
    b.append(svg);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return b;
  }

  function renderList() {
    const key = JSON.stringify([state.projects, state.selectedProjectId, editingId]);
    if (key === listKey) return;
    listKey = key;
    list.replaceChildren(
      ...state.projects.map((p) => {
        const li = document.createElement('li');
        li.className = 'project-item' + (p.id === state.selectedProjectId ? ' selected' : '') + (p.id === editingId ? ' editing' : '');
        const name = document.createElement('span');
        name.className = 'project-name';
        name.textContent = p.name;
        li.append(
          name,
          iconButton('edit', '고치기', 'M4 16l.8-3.4L13 4.4a1.4 1.4 0 0 1 2 0l.6.6a1.4 1.4 0 0 1 0 2L7.4 15.2 4 16z', () => startEdit(p)),
          iconButton('del', '목록에서 빼기', 'M5.5 5.5l9 9M14.5 5.5l-9 9', async () => {
            if (!window.confirm(`'${p.name}'을(를) 목록에서 뺄까요?`)) return;
            if (editingId === p.id) resetForm();
            take(await api.removeProject(p.id));
          })
        );
        li.addEventListener('click', async () => take(await api.selectProject(p.id)));
        return li;
      })
    );
  }

  function fillForm(name, url, label) {
    formName.value = name;
    formUrl.value = url;
    formUrl.classList.remove('bad');
    btnSubmit.textContent = label;
  }
  function resetForm() {
    editingId = null;
    const view = (state && state.viewState) || {};
    const isNew = view.isProject && !state.projects.some((p) => p.id === view.uuid);
    fillForm(isNew ? view.suggestedName : '', isNew ? view.url : '', '추가');
    if (shownDrawer === 'projects') renderList();
  }
  function startEdit(p) {
    editingId = p.id;
    fillForm(p.name, p.url, '저장');
    renderList();
    formName.focus();
    formName.select();
  }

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
    if (shownDrawer !== 'fonts') return;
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
  $('btnFontClose').addEventListener('click', async () => apply(await api.closeDrawer()));
  fontSearch.addEventListener('input', renderFont);
  window.addEventListener('focus', () => shownDrawer === 'fonts' && !fontSearch.value && loadFonts()); // 글꼴을 새로 설치하고 돌아온 경우

  select.addEventListener('change', async () => {
    if (select.value === '__manage__') {
      select.value = state.selectedProjectId || '';
      apply(await api.openDrawer());
    } else take(await api.selectProject(select.value));
  });
  btnSave.addEventListener('click', async () => {
    const view = state.viewState || {};
    take(await api.addProject({ name: view.suggestedName, urlOrId: view.url }));
  });
  for (const [chat, tab] of Object.entries(tabs)) tab.addEventListener('click', async () => apply(await api.showChat(chat)));
  $('btnMore').addEventListener('click', () => api.openMenu());
  $('btnHide').addEventListener('click', () => api.hidePopup());
  $('btnDrawerClose').addEventListener('click', async () => apply(await api.closeDrawer()));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = { name: formName.value.trim(), urlOrId: formUrl.value.trim() };
    const res = editingId ? await api.updateProject({ id: editingId, ...payload }) : await api.addProject(payload);
    if (take(res)) resetForm();
    else formUrl.classList.add('bad');
  });
  formUrl.addEventListener('input', () => formUrl.classList.remove('bad'));

  window.addEventListener('keydown', async (event) => {
    if (event.key !== 'Escape') return;
    if (editingId) resetForm();
    else if (state && state.drawerOpen) apply(await api.closeDrawer());
    else api.hidePopup();
  });

  api.onStateChanged(apply);
  api.onError(showError);
  api.getState().then(apply);
})();
