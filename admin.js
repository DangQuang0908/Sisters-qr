import { store, pushToPOS365, testPOS365 } from './store.js';
import { DEFAULT_MENU, CATEGORIES } from './menu-data.js';
import * as C from './common.js';
import { directionsUrl, parseLatLng, hasMapsKey } from './maps.js';

const $ = (s) => document.querySelector(s);
const S = {
  orders: [], calls: [], menu: DEFAULT_MENU, settings: { ...C.DEFAULT_SETTINGS },
  tab: 'tables', open: new Set(),
  f: { type: 'all', status: 'active', unpaid: false },
  draft: null, dirty: false,
};
let seenCalls = null, seenNew = null;

// ---------- Đăng nhập ----------
const isIn = () => { try { return sessionStorage.getItem('st_admin_ok') === '1'; } catch (e) { return window._adm; } };
function enter() {
  try { sessionStorage.setItem('st_admin_ok', '1'); } catch (e) { window._adm = true; }
  $('#gate').classList.add('hidden'); $('#app').classList.remove('hidden'); render();
}
$('#login').onclick = () => {
  C.unlockAudio();
  if ($('#pin').value === String(S.settings.pin || '1234')) enter();
  else { C.toast('Sai mã PIN'); $('#pin').value = ''; }
};
$('#pin').onkeydown = (e) => { if (e.key === 'Enter') $('#login').click(); };

// ---------- Điều hướng ----------
$('#nav').querySelectorAll('button').forEach((b) => b.onclick = async () => {
  if (S.tab === 'menu' && S.dirty && !(await ask('Thực đơn có thay đổi chưa lưu. Bỏ qua thay đổi?', 'Bỏ qua'))) return;
  S.tab = b.dataset.tab; S.dirty = false; S.draft = null;
  $('#nav').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  render();
});

function modeBadge() {
  return store.mode === 'firebase'
    ? '<span class="modebadge fb">● Firebase realtime</span>'
    : '<span class="modebadge" title="Dữ liệu chỉ lưu trên trình duyệt này">● Chế độ thử (chưa nối Firebase)</span>';
}

function render() {
  if (!isIn()) return;
  ({ tables: renderTables, orders: renderOrders, menu: renderMenu, qr: renderQR, stats: renderStats, settings: renderSettings })[S.tab]();
  updateDots();
}
// tab nào đang nhập liệu thì không vẽ lại khi dữ liệu đổi
const liveTabs = ['tables', 'orders', 'stats'];
const refresh = () => { if (liveTabs.includes(S.tab)) render(); else updateDots(); if ($('#tablemodal')) drawTableModal(); };

function updateDots() {
  const calls = S.calls.filter((c) => !c.done).length;
  const nw = S.orders.filter((o) => o.status === 'new').length;
  $('#dotCalls').textContent = calls; $('#dotCalls').classList.toggle('hidden', !calls);
  $('#dotNew').textContent = nw; $('#dotNew').classList.toggle('hidden', !nw);
}


// Hộp xác nhận trong trang (thay cho confirm())
function ask(msg, okText = 'Đồng ý') {
  return new Promise((res) => {
    const el = document.createElement('div');
    el.className = 'backdrop'; el.style.zIndex = 90;
    el.innerHTML = `<div class="sheet" style="max-width:400px"><p style="font-size:16px;margin:4px 0 16px">${C.esc(msg)}</p>
      <div class="toolbar" style="justify-content:flex-end;margin:0"><button class="btn ghost" data-a="0">Không</button><button class="btn" data-a="1">${C.esc(okText)}</button></div></div>`;
    document.body.appendChild(el);
    el.onclick = (e) => { const a = e.target.dataset?.a; if (a != null || e.target === el) { el.remove(); res(a === '1'); } };
  });
}


// ---------- POS365 ----------
async function sendPOS(ids) {
  if (!S.settings.pos365Enabled) return;
  let ok = 0; const errs = [];
  for (const id of ids) {
    const r = await pushToPOS365(id);
    if (r.ok) ok++; else errs.push(r.error || 'Lỗi không rõ');
  }
  if (errs.length) C.toast('POS365: ' + errs[0], 6000);
  else if (ok) C.toast(`Đã gửi ${ok} đơn sang POS365 ✓`);
}
function posBadge(o) {
  if (o.pos365?.id || o.pos365?.code) return `<span class="paid">POS365 ✓ ${C.esc(o.pos365.code || '')}</span>`;
  if (o.pos365?.error) return '<span class="unpaid" title="' + C.esc(o.pos365.error) + '">POS365 lỗi</span>';
  return '';
}

