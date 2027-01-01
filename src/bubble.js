'use strict';

/** 일정 알림 말풍선. 이름이나 사정이 드러날 수 있는 제목은 누르기 전에는 시각만 보인다. */
(() => {
  const api = window.claudePet;
  const list = document.getElementById('list');
  const shown = new Set(); // 눌러서 펼친 제목
  let alerts = [];

  const el = (tag, cls, ...children) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    node.append(...children);
    return node;
  };
  const button = (cls, label, onClick, ...children) => {
    const node = el('button', cls, ...children);
    node.type = 'button';
    if (label) node.setAttribute('aria-label', label);
    node.addEventListener('click', onClick);
    return node;
  };
  const cross = () => {
    const box = document.createElement('div');
    box.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
    return box.firstChild;
  };

  function render() {
    list.replaceChildren(...alerts.map((a) => {
      const closed = a.hidden && !shown.has(a.id);
      const open = button('open', '', () => {
        if (!closed) return api.alertOpen(a.id);
        shown.add(a.id);
        render();
      }, el('span', '', el('b', '', a.time), closed ? '일정' : a.title), el('small', '', `${a.left}분 뒤${closed ? ' · 눌러서 보기' : ''}`));
      return el('div', 'row', open, button('close', '닫기', () => api.alertClose(a.id), cross()));
    }));
  }

  api.onAlerts((next) => {
    alerts = next;
    render();
  });
})();
