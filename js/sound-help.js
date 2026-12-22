// Trợ giúp âm thanh: báo khi máy không phát được tiếng, hướng dẫn khắc phục,
// và nhắc mở bằng Chrome khi app đang chạy bên trong Zalo, Messenger, Facebook…

import { h, icon, modal, toast, copyText } from './util.js';
import { onSpeechProblem, speak, stopSpeaking, ttsSupported, hasRecording, sampleRecording } from './speech.js';

/** Tên ứng dụng nếu trang đang mở trong trình duyệt nhúng của một ứng dụng khác, ngược lại null. */
export function inAppBrowser(ua = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  if (/Zalo/i.test(ua)) return 'Zalo';
  if (/FBAN|FBAV|FB_IAB|Messenger/i.test(ua)) return 'Facebook/Messenger';
  if (/Instagram/i.test(ua)) return 'Instagram';
  if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) return 'TikTok';
  if (/\bLine\//i.test(ua)) return 'Line';
  if (/Android/i.test(ua) && /;\s*wv\)/i.test(ua)) return 'ứng dụng khác';
  return null;
}

/** Đường dẫn mở trang hiện tại bằng Chrome (chỉ Android). */
function chromeIntentUrl() {
  const { host, pathname, search, hash } = location;
  return `intent://${host}${pathname}${search}${hash}#Intent;scheme=https;package=com.android.chrome;end`;
}

let bannerClosed = false;

/** Thanh nhắc ở đầu trang khi mở trong ứng dụng khác. Trả về null nếu không cần. */
export function inAppBanner() {
  const app = inAppBrowser();
  if (!app || bannerClosed) return null;
  const isAndroid = /Android/i.test(navigator.userAgent);
  const bar = h('div', { class: 'banner warn inapp', role: 'note' },
    icon('warn'),
    h('div', { class: 'stack', style: 'gap:8px;flex:1' },
      h('span', {}, `App đang mở bên trong ${app}. Phần nghe vẫn chạy, nhưng micro (luyện nói) thường không dùng được và tiến độ lưu tách riêng với Chrome. Nên mở bằng Chrome.`),
      h('div', { class: 'row' },
        isAndroid ? h('a', { class: 'btn small primary', href: chromeIntentUrl() }, 'Mở bằng Chrome') : null,
        h('button', { class: 'btn small', type: 'button', onclick: async () => toast((await copyText(location.href.split('#')[0])) ? 'Đã sao chép địa chỉ. Dán vào Chrome để mở.' : 'Không sao chép được. Hãy chọn "Mở bằng trình duyệt" trong menu của ứng dụng.') }, icon('copy', 16), 'Sao chép địa chỉ'),
        h('button', { class: 'btn small', type: 'button', onclick: () => { bannerClosed = true; bar.remove(); } }, 'Để sau'))));
  return bar;
}

/** Nội dung hướng dẫn khắc phục khi máy không đọc được (dùng trong hộp thoại và Góc phụ huynh). */
export function soundHelp() {
  const app = inAppBrowser();
  return h('div', { class: 'stack small' },
    h('p', {}, 'Bài nghe, từ vựng và câu mẫu đã có bản thu sẵn nên nghe được trên mọi máy. Những câu chưa có bản thu (ví dụ từ em chạm trong bài đọc) dùng giọng đọc của máy. Nếu không nghe thấy gì:'),
    h('ol', { class: 'help-steps' },
      h('li', {}, 'Tăng âm lượng phương tiện (nút âm lượng ở cạnh máy khi đang phát), tắt chế độ im lặng, kiểm tra tai nghe Bluetooth.'),
      app ? h('li', {}, `App đang mở trong ${app}: hãy mở bằng Chrome.`) : null,
      h('li', {}, 'Android: Cài đặt → Quản lý chung (hoặc Hệ thống) → Ngôn ngữ → Chuyển văn bản thành giọng nói → chọn "Dịch vụ lời nói của Google" (Speech Services by Google), rồi tải giọng Tiếng Anh (Vương quốc Anh).'),
      h('li', {}, 'Nếu máy chưa có "Dịch vụ lời nói của Google": cài từ CH Play (tên: Speech Services by Google), rồi làm lại bước trên.'),
      h('li', {}, 'Tải lại trang rồi bấm Nghe một lần nữa.')));
}

/** Nút "Kiểm tra âm thanh" cho Góc phụ huynh. */
export function soundCheck() {
  const out = h('div', { class: 'small', role: 'status' });
  const run = async (tts) => {
    out.textContent = 'Đang phát thử…';
    const sample = tts ? 'This is the voice of this device.' : await sampleRecording();
    if (!sample) { out.replaceChildren(h('span', { style: 'color:var(--bad)' }, 'Chưa tải được danh mục bản thu. Kiểm tra mạng rồi thử lại.')); return; }
    const ok = await speak(sample, { tts });
    out.replaceChildren(ok
      ? h('span', { style: 'color:var(--ok)' }, tts ? 'Giọng đọc của máy chạy tốt.' : 'Bản thu sẵn phát tốt. Nếu không nghe thấy tiếng, hãy tăng âm lượng phương tiện.')
      : h('span', { style: 'color:var(--bad)' }, tts ? 'Giọng đọc của máy không phát được. Xem cách khắc phục bên dưới.' : 'Không phát được bản thu. Kiểm tra mạng và âm lượng rồi thử lại.'));
  };
  return h('div', { class: 'stack' },
    h('div', { class: 'row' },
      h('button', { class: 'btn small', type: 'button', onclick: () => run(false) }, icon('speaker', 16), 'Phát thử bản thu'),
      ttsSupported() ? h('button', { class: 'btn small', type: 'button', onclick: () => run(true) }, icon('speaker', 16), 'Phát thử giọng máy') : null,
      h('button', { class: 'btn small', type: 'button', onclick: stopSpeaking }, icon('stop', 14), 'Dừng')),
    out,
    h('details', { class: 'more' }, h('summary', {}, 'Cách khắc phục khi không nghe thấy'), soundHelp()));
}

let modalShown = false;

/** Đăng ký hiển thị trợ giúp khi phát âm thanh gặp sự cố. Gọi một lần lúc khởi động. */
export function initSoundHelp() {
  onSpeechProblem(async (p) => {
    if (p.kind === 'blocked') {
      toast('Trình duyệt chưa cho phát âm thanh. Em bấm nút Nghe thêm một lần nhé.', 'bad');
      return;
    }
    if (modalShown) {
      toast('Máy chưa đọc được câu này. Xem Góc phụ huynh → Kiểm tra âm thanh.', 'bad');
      return;
    }
    modalShown = true;
    modal('Không nghe thấy tiếng?', soundHelp());
  });
  // Tải trước danh mục bản thu để lần bấm Nghe đầu tiên phát ngay.
  hasRecording('').catch(() => {});
}