// ---------- Modal ----------
function openModal(html) {
  $('#modal').innerHTML = `<div class="backdrop"><div class="sheet">${html}</div></div>`;
  const bd = $('#modal .backdrop');
  bd.onclick = (e) => { if (e.target === bd) closeModal(); };
  bd.querySelectorAll('[data-close]').forEach((b) => b.onclick = closeModal);
  return bd;
}
function closeModal() { $('#modal').innerHTML = ''; }

function printHTML(html, cls = '') {
  const p = $('#print'); p.className = cls; p.innerHTML = html;
  setTimeout(() => window.print(), 50);
}

// ---------- Gọi nhân viên ----------
function callsHTML() {
  const list = S.calls.filter((c) => !c.done).sort((a, b) => a.createdAt - b.createdAt);
  if (!list.length) return '';
  return `<div class="calls">${list.map((c) => `<div class="call">
    <span style="font-size:22px">${c.kind === 'bill' ? '💳' : '🙋'}</span>
    <div><b>Bàn ${C.esc(c.table)}</b> <span class="muted">· ${C.floorOf(c.table)}</span><br>
    <span>${c.kind === 'bill' ? 'Yêu cầu thanh toán' : 'Gọi nhân viên'} · lúc ${C.clock(c.createdAt)}</span></div>
    <button class="btn sm ok" data-call="${c.id}">Đã xử lý</button></div>`).join('')}</div>`;
}
function bindCalls() {
  document.querySelectorAll('[data-call]').forEach((b) => b.onclick = () => store.updateCall(b.dataset.call, { done: true, doneAt: Date.now() }));
}

// ---------- Sơ đồ bàn ----------
const tableOrders = (id) => S.orders.filter((o) => o.type === 'dine' && o.table === id && !o.paid && o.status !== 'cancelled');
function renderTables() {
  const calling = new Set(S.calls.filter((c) => !c.done).map((c) => c.table));
  $('#content').innerHTML = `
    <h2 class="title">Sơ đồ bàn ${modeBadge()}</h2>
    ${callsHTML()}
    ${C.TABLES.map((f) => `<div class="floor"><h3>${f.floor}</h3><div class="tgrid">
      ${f.ids.map((id) => {
        const os = tableOrders(id);
        const amt = os.reduce((s, o) => s + o.total, 0);
        const pending = os.filter((o) => ['new', 'cooking'].includes(o.status)).length;
        return `<button class="tcell ${os.length ? 'busy' : ''} ${calling.has(id) ? 'calling' : ''}" data-t="${id}">
          <b>${id}</b>
          <div class="s">${os.length ? `${os.length} đơn${pending ? ` · ${pending} đang chờ bếp` : ' · đã lên đủ món'}` : 'Trống'}</div>
          ${os.length ? `<div class="amt">${C.fmt(amt)}</div>` : ''}
          ${calling.has(id) ? '<div class="s" style="color:var(--warn);font-weight:700">🔔 Đang gọi</div>' : ''}
        </button>`;
      }).join('')}
    </div></div>`).join('')}`;
  bindCalls();
  document.querySelectorAll('[data-t]').forEach((b) => b.onclick = () => openTable(b.dataset.t));
}

let modalTable = null;
function openTable(id) { modalTable = id; openModal('<div id="tablemodal"></div>'); drawTableModal(); }
function drawTableModal() {
  const id = modalTable, os = tableOrders(id);
  const total = os.reduce((s, o) => s + o.total, 0);
  $('#tablemodal').innerHTML = `
    <div class="head"><h2>Bàn ${id} <span class="muted" style="font-size:14px;font-family:var(--sans)">· ${C.floorOf(id)}</span></h2><button class="x" data-close>✕</button></div>
    ${os.length ? os.map((o) => `<div class="track">
      <div class="top"><b>#${C.esc(o.code)} · ${C.clock(o.createdAt)}</b><span class="st ${o.status}">${C.STATUS_LABEL[o.status]}</span></div>
      <div style="font-size:14px;margin-top:6px">${o.items.map((l) => `${l.qty} × ${C.esc(l.name)}${C.lineText(l) ? ` <span class="muted">(${C.esc(C.lineText(l))})</span>` : ''} — ${C.fmt(l.unit * l.qty)}`).join('<br>')}</div>
      ${o.note ? `<div class="muted" style="font-size:13px;margin-top:4px">📝 ${C.esc(o.note)}</div>` : ''}
    </div>`).join('') : '<p class="muted">Bàn đang trống.</p>'}
    <div class="summary"><div class="row tot"><span>Tổng bàn</span><span>${C.fmt(total)}</span></div></div>
    <div class="toolbar" style="margin-top:14px">
      <a class="btn ghost sm" href="index.html?ban=${id}" target="_blank">+ Gọi thêm món</a>
      ${os.length ? `<button class="btn ghost sm" id="tprint">🖨 In bill</button><button class="btn ok" id="tpay" style="margin-left:auto">✓ Đã thanh toán ${C.fmt(total)}</button>` : ''}
    </div>`;
  document.querySelectorAll('#modal [data-close]').forEach((b) => b.onclick = closeModal);
  $('#tprint') && ($('#tprint').onclick = () => printHTML(C.billHTML(os, S.settings, `Bàn ${id}`)));
  $('#tpay') && ($('#tpay').onclick = async () => {
    if (!(await ask(`Xác nhận bàn ${id} đã thanh toán ${C.fmt(total)}?`))) return;
    const now = Date.now();
    await Promise.all(os.map((o) => store.updateOrder(o.id, { paid: true, paidAt: now, status: o.status === 'cancelled' ? o.status : 'completed' })));
    S.calls.filter((c) => !c.done && c.table === id).forEach((c) => store.updateCall(c.id, { done: true, doneAt: now }));
    C.toast(`Bàn ${id} đã thanh toán`); closeModal();
    sendPOS(os.map((o) => o.id));
  });
}

