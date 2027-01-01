'use strict';

/** 펼치는 단추 화면. 본체가 열고 닫으라고 알려 주면 그대로 그리고, 고른 것을 본체에 알린다. */
(() => {
  const api = window.claudePet;
  const fan = document.getElementById('fan');
  const items = [...fan.querySelectorAll('.item')];
  const main = items.filter((el) => !el.dataset.parent);
  const claude = document.getElementById('claude');

  function more(open) {
    fan.classList.toggle('more', open);
    claude.setAttribute('aria-expanded', String(open));
    for (const el of items) if (el.dataset.parent) el.tabIndex = open ? 0 : -1;
  }

  api.onFan((message) => {
    if (!message.open) {
      fan.classList.remove('open');
      more(false);
      if (document.activeElement) document.activeElement.blur();
      return;
    }
    const spots = Object.fromEntries(message.spots.map((s) => [s.id, s]));
    for (const el of items) {
      const s = spots[el.id];
      const p = spots[el.dataset.parent] || s;
      for (const [name, v] of [['--x', s.x], ['--y', s.y], ['--px', p.x], ['--py', p.y]]) el.style.setProperty(name, v + 'px');
    }
    main.forEach((el, i) => el.style.setProperty('--d', i * 0.025 + 's'));
    void fan.offsetWidth; // 새 자리에서 출발하게 한 번 확정한다
    fan.classList.add('open');
  });

  for (const el of items) {
    el.addEventListener('pointerenter', () => { if (!el.dataset.parent) more(el === claude); });
    el.addEventListener('click', (event) => {
      event.stopPropagation();
      if (el === claude) more(true);
      else api.fanPick(el.id);
    });
  }
  document.addEventListener('click', () => api.fanClose()); // 단추가 아닌 곳
  window.addEventListener('keydown', (event) => { if (event.key === 'Escape') api.fanClose(); });
  window.addEventListener('contextmenu', (event) => { event.preventDefault(); api.fanClose(); });
})();
