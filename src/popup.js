'use strict';

/** 팝업 창(위쪽 줄 + 글꼴 화면). 클로드 화면은 본체가 그 아래에 덮어 그린다. */
(() => {
  const api = window.claudePet;
  const $ = (id) => document.getElementById(id);
  const progress = $('progress');
  const toast = $('toast');

  const tabs = { project: $('tabProject'), duet: $('tabDuet') };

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
    for (const [chat, tab] of Object.entries(tabs)) {
      tab.classList.toggle('accent', state.chat === chat);
      tab.setAttribute('aria-pressed', String(state.chat === chat));
    }
    if (state.loading) toast.classList.add('hidden'); // 다시 불러오면 앞선 오류 알림을 치운다
    progress.classList.toggle('hidden', !state.loading || state.fontsOpen);
    fontPanel.classList.toggle('hidden', !state.fontsOpen);
    if (state.fontsOpen !== fontsShown) {
      fontsShown = state.fontsOpen;
      if (fontsShown) loadFonts();
    }
    renderFont();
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
  $('btnFontClose').addEventListener('click', async () => apply(await api.closeFonts()));
  fontSearch.addEventListener('input', renderFont);
  window.addEventListener('focus', () => fontsShown && !fontSearch.value && loadFonts()); // 글꼴을 새로 설치하고 돌아온 경우

  for (const [chat, tab] of Object.entries(tabs)) tab.addEventListener('click', async () => apply(await api.showChat(chat)));
  $('btnMore').addEventListener('click', () => api.openMenu());
  $('btnHide').addEventListener('click', () => api.hidePopup());
  // Esc 는 어디서든 대화 화면으로. 이미 대화 화면이면 글 쓰는 곳으로 초점만 돌아간다.
  window.addEventListener('keydown', async (event) => {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    apply(await api.closeFonts());
  });

  api.onStateChanged(apply);
  api.onError(showError);
  api.getState().then(apply);
})();
