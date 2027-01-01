'use strict';

/**
 * 채팅창 디자인. claude.ai 화면 위에 겉모습(CSS)만 덧입힌다.
 *
 *  - 페이지에 스크립트를 넣거나 내용을 읽지 않는다.
 *  - 클로드가 화면 이름표(data-…, aria-label)를 바꾸면 해당 줄만 조용히 풀리고 원래 모습이 나온다.
 *    그래서 배치를 옮기거나 요소를 숨기는 규칙은 두지 않는다.
 *  - 어두운 화면을 쓰는 계정에는 적용하지 않는다(글자가 안 보이는 일을 막는다).
 */

const ROOT = 'html:not([data-mode="dark"]):not(.dark):not(.darkTheme)';

const S = {
  header: ['[data-testid="chat-header"]', '[data-cds-part="toolbar-ground"]'],
  sidebar: ['aside[aria-label="Sidebar"]', 'nav[aria-label="Sidebar"]', '.dframe-sidebar'],
  // 말풍선 바깥 상자만 칠한다. 안쪽 글 상자(user-message)까지 칠하면 말풍선이 두 겹으로 보인다.
  user: ['.cds-message-bubble', '[data-user-message-bubble="true"]'],
  userText: ['[data-testid="user-message"]'],
  answer: ['.font-claude-response:not(.font-claude-response *)'],
  input: ['[data-testid="chat-input"]'],
  composer: ['[data-cds="ChatComposer"] .bg-surface-3:not(.bg-surface-3 *)', '[data-cds="ChatComposer"] [data-cds-part="composer-card"]'],
};
const rule = (list, body) => `${list.map((s) => `${ROOT} ${s}`).join(',\n')} { ${body} }`;

// --bg-* 에는 "색상 채도 밝기" 세 값만 적는다
function buildCss(t) {
  return [
    `${ROOT} {
      --cds-page-bg: ${t.page} !important;
      --bg-100: ${t.pageHsl} !important;
      --bg-200: ${t.sideHsl} !important;
      --cds-radius-composer: ${t.composerRadius}px !important;
      --cds-shadow-composer: none !important;
    }`,
    `${ROOT}, ${ROOT} * { scrollbar-width: thin; scrollbar-color: rgba(110, 125, 145, .35) transparent; }`,
    // 말풍선 이름표가 바뀌어도 색은 남도록 클로드가 쓰는 색 이름도 함께 바꾼다
    `${ROOT}, ${ROOT} [data-cds="UserMessage"] { --cds-bg-user-message: ${t.user} !important; --cds-bg-user-message-personal: ${t.user} !important; }`,
    `${ROOT} body { background-color: ${t.page} !important; }`,
    rule(S.header, `background: ${t.page} !important; box-shadow: none !important;`),
    rule(S.sidebar, `background: ${t.side} !important;`),
    rule(S.user, `background: ${t.user} !important; color: ${t.userText} !important; border: 0 !important; border-radius: ${t.userRadius} !important;`),
    rule(S.userText, `color: ${t.userText} !important;`),
    t.answer ? rule(S.answer, t.answer) : '',
    rule(S.composer, `background: ${t.composer} !important;`),
  ].join('\n');
}

const BASE_FONT = "Pretendard, 'Malgun Gothic', '맑은 고딕', 'Apple SD Gothic Neo', 'Noto Sans CJK KR', sans-serif";
const CODE_FONT = "D2Coding, Consolas, 'Noto Sans Mono CJK KR', monospace";
const FONT_SCALES = [80, 90, 100, 110, 120, 130, 140, 150];

/** PC 에 설치된 글꼴 이름만 CSS 에 넣는다 */
function cleanFont(name) {
  return typeof name === 'string' ? name.replace(/[\u0000-\u001f"\\<>{};]/g, '').trim().slice(0, 100) : '';
}
/** 대화 글자의 글꼴과 크기. 코드는 고정폭을 지킨다. */
function fontCss(theme, font, scale) {
  if (theme === 'none' && !font && scale === 100) return '';
  const box = [...S.answer, ...S.userText, ...S.input];
  const parts = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, td, th, strong, em, a, .font-claude-response-body';
  const family = `${font ? `"${font}", ` : ''}${BASE_FONT}`;
  return [
    theme === 'none' && !font ? '' : `:is(${box.join(', ')}), :is(${box.join(', ')}) :is(${parts}) { font-family: ${family} !important; }`,
    `:is(${box.join(', ')}) :is(pre, pre *, code, kbd) { font-family: ${CODE_FONT} !important; }`,
    scale === 100 ? '' : `:is(${box.join(', ')}) { zoom: ${scale / 100} !important; }`,
  ].join('\n');
}

const THEMES = {
  white: {
    label: '하양',
    page: '#ffffff', pageHsl: '0 0% 100%', side: '#f7f8fa', sideHsl: '220 23% 97%',
    user: '#e8f3ff', userText: '#1f2a37', userRadius: '18px 18px 4px 18px',
    composer: '#f4f6f8', composerRadius: 20,
  },
  talk: {
    label: '메신저',
    page: '#e9eff5', pageHsl: '210 38% 94%', side: '#f4f7fa', sideHsl: '210 38% 97%',
    user: '#cfe3fb', userText: '#1b2b40', userRadius: '18px 4px 18px 18px',
    answer: 'background: #ffffff !important; border-radius: 4px 18px 18px 18px !important; padding: 12px 15px !important; box-shadow: 0 1px 2px rgba(30, 50, 80, .07) !important;',
    composer: '#ffffff', composerRadius: 24,
  },
  mint: {
    label: '민트',
    page: '#fbfaf6', pageHsl: '48 38% 97%', side: '#f1f8f4', sideHsl: '146 33% 96%',
    user: '#d9f2e8', userText: '#1c3b34', userRadius: '20px',
    composer: '#ffffff', composerRadius: 26,
  },
};
const DEFAULT_THEME = 'white';

/** 'none' 은 클로드 원래 화면 */
function isTheme(id) {
  return id === 'none' || Object.prototype.hasOwnProperty.call(THEMES, id);
}
function themeCss(id) {
  return THEMES[id] ? buildCss(THEMES[id]) : '';
}
function themePage(id) {
  return THEMES[id] ? THEMES[id].page : '#ffffff';
}
const themeMenu = [...Object.entries(THEMES).map(([id, t]) => ({ id, label: t.label })), { id: 'none', label: '클로드 원래 화면' }];

module.exports = { FONT_SCALES, cleanFont, fontCss, DEFAULT_THEME, isTheme, themeCss, themePage, themeMenu };
