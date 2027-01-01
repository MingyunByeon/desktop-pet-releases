'use strict';

/**
 * Claude 프로젝트 주소/ID 파싱 등 Electron에 의존하지 않는 순수 도우미 함수 모음.
 * 단위 테스트(scripts/verify.js)에서 그대로 불러 쓸 수 있도록 electron 을 require 하지 않는다.
 */

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const CLAUDE_HOST_RE = /(^|\.)claude\.ai$/i;
// 프로젝트 경로의 마지막 조각(실제 Claude 프로젝트 ID). UUID가 아닌 새 형식도 받아들일 수 있게 넉넉히 둔다.
const ID_TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;
const PROJECT_PATH_RE = /^\/project\/([^/]+)/i;

function projectUrl(id) {
  return `https://claude.ai/project/${id}`;
}

/** 문자열을 URL로 해석. 프로토콜이 없어도 claude.ai 로 시작하면 https:// 를 붙여 본다. */
function toUrl(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    try {
      return new URL(trimmed);
    } catch (_) {
      return null;
    }
  }
  if (/^(www\.)?claude\.ai(\/|$)/i.test(trimmed)) {
    try {
      return new URL('https://' + trimmed);
    } catch (_) {
      return null;
    }
  }
  return null;
}

/** 32자리 하이픈 없는 16진수도 UUID 형식으로 정규화 */
function normalizeUuidToken(token) {
  const hex = String(token).replace(/^\{|\}$/g, '');
  if (/^[0-9a-f]{32}$/i.test(hex)) {
    const h = hex.toLowerCase();
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  return null;
}

/**
 * 주소(또는 UUID 문자열)에서 Claude 프로젝트 ID를 뽑아낸다. 없으면 null.
 * 예: "https://claude.ai/project/1b2c.../" → "1b2c..."
 *     "https://claude.ai/project/1b2c.../chat/xyz" → "1b2c..."
 */
function extractProjectIdFromUrl(input) {
  if (typeof input !== 'string') return null;
  const raw = input.trim();
  if (!raw) return null;

  const url = toUrl(raw);
  if (url) {
    if (!CLAUDE_HOST_RE.test(url.hostname)) return null;
    const m = url.pathname.match(PROJECT_PATH_RE);
    if (!m) return null;
    let seg = m[1];
    try {
      seg = decodeURIComponent(seg);
    } catch (_) {
      /* 그대로 사용 */
    }
    seg = seg.trim();
    const uuid = seg.match(UUID_RE);
    if (uuid) return uuid[0].toLowerCase();
    const hex = normalizeUuidToken(seg);
    if (hex) return hex;
    return ID_TOKEN_RE.test(seg) ? seg : null;
  }

  // URL이 아니라면 UUID 문자열 자체일 수도 있다.
  const uuid = raw.match(UUID_RE);
  if (uuid) return uuid[0].toLowerCase();
  return normalizeUuidToken(raw);
}

/**
 * 사용자가 입력한 "프로젝트 URL 또는 UUID"를 검증한다.
 * @returns {{id: string, url: string} | {error: string}}
 */
function parseProjectInput(input) {
  const raw = String(input == null ? '' : input).trim();
  if (!raw) return { error: '프로젝트 URL 또는 UUID를 입력해 주세요.' };

  const url = toUrl(raw);
  if (url) {
    if (!CLAUDE_HOST_RE.test(url.hostname)) {
      return { error: 'claude.ai 프로젝트 주소만 추가할 수 있어요. (예: https://claude.ai/project/…)' };
    }
    const id = extractProjectIdFromUrl(url.toString());
    if (!id) {
      return { error: '주소에서 프로젝트 ID를 찾지 못했어요. https://claude.ai/project/{UUID} 전체 주소를 붙여 넣어 주세요.' };
    }
    return { id, url: projectUrl(id) };
  }

  const uuid = raw.match(UUID_RE);
  if (uuid) {
    const id = uuid[0].toLowerCase();
    return { id, url: projectUrl(id) };
  }
  const hex = normalizeUuidToken(raw);
  if (hex) return { id: hex, url: projectUrl(hex) };

  return { error: 'claude.ai 프로젝트 주소(https://claude.ai/project/…) 또는 UUID를 입력해 주세요.' };
}

/** Claude 페이지 제목에서 프로젝트 이름으로 쓸 만한 부분만 남긴다. */
function cleanProjectTitle(rawTitle) {
  if (typeof rawTitle !== 'string') return '';
  let t = rawTitle.replace(/\s+/g, ' ').trim();
  t = t.replace(/\s*[-–—|·:]\s*Claude(\s+AI)?\s*$/i, '').trim();
  if (/^(claude|claude ai|new chat|new project|projects|anthropic)$/i.test(t)) return '';
  return t.slice(0, 80);
}

/** 현재 주소가 해당 프로젝트의 화면인지 */
function isSameProjectUrl(url, id) {
  if (!id) return false;
  const cur = extractProjectIdFromUrl(url);
  return !!cur && cur.toLowerCase() === String(id).toLowerCase();
}

module.exports = {
  UUID_RE,
  projectUrl,
  normalizeUuidToken,
  extractProjectIdFromUrl,
  parseProjectInput,
  cleanProjectTitle,
  isSameProjectUrl,
};
