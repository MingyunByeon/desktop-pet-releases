'use strict';

/**
 * 클로드가 답하는 중인지 안다. 흘려 보내는 답이 오가는지만 보고 내용은 읽지 않는다.
 * 답을 달라고 보낼 때부터 기다리는 것으로 보고, 흘려 보내는 답이 아니었으면 조용히 거둔다.
 * tell 에는 'busy'(답하는 중), 'done'(다 됨), 'idle'(멈추거나 금세 끝남)이 간다.
 * 돌려주는 busy(화면 id)는 그 화면에서 답하는 중인지, onStart(화면 id)는 답이 시작될 때마다 부른다.
 */
const MAX_MS = 10 * 60 * 1000; // 끝난 소식을 놓쳐도 계속 기다리지 않게
const STREAM = /text\/event-stream|ndjson|jsonl|application\/(connect|grpc)/i;
const SITES = ['https://claude.ai/*', 'https://*.claude.ai/*', 'https://*.anthropic.com/*'];
const SHORT_MS = 1200; // 이보다 금세 끝난 답에는 알리지 않는다

function watchAnswers(session, tell, urls = SITES, onStart = () => {}) {
  const started = new Map(); // 요청 id → { at: 시작한 때, page: 화면 id }
  let timer = null;

  const start = ({ id, webContentsId }) => {
    if (!started.size) tell('busy');
    if (!started.has(id)) started.set(id, { at: Date.now(), page: webContentsId });
    clearTimeout(timer);
    timer = setTimeout(() => { started.clear(); tell('idle'); }, MAX_MS);
  };
  const end = (id, ok) => {
    if (!started.has(id)) return;
    const took = Date.now() - started.get(id).at;
    started.delete(id);
    if (started.size) return;
    clearTimeout(timer);
    tell(ok && took > SHORT_MS ? 'done' : 'idle');
  };

  const header = (headers, want) => String((Object.entries(headers || {}).find(([name]) => name.toLowerCase() === want) || [])[1] || '');
  session.webRequest.onSendHeaders({ urls }, (details) => {
    if (details.method === 'POST' && /text\/event-stream/i.test(header(details.requestHeaders, 'accept'))) start(details);
  });
  session.webRequest.onHeadersReceived({ urls }, (details, callback) => {
    callback({});
    if (details.method !== 'POST') return;
    if (details.statusCode === 200 && STREAM.test(header(details.responseHeaders, 'content-type'))) {
      start(details);
      onStart(details.webContentsId);
    } else end(details.id, false);
  });
  session.webRequest.onCompleted({ urls }, (details) => end(details.id, true));
  session.webRequest.onErrorOccurred({ urls }, (details) => end(details.id, false));
  // 어느 화면인지 모르는 요청은 모든 화면의 것으로 본다
  return { busy: (page) => [...started.values()].some((s) => s.page === undefined || s.page === page) };
}

module.exports = { watchAnswers };
