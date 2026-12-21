// Chuyển trang và giao diện sáng/tối (tách riêng để các trang dùng mà không phụ thuộc main.js).

import { state } from './store.js';

/** Chuyển tới trang, ví dụ go('tu-vung/hoc/P1'). Nếu đang ở đúng trang thì vẽ lại trang đó. */
export function go(path) {
  const target = '#/' + path.replace(/^#?\/?/, '');
  if (location.hash === target) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = target;
}

export function applyTheme() {
  const t = state.settings.theme;
  const dark = t === 'dark' || (t === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
