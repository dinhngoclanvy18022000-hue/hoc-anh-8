// Bản đồ 12 unit: unit nào đã có nội dung, tiến độ từng unit, huy hiệu.

import { h, icon, pct } from '../util.js';
import { state } from '../store.js';
import { getManifest } from '../content.js';

export async function render(main) {
  const page = h('div', { class: 'page' });
  main.appendChild(page);
  const m = getManifest();
  page.append(h('header', { class: 'page-head' }, h('span', { class: 'sub' }, m.book), h('h1', {}, 'Bản đồ unit')));
  for (const sem of [1, 2]) {
    page.appendChild(h('h2', {}, `Học kỳ ${sem}`));
    page.appendChild(h('div', { class: 'grid' }, m.units.filter((u) => u.semester === sem).map((u) => {
      const prog = state.units[u.unit];
      const done = prog ? prog.sessionsDone.length : 0;
      const badge = state.profile.badges.includes(`U${u.unit}`);
      const current = u.unit === state.settings.currentUnit;
      return h('div', { class: `tile${current ? ' card primary' : ''}`, style: u.folder ? '' : 'opacity:0.7' },
        h('div', { class: 'row between' }, h('strong', {}, `Unit ${u.unit}`), badge ? h('span', { class: 'tag-ok' }, icon('star', 14), 'Huy hiệu') : current ? h('span', { class: 'tag-info' }, 'Đang học') : !u.folder ? h('span', { class: 'tag-warn' }, 'Sắp có') : null),
        h('span', { lang: 'en', class: 'strong' }, u.title),
        h('span', { class: 'small muted' }, u.title_vi),
        u.folder ? h('div', { class: 'bar' }, h('span', { style: `width:${pct(done, 10)}%` })) : null,
        u.folder ? h('span', { class: 'tiny muted' }, `${done}/10 buổi${prog && prog.test ? ` · kiểm tra ${String(prog.test.ten).replace('.', ',')}/10` : ''}`) : h('span', { class: 'tiny muted' }, u.unit < state.settings.currentUnit ? 'Ôn qua bài chẩn đoán và đề học kỳ' : 'Sẽ có trước khi lớp học tới unit này'));
    })));
  }
}
