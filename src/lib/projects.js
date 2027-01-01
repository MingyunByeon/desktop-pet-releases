'use strict';

const ID_RE = /^\/project\/([A-Za-z0-9_-]{16,64})(\/|$)/;

/** claude.ai 프로젝트 화면의 주소에서 프로젝트 ID 를 뽑는다. 프로젝트 화면이 아니면 null */
function projectIdFromUrl(input) {
  try {
    const url = new URL(input);
    const m = url.hostname === 'claude.ai' && url.pathname.match(ID_RE);
    return m ? m[1] : null;
  } catch (_) {
    return null;
  }
}

module.exports = { projectIdFromUrl };
