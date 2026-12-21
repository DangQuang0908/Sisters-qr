// ===== Hàm dùng chung =====

export const TABLES = [
  { floor: 'Tầng trệt', ids: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8'] },
  { floor: 'Quầy bar', ids: ['B1', 'B2', 'B3'] },
  { floor: 'Lầu 1', ids: ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8'] },
];
export const ALL_TABLES = TABLES.flatMap((f) => f.ids);
export const floorOf = (id) => (TABLES.find((f) => f.ids.includes(id)) || {}).floor || '';

export const DEFAULT_SETTINGS = {
  name: 'Sisters Tavern & Pizzeria',
  address: '',
  phone: '',
  lat: null,
  lng: null,
  pin: '1234',
  kitchenPin: '1111',
  pickupPizzaDiscount: 10, // % giảm tổng tiền pizza khi tới lấy
  maxShipKm: 5,
  pos365Enabled: false,
};

export const TYPE_LABEL = { dine: 'Ăn tại quán', ship: 'Giao hàng', pickup: 'Tới lấy' };
export const STATUS_LABEL = {
  new: 'Chờ bếp nhận', cooking: 'Đang làm', ready: 'Xong món', completed: 'Hoàn tất', cancelled: 'Đã huỷ',
};

export const fmt = (n) => Math.round(n || 0).toLocaleString('vi-VN') + 'đ';
export const fmtK = (n) => (Math.round(n / 100) / 10).toString().replace('.', ',') + 'K';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ----- Phí ship theo bảng của quán -----
export const DIST_BANDS = [
  { id: 'near', label: 'Dưới 1,5 km' },
  { id: 'mid', label: '1,5 – 3 km' },
  { id: 'far', label: '3 – 5 km' },
];
export function bandFromKm(km, max = 5) {
  if (km == null || isNaN(km)) return null;
  if (km < 1.5) return 'near';
  if (km <= 3) return 'mid';
  if (km <= max) return 'far';
  return 'out';
}
/** goods = tiền hàng (sau giảm giá). Trả về số tiền ship, hoặc null nếu chưa chọn / ngoài vùng. */
export function shipFee(goods, band) {
  if (band === 'near') return 0;
  const row = goods < 300000 ? 0 : goods < 400000 ? 1 : goods < 500000 ? 2 : goods < 700000 ? 3 : 4;
  if (band === 'mid') return [15, 10, 5, 0, 0][row] * 1000;
  if (band === 'far') return [20, 15, 10, 10, 0][row] * 1000;
  return null;
}

// ----- Tính tiền -----
export function unitPrice(item, sizeIdx, picks) {
  let p = item.sizes && item.sizes.length ? item.sizes[sizeIdx || 0].price : item.price || 0;
  (item.options || []).forEach((g) => {
    (picks?.[g.id] || []).forEach((ci) => { p += g.choices[ci]?.add || 0; });
  });
  return p;
}

export function calcTotals(lines, type, band, settings = DEFAULT_SETTINGS) {
  const subtotal = lines.reduce((s, l) => s + l.unit * l.qty, 0);
  const pizza = lines.filter((l) => l.cat === 'pizza').reduce((s, l) => s + l.unit * l.qty, 0);
  const pct = Number(settings.pickupPizzaDiscount ?? 10);
  const discount = type === 'pickup' ? Math.round((pizza * pct) / 100) : 0;
  const goods = subtotal - discount;
  const fee = type === 'ship' ? shipFee(goods, band) : 0;
  return { subtotal, pizza, discount, goods, fee, total: goods + (fee || 0) };
}

export function isLunchComboTime(d = new Date()) {
  const day = d.getDay(); // 0 = CN
  const h = d.getHours();
  return day >= 1 && day <= 5 && h >= 11 && h < 16;
}

export function haversineKm(a, b) {
  const R = 6371, toR = (x) => (x * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat), dLng = toR(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function timeAgo(ts) {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return 'mới đặt';
  if (m < 60) return m + ' phút';
  return Math.floor(m / 60) + 'g' + String(m % 60).padStart(2, '0');
}
export const clock = (ts) => new Date(ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
export const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };

// Tiếng "ting" báo đơn mới
let actx;
export function beep(times = 2) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < times; i++) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine'; o.frequency.value = i % 2 ? 1175 : 880;
      const t = actx.currentTime + i * 0.25;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.4, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.25);
    }
  } catch (e) { /* trình duyệt chặn âm thanh */ }
}
// Chuông to, dùng cho bếp khi có đơn chưa xác nhận
export function alarm() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.18, 0.36, 0.7, 0.88, 1.06].forEach((d, i) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'square'; o.frequency.value = i % 3 === 2 ? 1568 : i % 3 === 1 ? 1319 : 1047;
      const t = actx.currentTime + d;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.9, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.17);
    });
  } catch (e) {}
}
export const ETA_CHOICES = [5, 7, 10, 15, 20, 30];
/** Số phút còn lại tới giờ dự kiến (có thể âm nếu trễ) */
export const minsLeft = (o) => (o.etaAt ? Math.ceil((o.etaAt - Date.now()) / 60000) : null);

export function unlockAudio() {
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) {}
}

export function toast(msg, ms = 2400) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms);
}

export function lineText(l) {
  const bits = [];
  if (l.size) bits.push(l.size);
  if (l.options?.length) bits.push(...l.options);
  return bits.join(' · ');
}

export function billHTML(orders, settings, title) {
  const lines = orders.flatMap((o) => o.items);
  const sum = (f) => orders.reduce((s, o) => s + (o[f] || 0), 0);
  return `
  <div class="bill">
    <h2>${esc(settings.name)}</h2>
    ${settings.address ? `<p>${esc(settings.address)}</p>` : ''}
    ${settings.phone ? `<p>ĐT: ${esc(settings.phone)}</p>` : ''}
    <h3>${esc(title)}</h3>
    <p>${new Date().toLocaleString('vi-VN')}</p>
    <table>
      ${lines.map((l) => `<tr><td>${l.qty} × ${esc(l.name)}${lineText(l) ? `<br><small>${esc(lineText(l))}</small>` : ''}${l.note ? `<br><small>Ghi chú: ${esc(l.note)}</small>` : ''}</td><td class="r">${fmt(l.unit * l.qty)}</td></tr>`).join('')}
    </table>
    <table class="sum">
      <tr><td>Tạm tính</td><td class="r">${fmt(sum('subtotal'))}</td></tr>
      ${sum('discount') ? `<tr><td>Giảm ${settings.pickupPizzaDiscount}% pizza (tới lấy)</td><td class="r">−${fmt(sum('discount'))}</td></tr>` : ''}
      ${sum('shipFee') ? `<tr><td>Phí ship</td><td class="r">${fmt(sum('shipFee'))}</td></tr>` : ''}
      <tr class="tot"><td>TỔNG</td><td class="r">${fmt(sum('total'))}</td></tr>
    </table>
    <p class="thanks">Cảm ơn quý khách! Hẹn gặp lại ❤</p>
  </div>`;
}
