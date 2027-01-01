'use strict';

/**
 * 클로드가 답하는 중인지 안다. 흘려 보내는 답(text/event-stream)이 오가는지만 보고 내용은 읽지 않는다.
 * tell 에는 'busy'(답하는 중), 'done'(다 됨), 'idle'(멈추거나 금세 끝남)이 간다.
 */
const MAX_MS = 10 * 60 * 1000; // 끝난 소식을 놓쳐도 계속 기다리지 않게
const SHORT_MS = 1200; // 이보다 금세 끝난 답에는 알리지 않는다

function watchAnswers(session, tell, urls = ['https://claude.ai/*']) {
  const started = new Map(); // 요청 id → 시작한 때
  let timer = null;

  const start = (id) => {
    if (!started.size) tell('busy');
    started.set(id, Date.now());
    clearTimeout(timer);
    timer = setTimeout(() => { started.clear(); tell('idle'); }, MAX_MS);
  };
  const end = (id, ok) => {
    if (!started.has(id)) return;
    const took = Date.now() - started.get(id);
    started.delete(id);
    if (started.size) return;
    clearTimeout(timer);
    tell(ok && took > SHORT_MS ? 'done' : 'idle');
  };

  session.webRequest.onHeadersReceived({ urls }, (details, callback) => {
    callback({});
    const type = Object.entries(details.responseHeaders || {}).find(([name]) => name.toLowerCase() === 'content-type');
    if (details.method === 'POST' && details.statusCode === 200 && type && String(type[1]).includes('text/event-stream')) start(details.id);
  });
  session.webRequest.onCompleted({ urls }, (details) => end(details.id, true));
  session.webRequest.onErrorOccurred({ urls }, (details) => end(details.id, false));
}

module.exports = { watchAnswers };
