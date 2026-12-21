import { store } from './store.js';
import * as C from './common.js';

const $ = (s) => document.querySelector(s);
let orders = [];
let filter = 'all';
let sound = true;
let seen = null; // id đơn đã thấy (để báo đơn mới)

let kitchenPin = C.DEFAULT_SETTINGS.kitchenPin;
let started = false;
const saved = () => { try { return localStorage.getItem('st_kitchen_pin'); } catch (e) { return null; } };
$('#start').onclick = () => {
  const v = $('#kpin').value.trim();
  if (v !== String(kitchenPin) && saved() !== String(kitchenPin)) { C.toast('Sai mã PIN bếp'); $('#kpin').value = ''; return; }
  try { localStorage.setItem('st_kitchen_pin', String(kitchenPin)); } catch (e) {}
  C.unlockAudio(); keepAwake(); started = true; $('#gate').remove(); render();
};
$('#kpin').onkeydown = (e) => { if (e.key === 'Enter') $('#start').click(); };
store.watchSettings((s) => {
  kitchenPin = (s && s.kitchenPin) || C.DEFAULT_SETTINGS.kitchenPin;
  // máy đã nhập đúng PIN trước đây: chỉ cần bấm "Bắt đầu ca làm"
  const ok = saved() === String(kitchenPin);
  $('#kpin') && ($('#kpin').style.display = ok ? 'none' : 'block');
  if (!ok && started) location.reload(); // admin đổi PIN -> bắt nhập lại
});
$('#sound').onclick = () => { sound = !sound; $('#sound').textContent = '🔔 Âm thanh: ' + (sound ? 'bật' : 'tắt'); if (sound) C.beep(1); };
$('#fs').onclick = () => {
  const d = document, el = d.documentElement;
  if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  else if (el.requestFullscreen || el.webkitRequestFullscreen) (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
  else C.toast('iPad: bấm Chia sẻ → Thêm vào MH chính để mở toàn màn hình');
};
// Giữ màn hình bếp luôn sáng (iPad/Android không tự tắt màn hình)
let wake = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && document.visibilityState === 'visible') wake = await navigator.wakeLock.request('screen'); } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });
$('#kfilter').querySelectorAll('button').forEach((b) => b.onclick = () => {
  filter = b.dataset.f;
  $('#kfilter').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  render();
});

const who = (o) => o.type === 'dine' ? `Bàn ${o.table}` : o.type === 'ship' ? '🛵 Ship' : '🥡 Tới lấy';
const NEXT = {
  new: { to: 'cooking', label: 'Bắt đầu làm', cls: 'warn' },
  cooking: { to: 'ready', label: 'Xong món ✓', cls: 'ok' },
  ready: { to: 'completed', label: 'Đã mang ra / giao', cls: '' },
};

function actions(o) {
  if (o.status === 'new') {
    return `<div class="etaq">Nhận đơn – khoảng bao lâu xong?</div>
      <div class="etabtns">${C.ETA_CHOICES.map((m) => `<button class="btn warn" data-accept="${o.id}" data-m="${m}">${m}p</button>`).join('')}</div>`;
  }
  const nx = NEXT[o.status];
  return `<div class="act">
      ${o.status === 'cooking' ? `<button class="btn light sm" data-id="${o.id}" data-to="new" title="Trả về chờ nhận" style="flex:0 0 auto">↩</button>
        <button class="btn light sm" data-more="${o.id}" style="flex:0 0 auto">+5p</button>` : ''}
      <button class="btn ${nx.cls}" data-id="${o.id}" data-to="${nx.to}">${nx.label}</button>
    </div>`;
}

