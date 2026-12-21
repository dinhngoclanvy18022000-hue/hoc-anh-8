// Trang gom các phòng (dùng trên điện thoại, nơi thanh dưới chỉ có 5 mục).

import { h, icon } from '../util.js';

const ROOMS = [
  ['ngu-phap', 'Ngữ pháp', 'book', 'Học theo 5 bước, kiểm tra từng chủ điểm'],
  ['doc', 'Phòng Đọc', 'doc', 'Bài đọc chạm-để-tra nghĩa'],
  ['nghe', 'Phòng Nghe', 'ear', 'Nghe, trả lời, chép chính tả'],
  ['noi', 'Phòng Nói', 'mic', 'Phát âm, đọc theo, nói 1 phút'],
  ['viet', 'Phòng Viết', 'pen', 'Viết câu, viết đoạn, nộp cho chị chấm'],
  ['de-thi', 'Kiểm tra và đề thi', 'exam', 'Kiểm tra cuối unit, đề ôn học kỳ'],
];
const MORE = [
  ['ban-do', 'Bản đồ unit', 'map', '12 unit của năm học'],
  ['luyen/on', 'Ôn đến hạn', 'replay', 'Từ vựng và câu làm sai'],
  ['tu-vung/goc', 'Bản đồ gốc từ', 'tree', 'Tiền tố, gốc, hậu tố'],
  ['phu-huynh', 'Góc phụ huynh', 'lock', 'Dành cho chị'],
];

export async function render(main, params, ctx) {
  const list = ctx.route === 'them' ? MORE : ROOMS;
  main.appendChild(h('div', { class: 'page' },
    h('h1', {}, ctx.route === 'them' ? 'Thêm' : 'Các phòng luyện'),
    h('div', { class: 'grid two' }, list.map(([href, title, ic, desc]) => h('a', { class: 'tile', href: `#/${href}`, style: 'text-decoration:none;color:inherit' },
      h('span', { style: 'color:var(--primary)' }, icon(ic, 26)), h('strong', {}, title), h('span', { class: 'small muted' }, desc))))));
}
