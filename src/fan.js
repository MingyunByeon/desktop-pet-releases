'use strict';

/** 펼치는 단추 화면. 본체가 열고 닫으라고 알려 주면 그대로 그리고, 고른 것을 본체에 알린다. */
(() => {
  const api = window.claudePet;
  const fan = document.getElementById('fan');
  const items = [...fan.querySelectorAll('.item')];

  api.onFan((message) => {
    if (!message.open) {
      fan.classList.remove('open');
      if (document.activeElement) document.activeElement.blur();
      return;
    }
    items.forEach((el, i) => {
      const s = message.spots.find((spot) => spot.id === el.id);
      for (const [name, v] of [['--x', s.x + 'px'], ['--y', s.y + 'px'], ['--d', i * 0.025 + 's']]) el.style.setProperty(name, v);
    });
    void fan.offsetWidth; // 새 자리에서 출발하게 한 번 확정한다
    fan.classList.add('open');
  });

  for (const el of items) {
    el.addEventListener('click', (event) => {
      event.stopPropagation();
      api.fanPick(el.id);
    });
  }
  document.addEventListener('click', () => api.fanClose()); // 단추가 아닌 곳
  window.addEventListener('keydown', (event) => { if (event.key === 'Escape') api.fanClose(); });
  window.addEventListener('contextmenu', (event) => { event.preventDefault(); api.fanClose(); });
})();