function card(o) {
  const mins = (Date.now() - o.createdAt) / 60000;
  const left = C.minsLeft(o);
  const late = o.status === 'cooking' ? left != null && left < 0 : o.status === 'new' && mins > 3;
  return `<div class="kcard ${late ? 'late' : ''}">
    <div class="kh"><span class="who">${C.esc(who(o))}</span><span class="pill ${o.type}">#${C.esc(o.code)}</span>
      <span class="age">⏱ ${C.timeAgo(o.createdAt)}</span></div>
    ${o.status === 'cooking' && left != null ? `<div class="etaline ${left < 0 ? 'over' : ''}">${left >= 0 ? `Còn ~${left} phút · xong lúc ${C.clock(o.etaAt)}` : `Trễ ${-left} phút so với hẹn`}</div>` : ''}
    ${o.type === 'pickup' && o.customer?.pickupTime ? `<div class="onote">Khách tới lấy lúc ${C.esc(o.customer.pickupTime)}</div>` : ''}
    ${o.note ? `<div class="onote">📝 ${C.esc(o.note)}</div>` : ''}
    <ul>${o.items.map((l) => `<li><b>${l.qty}×</b>${C.esc(l.name)}
      ${C.lineText(l) ? `<small>${C.esc(C.lineText(l))}</small>` : ''}
      ${l.note ? `<small class="kn">📝 ${C.esc(l.note)}</small>` : ''}</li>`).join('')}</ul>
    ${actions(o)}
  </div>`;
}

function render() {
  if (!started) { ['new', 'cooking', 'ready'].forEach((st) => { $('#c-' + st).innerHTML = ''; $('#n-' + st).textContent = '–'; }); return; }
  const active = orders.filter((o) => ['new', 'cooking', 'ready'].includes(o.status) && (filter === 'all' || o.type === filter))
    .sort((a, b) => a.createdAt - b.createdAt);
  for (const st of ['new', 'cooking', 'ready']) {
    const list = active.filter((o) => o.status === st);
    $('#n-' + st).textContent = list.length;
    $('#c-' + st).innerHTML = list.map(card).join('') || '<div class="kempty">Trống</div>';
  }
  document.querySelectorAll('[data-to]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    const patch = { status: b.dataset.to };
    if (b.dataset.to === 'ready') patch.readyAt = Date.now();
    if (b.dataset.to === 'new') { patch.etaAt = null; patch.etaMin = null; patch.acceptedAt = null; }
    await store.updateOrder(b.dataset.id, patch);
  });
  document.querySelectorAll('[data-accept]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    const m = +b.dataset.m, now = Date.now();
    await store.updateOrder(b.dataset.accept, { status: 'cooking', acceptedAt: now, etaMin: m, etaAt: now + m * 60000 });
  });
  document.querySelectorAll('[data-more]').forEach((b) => b.onclick = async () => {
    const o = orders.find((x) => x.id === b.dataset.more);
    const base = Math.max(o.etaAt || Date.now(), Date.now());
    await store.updateOrder(o.id, { etaAt: base + 5 * 60000, etaMin: (o.etaMin || 0) + 5 });
  });
}

// Chuông kêu lặp lại mỗi 4 giây cho tới khi bếp bấm nhận hết đơn mới
setInterval(() => {
  const waiting = orders.some((o) => o.status === 'new');
  document.body.classList.toggle('ringing', waiting);
  if (waiting && sound && !document.getElementById('gate')) C.alarm();
}, 4000);

store.watchOrders((list) => {
  orders = list;
  const ids = new Set(list.filter((o) => o.status === 'new').map((o) => o.id));
  if (seen) {
    const fresh = [...ids].filter((id) => !seen.has(id));
    if (fresh.length && sound) C.alarm();
    if (fresh.length) document.title = `(${fresh.length}) Đơn mới – Bếp`;
  }
  seen = new Set([...(seen || []), ...ids]);
  render();
});

const tick = () => { $('#clock').textContent = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }); };
tick();
setInterval(() => { tick(); render(); }, 20000);
window.addEventListener('focus', () => { document.title = 'Bếp – Sisters Tavern & Pizzeria'; });
