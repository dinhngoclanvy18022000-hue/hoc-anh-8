// Điểm khởi động app: nạp dữ liệu, vẽ khung (thanh điều hướng), và chuyển trang theo địa chỉ #/...

import { h, clear, icon, toast } from './util.js';
import { initStore, state, save, storageMode, flush, pruneRecordings } from './store.js';
import { loadBase, loadUnit, loadAllUnits, loadAllExams, unitInfo } from './content.js';
import { addMinutes, minutesToday } from './progress.js';
import { DAILY_MINUTES } from './config.js';
import { go, applyTheme } from './nav.js';
import { stopSpeaking } from './speech.js';
import { initSoundHelp, inAppBanner } from './sound-help.js';

import * as today from './views/today.js';
import * as session from './views/session.js';
import * as units from './views/units.js';
import * as vocab from './views/vocab.js';
import * as grammar from './views/grammar.js';
import * as reading from './views/reading.js';
import * as listening from './views/listening.js';
import * as speaking from './views/speaking.js';
import * as writing from './views/writing.js';
import * as progress from './views/progress.js';
import * as practice from './views/practice.js';
import * as exams from './views/exams.js';
import * as parent from './views/parent.js';
import * as hub from './views/hub.js';

// Bảng đường dẫn: phần đầu của #/... → trang và mục được tô đậm trên thanh điều hướng.
const ROUTES = {
  'hom-nay': { view: today, nav: 'hom-nay' },
  buoi: { view: session, nav: 'hom-nay' },
  'ban-do': { view: units, nav: 'ban-do' },
  'tu-vung': { view: vocab, nav: 'tu-vung' },
  'ngu-phap': { view: grammar, nav: 'ngu-phap' },
  doc: { view: reading, nav: 'doc' },
  nghe: { view: listening, nav: 'nghe' },
  noi: { view: speaking, nav: 'noi' },
  viet: { view: writing, nav: 'viet' },
  'so-loi': { view: progress, nav: 'so-loi' },
  'bai-cham': { view: progress, nav: 'so-loi' },
  luyen: { view: practice, nav: 'luyen' },
  'de-thi': { view: exams, nav: 'de-thi' },
  'phu-huynh': { view: parent, nav: 'phu-huynh' },
  'cac-phong': { view: hub, nav: 'cac-phong' },
  them: { view: hub, nav: 'them' },
};

const NAV = [
  ['hom-nay', 'Hôm nay', 'home'],
  ['ban-do', 'Bản đồ unit', 'map'],
  ['tu-vung', 'Từ vựng và gốc từ', 'card'],
  ['ngu-phap', 'Ngữ pháp', 'book'],
  ['doc', 'Phòng Đọc', 'doc'],
  ['nghe', 'Phòng Nghe', 'ear'],
  ['noi', 'Phòng Nói', 'mic'],
  ['viet', 'Phòng Viết', 'pen'],
  ['de-thi', 'Kiểm tra và đề thi', 'exam'],
  ['so-loi', 'Sổ lỗi và Tiến bộ', 'chart'],
  ['phu-huynh', 'Góc phụ huynh', 'lock'],
];

const BOTTOM = [
  ['hom-nay', 'Hôm nay', 'home'],
  ['tu-vung', 'Từ vựng', 'card'],
  ['cac-phong', 'Luyện', 'ear'],
  ['so-loi', 'Sổ lỗi', 'chart'],
  ['them', 'Thêm', 'more'],
];
const BOTTOM_GROUP = { 'ngu-phap': 'cac-phong', doc: 'cac-phong', nghe: 'cac-phong', noi: 'cac-phong', viet: 'cac-phong', luyen: 'cac-phong', 'de-thi': 'cac-phong', 'ban-do': 'them', 'phu-huynh': 'them' };

let mainEl;
let sideEl;
let bottomEl;


function renderShell() {
  const app = document.getElementById('app');
  clear(app);
  sideEl = h('nav', { class: 'sidenav', 'aria-label': 'Điều hướng chính' });
  mainEl = h('main', { class: 'main', id: 'main', tabindex: '-1' });
  bottomEl = h('nav', { class: 'bottombar', 'aria-label': 'Điều hướng nhanh' });
  app.append(sideEl, mainEl, bottomEl);
}