// ---------- Đơn hàng ----------
function renderOrders() {
  const t0 = C.startOfToday();
  let list = S.orders.filter((o) => o.createdAt >= t0);
  if (S.f.type !== 'all') list = list.filter((o) => o.type === S.f.type);
  if (S.f.status === 'active') list = list.filter((o) => ['new', 'cooking', 'ready'].includes(o.status));
  else if (S.f.status !== 'all') list = list.filter((o) => o.status === S.f.status);
  if (S.f.unpaid) list = list.filter((o) => !o.paid && o.status !== 'cancelled');
  list.sort((a, b) => b.createdAt - a.createdAt);
  const sel = (k, opts) => `<select data-f="${k}">${opts.map(([v, l]) => `<option value="${v}" ${S.f[k] === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;

  $('#content').innerHTML = `
    <h2 class="title">Đơn hàng hôm nay ${modeBadge()}</h2>
    ${callsHTML()}
    <div class="toolbar">
      ${sel('type', [['all', 'Tất cả loại'], ['dine', 'Ăn tại quán'], ['ship', 'Giao hàng'], ['pickup', 'Tới lấy']])}
      ${sel('status', [['active', 'Đang xử lý'], ['all', 'Mọi trạng thái'], ['new', 'Mới'], ['cooking', 'Đang làm'], ['ready', 'Xong món'], ['completed', 'Hoàn tất'], ['cancelled', 'Đã huỷ']])}
      <label style="display:flex;gap:6px;align-items:center;font-size:14px"><input type="checkbox" id="unpaid" ${S.f.unpaid ? 'checked' : ''}> Chưa thanh toán</label>
      <span class="muted" style="margin-left:auto">${list.length} đơn</span>
    </div>
    <div class="olist">${list.map(orderRow).join('') || '<p class="muted">Không có đơn nào.</p>'}</div>`;
  bindCalls();
  document.querySelectorAll('[data-f]').forEach((s) => s.onchange = () => { S.f[s.dataset.f] = s.value; render(); });
  $('#unpaid').onchange = (e) => { S.f.unpaid = e.target.checked; render(); };
  document.querySelectorAll('.orow .oh').forEach((h) => h.onclick = () => {
    const id = h.parentElement.dataset.id; S.open.has(id) ? S.open.delete(id) : S.open.add(id); render();
  });
  document.querySelectorAll('[data-st]').forEach((s) => s.onchange = () => store.updateOrder(s.dataset.st, { status: s.value }));
  document.querySelectorAll('[data-pay]').forEach((b) => b.onclick = () => {
    const o = S.orders.find((x) => x.id === b.dataset.pay);
    store.updateOrder(o.id, { paid: !o.paid, paidAt: o.paid ? null : Date.now() }).then(() => { if (!o.paid) sendPOS([o.id]); });
  });
  document.querySelectorAll('[data-bill]').forEach((b) => b.onclick = () => {
    const o = S.orders.find((x) => x.id === b.dataset.bill);
    printHTML(C.billHTML([o], S.settings, `${C.TYPE_LABEL[o.type]}${o.table ? ' · Bàn ' + o.table : ''} · #${o.code}`));
  });
  document.querySelectorAll('[data-pos]').forEach((b) => b.onclick = async () => { b.disabled = true; b.textContent = 'Đang gửi…'; await sendPOS([b.dataset.pos]); });
  document.querySelectorAll('[data-cancel]').forEach((b) => b.onclick = async () => {
    if (await ask('Huỷ đơn này?', 'Huỷ đơn')) store.updateOrder(b.dataset.cancel, { status: 'cancelled' });
  });
}

function orderRow(o) {
  const open = S.open.has(o.id);
  const c = o.customer || {};
  return `<div class="orow" data-id="${o.id}">
    <div class="oh">
      <span class="code">#${C.esc(o.code)}</span>
      <span class="pill ${o.type}">${C.TYPE_LABEL[o.type]}${o.table ? ' · ' + o.table : ''}</span>
      <span class="st ${o.status}">${C.STATUS_LABEL[o.status]}</span>
      ${o.status === 'cooking' && o.etaAt ? `<span class="muted" style="font-size:13px">⏱ ${C.minsLeft(o) >= 0 ? 'còn ~' + C.minsLeft(o) + 'p' : 'trễ ' + -C.minsLeft(o) + 'p'}</span>` : ''}
      ${o.status !== 'cancelled' ? (o.paid ? '<span class="paid">✓ Đã thu</span>' : '<span class="unpaid">Chưa thu</span>') : ''}
      ${posBadge(o)}
      <span class="muted" style="font-size:13px">${C.clock(o.createdAt)}</span>
      <span class="amt">${C.fmt(o.total)}</span>
    </div>
    ${open ? `<div class="ob">
      ${o.type !== 'dine' ? `<div><b>${C.esc(c.name)}</b> · <a href="tel:${C.esc(c.phone)}">${C.esc(c.phone)}</a></div>` : ''}
      ${o.type === 'ship' ? `<div>📍 ${C.esc(c.address)} · ${c.km != null ? `${c.km} km${c.kmSource === 'road' ? ' đường đi' : c.kmSource === 'air' ? ' chim bay' : ''}` : C.esc(c.distance || '')}${c.routeMin ? ` · ~${c.routeMin} phút` : ''}
        <a class="btn sm ghost" style="margin-left:6px" href="${C.esc(directionsUrl(c.lat, c.lng, c.address))}" target="_blank" rel="noopener">🗺 Chỉ đường Google Maps</a></div>` : ''}
      ${o.type === 'pickup' && c.pickupTime ? `<div>🕒 Tới lấy lúc ${C.esc(c.pickupTime)}</div>` : ''}
      ${o.note ? `<div>📝 ${C.esc(o.note)}</div>` : ''}
      <ul>${o.items.map((l) => `<li>${l.qty} × ${C.esc(l.name)}${C.lineText(l) ? ` <span class="muted">(${C.esc(C.lineText(l))})</span>` : ''}${l.note ? ` <i>– ${C.esc(l.note)}</i>` : ''} — ${C.fmt(l.unit * l.qty)}</li>`).join('')}</ul>
      <div>Tạm tính ${C.fmt(o.subtotal)}${o.discount ? ` · Giảm pizza −${C.fmt(o.discount)}` : ''}${o.type === 'ship' ? ` · Ship ${o.shipFee ? C.fmt(o.shipFee) : 'miễn phí'}` : ''} · <b>Tổng ${C.fmt(o.total)}</b></div>
      <div class="toolbar" style="margin:10px 0 0">
        <select data-st="${o.id}" style="width:auto">${Object.entries(C.STATUS_LABEL).map(([v, l]) => `<option value="${v}" ${o.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        ${o.status !== 'cancelled' ? `<button class="btn sm ${o.paid ? 'ghost' : 'ok'}" data-pay="${o.id}">${o.paid ? 'Bỏ đánh dấu đã thu' : '✓ Đã thu tiền'}</button>` : ''}
        <button class="btn sm ghost" data-bill="${o.id}">🖨 In bill</button>
        ${S.settings.pos365Enabled && o.paid && !o.pos365?.id && !o.pos365?.code ? `<button class="btn sm" data-pos="${o.id}">↗ Gửi POS365</button>` : ''}
        ${o.pos365?.error ? `<div class="warnbox" style="width:100%;margin:6px 0 0">${C.esc(o.pos365.error)}</div>` : ''}
        ${o.status !== 'cancelled' ? `<button class="btn sm ghost" data-cancel="${o.id}" style="color:#a33;border-color:#a33">Huỷ đơn</button>` : ''}
      </div>
    </div>` : ''}
  </div>`;
}

// ---------- Thực đơn ----------
function renderMenu() {
  if (!S.draft) S.draft = JSON.parse(JSON.stringify(S.menu));
  const d = S.draft;
  const rows = CATEGORIES.map((c) => {
    const items = d.map((it, i) => ({ it, i })).filter((x) => x.it.cat === c.id);
    if (!items.length) return '';
    return `<tr class="cat"><td colspan="6">${c.label}</td></tr>` + items.map(({ it, i }) => `<tr>
      <td><label class="switch"><input type="checkbox" data-i="${i}" data-k="available" ${it.available ? 'checked' : ''}><span></span></label></td>
      <td><input type="text" data-i="${i}" data-k="name" value="${C.esc(it.name)}"></td>
      <td><input type="text" data-i="${i}" data-k="desc" value="${C.esc(it.desc || '')}"></td>
      <td style="white-space:nowrap">${it.sizes?.length
        ? it.sizes.map((s, si) => `<div style="display:flex;gap:6px;align-items:center;margin:2px 0"><span class="muted" style="font-size:12px;min-width:56px">${C.esc(s.label)}</span><input type="number" step="1000" min="0" data-i="${i}" data-size="${si}" value="${s.price}" style="width:110px"></div>`).join('')
        : `<input type="number" step="1000" min="0" data-i="${i}" data-k="price" value="${it.price || 0}" style="width:110px">`}</td>
      <td><input type="text" data-i="${i}" data-k="posCode" value="${C.esc(it.posCode || '')}" style="width:90px" placeholder="tuỳ chọn"></td>
      <td><button class="btn sm ghost" data-del="${i}" title="Xoá món">✕</button></td>
    </tr>`).join('');
  }).join('');

  $('#content').innerHTML = `
    <h2 class="title">Thực đơn ${modeBadge()}</h2>
    <div class="card" style="padding:14px;margin-bottom:14px">
      <b>Thêm món mới</b>
      <div class="toolbar" style="margin:8px 0 0">
        <select id="ncat" style="width:auto">${CATEGORIES.map((c) => `<option value="${c.id}">${c.label}</option>`).join('')}</select>
        <input type="text" id="nname" placeholder="Tên món" style="flex:2;min-width:160px">
        <input type="text" id="ndesc" placeholder="Mô tả" style="flex:3;min-width:160px">
        <input type="number" id="nprice" placeholder="Giá (đ)" step="1000" style="width:120px">
        <button class="btn sm" id="nadd">+ Thêm</button>
      </div>
      <p class="muted" style="font-size:12.5px;margin:8px 0 0">Gạt công tắc để báo <b>hết món</b> (khách sẽ không gọi được). Nhớ bấm <b>Lưu thực đơn</b>.<br>
      Lưu ý: giá từng loại bia thủ công là giá ước lượng vì menu in theo khoảng — kiểm tra lại cho đúng.</p>
    </div>
    <div class="toolbar" style="position:sticky;top:0;background:#fbf6f7;padding:8px 0;z-index:5">
      <button class="btn" id="msave" ${S.dirty ? '' : 'disabled'}>💾 Lưu thực đơn</button>
      <button class="btn ghost sm" id="mundo" ${S.dirty ? '' : 'disabled'}>Huỷ thay đổi</button>
      <button class="btn ghost sm" id="mreset" style="margin-left:auto">Khôi phục menu gốc</button>
    </div>
    <div style="overflow-x:auto"><table class="mtable">
      <tr><th>Còn</th><th>Tên món</th><th>Mô tả</th><th>Giá</th><th title="Mã hàng trên POS365 (để trống nếu tên món giống hệt POS365)">Mã POS</th><th></th></tr>${rows}
    </table></div>`;

  const dirty = () => { S.dirty = true; $('#msave').disabled = false; $('#mundo').disabled = false; };
  document.querySelectorAll('.mtable [data-i]').forEach((el) => {
    el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', () => {
      const it = d[+el.dataset.i];
      if (el.dataset.size != null) it.sizes[+el.dataset.size].price = +el.value || 0;
      else if (el.dataset.k === 'available') it.available = el.checked;
      else if (el.dataset.k === 'price') it.price = +el.value || 0;
      else it[el.dataset.k] = el.value;
      dirty();
    });
  });
  document.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    const it = d[+b.dataset.del];
    if (!(await ask(`Xoá "${it.name}" khỏi thực đơn?`, 'Xoá'))) return;
    d.splice(+b.dataset.del, 1); S.dirty = true; renderMenu();
  });
  $('#nadd').onclick = () => {
    const name = $('#nname').value.trim();
    if (!name) return C.toast('Nhập tên món');
    d.push({ id: 'm' + Date.now().toString(36), cat: $('#ncat').value, name, desc: $('#ndesc').value.trim(), price: +$('#nprice').value || 0, tags: [], options: [], available: true });
    S.dirty = true; renderMenu(); C.toast('Đã thêm – nhớ bấm Lưu');
  };
  $('#msave').onclick = async () => { await store.saveMenu(d); S.dirty = false; C.toast('Đã lưu thực đơn – khách thấy ngay'); renderMenu(); };
  $('#mundo').onclick = () => { S.draft = null; S.dirty = false; renderMenu(); };
  $('#mreset').onclick = async () => {
    if (!(await ask('Khôi phục toàn bộ thực đơn gốc (theo menu giấy)? Các chỉnh sửa sẽ mất.', 'Khôi phục'))) return;
    await store.saveMenu(DEFAULT_MENU); S.draft = null; S.dirty = false; renderMenu(); C.toast('Đã khôi phục');
  };
}

// ---------- QR ----------
function defaultBase() { return new URL('index.html', location.href).href; }
function renderQR() {
  const base = S.settings.baseUrl || defaultBase();
  const tables = C.ALL_TABLES;
  $('#content').innerHTML = `
    <h2 class="title">Mã QR cho bàn</h2>
    <div class="card" style="padding:14px;margin-bottom:14px">
      <label class="f" style="margin-top:0">Địa chỉ trang khách (sau khi đưa web lên Vercel, dán link thật vào đây)</label>
      <div class="toolbar" style="margin:0"><input type="url" id="qbase" value="${C.esc(base)}" style="flex:1;min-width:220px">
        <button class="btn sm" id="qgen">Tạo lại mã</button><button class="btn sm gold" id="qprint">🖨 In tất cả</button></div>
      <p class="muted" style="font-size:12.5px;margin:8px 0 0">Mỗi bàn có link riêng dạng <code>…/index.html?ban=A1</code>. Khách quét là vào đúng bàn.</p>
    </div>
    <div class="qrgrid" id="qrgrid">
      ${tables.map((t) => `<div class="qrcard"><div class="nm">Sisters Tavern &amp; Pizzeria</div><div class="tb">${t}</div><div class="qr" data-url="${C.esc(base)}?ban=${t}"></div><div class="hint">${C.floorOf(t)} · Quét để gọi món</div></div>`).join('')}
      <div class="qrcard"><div class="nm">Sisters Tavern &amp; Pizzeria</div><div class="tb" style="font-size:22px">Ship · Tới lấy</div><div class="qr" data-url="${C.esc(base)}"></div><div class="hint">Đặt giao hàng hoặc tới lấy (−10% pizza)</div></div>
    </div>`;
  const draw = () => document.querySelectorAll('.qr[data-url]').forEach((el) => {
    el.innerHTML = '';
    if (window.QRCode) new window.QRCode(el, { text: el.dataset.url, width: 160, height: 160, colorDark: '#3d0811', colorLight: '#ffffff', correctLevel: window.QRCode.CorrectLevel.M });
    else el.innerHTML = '<span class="muted" style="font-size:12px">Không tải được thư viện QR</span>';
  });
  draw();
  $('#qgen').onclick = async () => {
    const v = $('#qbase').value.trim().split('?')[0];
    await store.saveSettings({ ...S.settings, baseUrl: v }); S.settings.baseUrl = v; renderQR();
  };
  $('#qprint').onclick = () => {
    const g = $('#qrgrid').cloneNode(true);
    const srcCanv = [...$('#qrgrid').querySelectorAll('canvas')];
    g.querySelectorAll('canvas').forEach((cv, i) => { const im = document.createElement('img'); im.src = srcCanv[i].toDataURL(); cv.replaceWith(im); });
    g.querySelectorAll('img').forEach((im) => { im.style.display = 'block'; im.style.margin = '0 auto'; });
    g.querySelectorAll('.qr img + img').forEach((im) => im.remove());
    printHTML(g.outerHTML, 'qrprint');
  };
}

// ---------- Doanh thu ----------
function renderStats() {
  const t0 = C.startOfToday();
  const os = S.orders.filter((o) => o.createdAt >= t0 && o.status !== 'cancelled');
  const sum = (arr, f) => arr.reduce((s, o) => s + (o[f] || 0), 0);
  const by = (t) => os.filter((o) => o.type === t);
  const qty = {};
  os.forEach((o) => o.items.forEach((l) => { qty[l.name] = (qty[l.name] || 0) + l.qty; }));
  const top = Object.entries(qty).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const stat = (l, v) => `<div class="stat"><div class="l">${l}</div><div class="v">${v}</div></div>`;
  $('#content').innerHTML = `
    <h2 class="title">Doanh thu hôm nay <span class="muted" style="font-size:14px;font-family:var(--sans)">${new Date().toLocaleDateString('vi-VN')}</span></h2>
    <div class="stats">
      ${stat('Tổng doanh thu', C.fmt(sum(os, 'total')))}
      ${stat('Đã thu', C.fmt(sum(os.filter((o) => o.paid), 'total')))}
      ${stat('Chưa thu', C.fmt(sum(os.filter((o) => !o.paid), 'total')))}
      ${stat('Số đơn', os.length)}
      ${stat('🍽️ Tại quán', C.fmt(sum(by('dine'), 'total')) + `<div class="l">${by('dine').length} đơn</div>`)}
      ${stat('🛵 Giao hàng', C.fmt(sum(by('ship'), 'total')) + `<div class="l">${by('ship').length} đơn · ship ${C.fmt(sum(by('ship'), 'shipFee'))}</div>`)}
      ${stat('🥡 Tới lấy', C.fmt(sum(by('pickup'), 'total')) + `<div class="l">${by('pickup').length} đơn · đã giảm ${C.fmt(sum(by('pickup'), 'discount'))}</div>`)}
    </div>
    <div class="card" style="padding:16px;max-width:560px">
      <h3 style="color:var(--wine);margin-bottom:8px">Top món bán chạy</h3>
      ${top.length ? `<table class="mtable">${top.map(([n, q], i) => `<tr><td>${i + 1}</td><td>${C.esc(n)}</td><td class="r"><b>${q}</b></td></tr>`).join('')}</table>` : '<p class="muted">Chưa có dữ liệu.</p>'}
    </div>`;
}

// ---------- Cài đặt ----------
function renderSettings() {
  const s = S.settings;
  $('#content').innerHTML = `
    <h2 class="title">Cài đặt ${modeBadge()}</h2>
    <div class="formgrid">
      <div><label class="f">Tên quán</label><input type="text" id="s_name" value="${C.esc(s.name)}"></div>
      <div><label class="f">Số điện thoại</label><input type="tel" id="s_phone" value="${C.esc(s.phone)}"></div>
      <div style="grid-column:1/-1"><label class="f">Địa chỉ (in trên bill)</label><input type="text" id="s_address" value="${C.esc(s.address)}"></div>
      <div><label class="f">Vĩ độ quán (lat)</label><input type="number" step="any" id="s_lat" value="${s.lat ?? ''}"></div>
      <div><label class="f">Kinh độ quán (lng)</label><input type="number" step="any" id="s_lng" value="${s.lng ?? ''}"></div>
      <div style="grid-column:1/-1"><label class="f">Hoặc dán toạ độ / link Google Maps của quán</label>
        <div class="toolbar" style="margin:0"><input type="text" id="s_paste" placeholder="vd: 10.7769, 106.7009 hoặc link maps có @10.77,106.70" style="flex:1;min-width:220px">
        <button class="btn ghost sm" id="s_geo">📍 Lấy vị trí hiện tại (khi đang ở quán)</button></div>
        <p class="muted" style="font-size:12.5px;margin:6px 0 0">Mở Google Maps, nhấn giữ (hoặc chuột phải) đúng vị trí quán → bấm vào dòng toạ độ để copy → dán vào đây.
        ${hasMapsKey() ? 'Google Maps đang bật: khách gõ địa chỉ / ghim bản đồ, web tự tính quãng đường lái xe thật.' : '<b>Chưa có Google Maps API key</b> (js/config.js): khách sẽ tự chọn khoảng cách.'}
        ${s.lat != null ? ` · <a href="https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lng}" target="_blank" rel="noopener">Xem vị trí quán trên Google Maps ↗</a>` : ''}</p></div>
      <div><label class="f">Giảm giá pizza khi tới lấy (%)</label><input type="number" id="s_disc" min="0" max="100" value="${s.pickupPizzaDiscount}"></div>
      <div><label class="f">Bán kính giao tối đa (km)</label><input type="number" id="s_km" min="1" max="20" step="0.5" value="${s.maxShipKm}"></div>
      <div><label class="f">Mã PIN admin</label><input type="text" id="s_pin" value="${C.esc(s.pin)}" maxlength="8"></div>
      <div><label class="f">Mã PIN bếp</label><input type="text" id="s_kpin" value="${C.esc(s.kitchenPin)}" maxlength="8">
        <p class="muted" style="font-size:12px;margin:6px 0 0">Đổi PIN bếp thì mọi máy bếp phải nhập lại.</p></div>
      <div><label class="f">Đồng bộ POS365</label>
        <label style="display:flex;gap:10px;align-items:center;margin-top:8px"><label class="switch"><input type="checkbox" id="s_pos" ${s.pos365Enabled ? 'checked' : ''}><span></span></label> Gửi đơn sang POS365</label>
        <p class="muted" style="font-size:12px;margin:6px 0 0">Bật thì mỗi đơn bấm <b>Đã thanh toán</b> sẽ tự tạo hoá đơn trên POS365. Cần cài tài khoản POS365 trên Vercel trước (xem README).</p>
        <button class="btn ghost sm" id="s_postest" style="margin-top:8px">🔌 Kiểm tra kết nối POS365</button>
        <div id="s_posres" style="font-size:13px;margin-top:8px"></div></div>
    </div>
    <div class="toolbar" style="margin-top:18px">
      <button class="btn" id="s_save">💾 Lưu cài đặt</button>
      ${store.mode === 'local' ? '<button class="btn ghost sm" id="s_clear" style="margin-left:auto">Xoá đơn thử</button>' : ''}
    </div>
    <div class="card" style="padding:14px;margin-top:22px;max-width:720px;font-size:14px">
      <b>Các trang của hệ thống</b>
      <ul style="margin:8px 0 0;padding-left:18px;line-height:1.8">
        <li>Khách: <code>index.html</code> (thêm <code>?ban=A1</code> cho từng bàn)</li>
        <li>Bếp: <code>bep.html</code> – mở trên tablet/máy tính ở bếp</li>
        <li>Admin: <code>admin.html</code></li>
      </ul>
    </div>`;
  $('#s_geo').onclick = () => navigator.geolocation?.getCurrentPosition((p) => {
    $('#s_lat').value = p.coords.latitude.toFixed(6); $('#s_lng').value = p.coords.longitude.toFixed(6);
  }, () => C.toast('Không lấy được vị trí'));
  $('#s_postest').onclick = async () => {
    const out = $('#s_posres'); out.innerHTML = '<span class="muted">Đang kết nối…</span>';
    const r = await testPOS365();
    out.innerHTML = r.ok
      ? `<div class="infobox">✅ Đã đăng nhập POS365. Có <b>${r.products}</b> món trên POS365.<br><span style="font-size:12px">Vài món: ${r.sample.map((p) => C.esc(p.Name)).join(', ')}</span></div>`
      : `<div class="warnbox">❌ ${C.esc(r.error || 'Không kết nối được')}</div>`;
  };
  $('#s_paste').oninput = (e) => {
    const p = parseLatLng(e.target.value);
    if (p) { $('#s_lat').value = p.lat; $('#s_lng').value = p.lng; C.toast('Đã đọc toạ độ – bấm Lưu cài đặt'); }
  };
  $('#s_save').onclick = async () => {
    const num = (id) => ($(id).value === '' ? null : +$(id).value);
    const pin = $('#s_pin').value.trim();
    const kpin = $('#s_kpin').value.trim();
    if (pin.length < 4 || kpin.length < 4) return C.toast('PIN tối thiểu 4 ký tự');
    if (pin === kpin) return C.toast('PIN bếp phải khác PIN admin');
    await store.saveSettings({
      ...S.settings, name: $('#s_name').value.trim(), phone: $('#s_phone').value.trim(), address: $('#s_address').value.trim(),
      lat: num('#s_lat'), lng: num('#s_lng'), pickupPizzaDiscount: +$('#s_disc').value || 0, maxShipKm: +$('#s_km').value || 5,
      pin, kitchenPin: kpin, pos365Enabled: $('#s_pos').checked,
    });
    C.toast('Đã lưu cài đặt');
  };
  $('#s_clear') && ($('#s_clear').onclick = async () => { if (await ask('Xoá toàn bộ đơn và lượt gọi nhân viên (chế độ thử)?', 'Xoá')) { await store.clearAll(); C.toast('Đã xoá'); } });
}

// ---------- Dữ liệu realtime ----------
store.watchSettings((s) => { S.settings = { ...C.DEFAULT_SETTINGS, ...(s || {}) }; });
store.watchMenu((m) => { S.menu = m && m.length ? m : DEFAULT_MENU; });
store.watchOrders((list) => {
  S.orders = list;
  const ids = new Set(list.filter((o) => o.status === 'new').map((o) => o.id));
  if (seenNew && [...ids].some((id) => !seenNew.has(id)) && isIn()) C.beep(1);
  seenNew = new Set([...(seenNew || []), ...ids]);
  refresh();
});
store.watchCalls((list) => {
  S.calls = list;
  const ids = new Set(list.filter((c) => !c.done).map((c) => c.id));
  if (seenCalls && [...ids].some((id) => !seenCalls.has(id)) && isIn()) { C.beep(3); C.toast('🔔 Có bàn đang gọi!'); }
  seenCalls = new Set([...(seenCalls || []), ...ids]);
  refresh();
});
setInterval(() => { if (S.tab === 'tables') render(); }, 60000);

if (isIn()) enter();