function renderNav(active) {
  const unitNo = state.settings.currentUnit;
  const info = unitInfo(unitNo);
  clear(sideEl);
  sideEl.append(
    h('a', { class: 'brand', href: '#/hom-nay' },
      h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, 'A8'),
      h('span', { class: 'stack', style: 'gap:0' }, h('span', { class: 'brand-name' }, 'Học Anh 8'), h('span', { class: 'brand-sub' }, 'Global Success'))),
    NAV.map(([key, label, ic]) => h('a', { class: 'navlink', href: `#/${key}`, 'aria-current': key === active ? 'page' : null }, icon(ic, 20, { width: 1.8 }), h('span', {}, label))),
    h('div', { class: 'nav-foot' }, `Lớp 8 · Đang học Unit ${unitNo}${info ? ' – ' + info.title : ''}`));
  clear(bottomEl);
  const bActive = BOTTOM_GROUP[active] || active;
  bottomEl.append(BOTTOM.map(([key, label, ic]) => h('a', { href: `#/${key}`, 'aria-current': key === bActive ? 'page' : null }, icon(ic, 22, { width: 1.8 }), label)));
}

let currentCleanup = null;

async function route() {
  const raw = location.hash.replace(/^#\/?/, '') || 'hom-nay';
  const parts = raw.split('/').map(decodeURIComponent);
  const r = ROUTES[parts[0]] || ROUTES['hom-nay'];
  if (typeof currentCleanup === 'function') { try { currentCleanup(); } catch { /* bỏ qua */ } }
  currentCleanup = null;
  stopSpeaking();
  renderNav(r.nav);
  clear(mainEl);
  window.scrollTo(0, 0);
  try {
    currentCleanup = await r.view.render(mainEl, parts.slice(1), { route: parts[0], go });
    const bar = inAppBanner();
    if (bar) (mainEl.querySelector('.page') || mainEl).prepend(bar);
  } catch (e) {
    console.error(e);
    mainEl.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'banner warn' }, icon('warn'), h('span', {}, 'Có lỗi khi mở trang này. Em thử tải lại trang nhé. Chi tiết: ' + (e.message || e)))));
  }
  mainEl.focus({ preventScroll: true });
}

// Đếm thời gian học thực sự: chỉ tính khi trang đang mở và em có thao tác trong 2 phút gần nhất.
function startActivityClock() {
  let last = Date.now();
  let warned = minutesToday() >= DAILY_MINUTES;
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, () => { last = Date.now(); }, { passive: true }));
  setInterval(() => {
    if (document.visibilityState === 'visible' && Date.now() - last < 120000) {
      addMinutes(0.5);
      if (!warned && minutesToday() >= DAILY_MINUTES) {
        warned = true;
        toast(`Em đã học đủ ${DAILY_MINUTES} phút hôm nay. Nghỉ ngơi một chút nhé!`, 'ok');
      }
    }
  }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
}

async function boot() {
  await initStore();
  applyTheme();
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
  try {
    await loadBase();
    if (!unitInfo(state.settings.currentUnit)?.folder) state.settings.currentUnit = 6;
    await loadUnit(state.settings.currentUnit);
  } catch (e) {
    document.getElementById('app').replaceChildren(h('div', { class: 'boot' }, 'Không tải được nội dung học. Hãy kiểm tra kết nối mạng rồi tải lại trang. (', String(e.message || e), ')'));
    return;
  }
  renderShell();
  initSoundHelp();
  window.addEventListener('hashchange', route);
  await route();
  if (storageMode() !== 'idb') {
    toast(storageMode() === 'local' ? 'Trình duyệt này lưu tiến độ ở chế độ đơn giản.' : 'Trình duyệt này không lưu được tiến độ. Hãy mở app bằng Chrome hoặc Edge.', 'bad');
  }
  startActivityClock();
  loadAllUnits().then(loadAllExams);
  pruneRecordings();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  save();
}

window.addEventListener('error', (e) => console.error('Lỗi:', e.message));
boot();

