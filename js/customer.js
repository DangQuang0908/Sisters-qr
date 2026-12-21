import { store, pushToPOS365 } from './store.js';
import { DEFAULT_MENU, CATEGORIES } from './menu-data.js';
import * as C from './common.js';
import { hasMapsKey, loadMaps, mountPicker, drivingDistance, reverseGeocode } from './maps.js';

const $ = (s) => document.querySelector(s);
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};

const tableParam = (new URLSearchParams(location.search).get('ban') || '').toUpperCase();
const lockedTable = C.ALL_TABLES.includes(tableParam) ? tableParam : null;

const S = {
  menu: DEFAULT_MENU,
  settings: { ...C.DEFAULT_SETTINGS },
  type: lockedTable ? 'dine' : ls.get('st_c_type', null),
  table: lockedTable || '',
  cart: ls.get('st_c_cart', []),
  q: '',
  band: null,
  km: null,
  pos: null, routeMin: null, kmSource: null, routing: false, maps: null,
  info: ls.get('st_c_info', { name: '', phone: '', address: '', time: '' }),
  mine: ls.get('st_c_mine', []), // [{id, at}]
  myOrders: [],
};
S.pos = S.info.pos || null;
// chỉ giữ đơn trong 24h
S.mine = S.mine.filter((m) => Date.now() - m.at < 24 * 3600e3);

const saveCart = () => ls.set('st_c_cart', S.cart);
const catLabel = (id) => (CATEGORIES.find((c) => c.id === id) || {}).label || id;

// ---------------- Dịch vụ ----------------
function renderService() {
  const el = $('#service');
  if (lockedTable) {
    el.innerHTML = `<div class="table-badge"><span>🍽️</span><div><div class="muted" style="font-size:12px">Bạn đang ngồi</div><b>Bàn ${lockedTable}</b> <span class="muted">· ${C.floorOf(lockedTable)}</span></div></div>`;
  } else {
    const b = (id, t, s) => `<button data-t="${id}" class="${S.type === id ? 'on' : ''}">${t}<small>${s}</small></button>`;
    el.innerHTML = `<div class="seg">
      ${b('ship', '🛵 Giao hàng', 'Tối đa ' + S.settings.maxShipKm + ' km')}
      ${b('pickup', '🥡 Tới lấy', 'Giảm ' + S.settings.pickupPizzaDiscount + '% pizza')}
      ${b('dine', '🍽️ Ăn tại quán', 'Chọn bàn')}
    </div>`;
    el.querySelectorAll('button').forEach((x) => x.onclick = () => {
      S.type = x.dataset.t; ls.set('st_c_type', S.type); renderService(); renderPromo(); renderCartBar();
    });
  }
}

function renderPromo() {
  const bits = [];
  if (S.type === 'pickup') bits.push(`🎉 Tới lấy: <b>giảm ${S.settings.pickupPizzaDiscount}%</b> tổng tiền pizza.`);
  if (C.isLunchComboTime()) bits.push('⭐ Đang giờ <b>Combo trưa 445K</b> (T2–T6, 11:00–16:00).');
  $('#promo').innerHTML = bits.length ? `<div class="promo">${bits.join('<br>')}</div>` : '';
}

// ---------------- Menu ----------------
function priceText(it) {
  if (it.sizes?.length) return it.sizes.map((s) => C.fmtK(s.price)).join(' / ');
  return C.fmtK(it.price || 0);
}
function tagsHTML(it) {
  let h = '';
  if (it.tags?.includes('v')) h += ' <span class="tag-v" title="Món chay">V</span>';
  const hot = (it.tags || []).filter((t) => t === 'spicy').length;
  if (hot) h += ' <span class="tag-hot" title="Cay">' + '🌶️'.repeat(hot) + '</span>';
  return h;
}
function qtyInCart(id) { return S.cart.filter((l) => l.itemId === id).reduce((s, l) => s + l.qty, 0); }

function renderMenu() {
  const q = S.q.trim().toLowerCase();
  const lunch = C.isLunchComboTime();
  const cats = CATEGORIES.filter((c) => S.menu.some((i) => i.cat === c.id));
  $('#cats').innerHTML = cats.map((c) => `<button data-c="${c.id}">${c.label}</button>`).join('');
  $('#cats').querySelectorAll('button').forEach((b) => b.onclick = () => {
    document.getElementById('sec-' + b.dataset.c)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase();
  const nq = norm(q);
  let html = '';
  for (const c of cats) {
    let items = S.menu.filter((i) => i.cat === c.id);
    if (nq) items = items.filter((i) => norm(i.name + ' ' + (i.desc || '') + ' ' + c.label).includes(nq));
    if (!items.length) continue;
    let note = '';
    if (c.id === 'combo') note = 'Chỉ phục vụ Thứ 2 – Thứ 6, 11:00 – 16:00';
    if (c.id === 'pizza') note = 'Tất cả pizza với sốt cà chua & phô mai · M 25cm / L 30cm';
    if (c.id === 'pasta') note = 'Chọn mì: Spaghetti – Fettucine – Spiralli – Gnocchi';
    if (c.id === 'kids') note = 'Dành cho trẻ 10 tuổi trở xuống';
    html += `<section class="sec" id="sec-${c.id}"><h2>${c.label}</h2>${note ? `<div class="note">${note}</div>` : ''}<div class="items">`;
    for (const it of items) {
      const off = !it.available || (it.lunchOnly && !lunch);
      const n = qtyInCart(it.id);
      html += `<div class="item ${off ? 'off' : ''}" data-id="${it.id}">
        ${it.img ? `<img class="img" src="${C.esc(it.img)}" alt="" loading="lazy">` : ''}
        <div class="info">
          <h3>${C.esc(it.name)}${tagsHTML(it)}${n ? `<span class="qtybadge">×${n}</span>` : ''}</h3>
          ${it.desc ? `<p>${C.esc(it.desc)}</p>` : ''}
          <div class="price">${priceText(it)}</div>
          ${!it.available ? '<div class="soldout">Tạm hết món</div>' : it.lunchOnly && !lunch ? '<div class="soldout">Ngoài giờ combo</div>' : ''}
        </div>
        <button class="add" ${off ? 'disabled' : ''} aria-label="Thêm">+</button>
      </div>`;
    }
    html += '</div></section>';
  }
  $('#menu').innerHTML = html || '<p class="muted" style="text-align:center;padding:40px 0">Không tìm thấy món phù hợp.</p>';
  $('#menu').querySelectorAll('.item:not(.off)').forEach((el) => el.onclick = () => openItem(el.dataset.id));
}

// ---------------- Modal ----------------
function openModal(html) {
  $('#modal').innerHTML = `<div class="backdrop"><div class="sheet">${html}</div></div>`;
  const bd = $('#modal .backdrop');
  bd.onclick = (e) => { if (e.target === bd) closeModal(); };
  bd.querySelectorAll('[data-close]').forEach((b) => b.onclick = closeModal);
  document.body.style.overflow = 'hidden';
  return bd;
}
function closeModal() { $('#modal').innerHTML = ''; document.body.style.overflow = ''; }

function openItem(id) {
  const it = S.menu.find((i) => i.id === id);
  if (!it) return;
  let size = 0, qty = 1;
  const picks = {};
  (it.options || []).forEach((g) => { picks[g.id] = g.type === 'one' && g.required ? [0] : []; });

  const bd = openModal(`
    <div class="head"><h2>${C.esc(it.name)}${tagsHTML(it)}</h2><button class="x" data-close>✕</button></div>
    ${it.desc ? `<p class="muted" style="margin:0 0 6px">${C.esc(it.desc)}</p>` : ''}
    ${it.sizes?.length ? `<div class="optgroup"><h4>Chọn size <span>Bắt buộc</span></h4>
      ${it.sizes.map((s, i) => `<label class="opt"><input type="radio" name="size" value="${i}" ${i === 0 ? 'checked' : ''}> ${C.esc(s.label)} <span class="add">${C.fmt(s.price)}</span></label>`).join('')}
    </div>` : ''}
    ${(it.options || []).map((g) => `<div class="optgroup"><h4>${C.esc(g.label)} <span>${g.required ? 'Bắt buộc' : 'Tuỳ chọn'}</span></h4>
      ${g.choices.map((c, i) => `<label class="opt"><input type="${g.type === 'one' ? 'radio' : 'checkbox'}" name="g-${g.id}" data-g="${g.id}" value="${i}" ${g.type === 'one' && g.required && i === 0 ? 'checked' : ''}> ${C.esc(c.label)} ${c.add ? `<span class="add">+${C.fmtK(c.add)}</span>` : ''}</label>`).join('')}
    </div>`).join('')}
    <label class="f">Ghi chú cho bếp</label>
    <input type="text" id="inote" placeholder="vd: ít cay, không hành…" maxlength="120">
    <div class="foot">
      <div class="stepper"><button id="qm">−</button><span id="qv">1</span><button id="qp">+</button></div>
      <button class="btn block" id="addbtn"></button>
    </div>`);

  const upd = () => { $('#addbtn').textContent = `Thêm · ${C.fmt(C.unitPrice(it, size, picks) * qty)}`; $('#qv').textContent = qty; };
  bd.querySelectorAll('input[name=size]').forEach((r) => r.onchange = () => { size = +r.value; upd(); });
  bd.querySelectorAll('input[data-g]').forEach((r) => r.onchange = () => {
    const g = r.dataset.g;
    picks[g] = [...bd.querySelectorAll(`input[data-g="${g}"]:checked`)].map((x) => +x.value);
    upd();
  });
  $('#qm').onclick = () => { qty = Math.max(1, qty - 1); upd(); };
  $('#qp').onclick = () => { qty = Math.min(50, qty + 1); upd(); };
  $('#addbtn').onclick = () => {
    for (const g of it.options || []) {
      if (g.required && !picks[g.id]?.length) { C.toast('Vui lòng chọn: ' + g.label); return; }
    }
    const optLabels = (it.options || []).flatMap((g) => (picks[g.id] || []).map((ci) => {
      const c = g.choices[ci]; return (g.type === 'many' ? '+ ' : '') + c.label;
    }));
    const line = {
      key: Date.now() + Math.random(),
      itemId: it.id, name: it.name, cat: it.cat,
      size: it.sizes?.length ? it.sizes[size].label : '',
      options: optLabels,
      unit: C.unitPrice(it, size, picks),
      qty, note: $('#inote').value.trim(),
    };
    const same = S.cart.find((l) => l.itemId === line.itemId && l.size === line.size && l.note === line.note && l.options.join('|') === line.options.join('|'));
    if (same) same.qty += qty; else S.cart.push(line);
    saveCart(); closeModal(); renderCartBar(); renderMenu();
    C.toast('Đã thêm ' + qty + ' × ' + it.name);
  };
  upd();
}

// ---------------- Giỏ hàng ----------------
function renderCartBar() {
  const n = S.cart.reduce((s, l) => s + l.qty, 0);
  const t = C.calcTotals(S.cart, S.type, S.band, S.settings);
  $('#cartbar').classList.toggle('hidden', !n);
  $('#cartCount').textContent = n;
  $('#cartSum').textContent = C.fmt(t.goods);
  $('#mybtn').classList.toggle('hidden', !S.mine.length);
  $('#mybtn').style.bottom = n ? '84px' : '16px';
}
$('#cartbar').onclick = () => openCart();

function feeTableHTML() {
  return `<table class="feetable"><tr><th>Hoá đơn</th><th>&lt;1,5km</th><th>1,5–3km</th><th>3–5km</th></tr>
    <tr><td>&lt;300K</td><td>Free</td><td>15K</td><td>20K</td></tr>
    <tr><td>300–400K</td><td>Free</td><td>10K</td><td>15K</td></tr>
    <tr><td>400–500K</td><td>Free</td><td>5K</td><td>10K</td></tr>
    <tr><td>500–700K</td><td>Free</td><td>Free</td><td>10K</td></tr>
    <tr><td>≥700K</td><td>Free</td><td>Free</td><td>Free</td></tr></table>`;
}

function openCart() {
  if (!S.type) { C.toast('Chọn hình thức: Giao hàng / Tới lấy / Ăn tại quán'); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  const bd = openModal('<div id="cartbody"></div>');
  const restPos = S.settings.lat != null && S.settings.lng != null ? { lat: +S.settings.lat, lng: +S.settings.lng } : null;
  const mapsOn = () => S.type === 'ship' && hasMapsKey() && restPos && S.maps !== 'fail';
  const hasGeo = restPos && 'geolocation' in navigator;

  // Khối địa chỉ + bản đồ: tạo 1 lần, giữ nguyên khi vẽ lại giỏ hàng
  let loc = null;
  if (S.type === 'ship') {
    loc = document.createElement('div');
    loc.innerHTML = `<label class="f">Địa chỉ giao hàng</label>
      ${mapsOn() ? '<div id="acHost" class="achost"><div class="muted" style="font-size:13px;padding:8px 2px">Đang tải Google Maps…</div></div>' : ''}
      <input type="text" id="faddr" value="${C.esc(S.info.address)}" placeholder="${mapsOn() ? 'Số nhà, hẻm, toà nhà… (ghi rõ cho shipper)' : 'Số nhà, đường, phường…'}">
      ${mapsOn() || hasGeo ? '<button class="btn ghost sm" id="geo" style="margin-top:8px">📍 Dùng vị trí hiện tại của tôi</button>' : ''}
      ${mapsOn() ? '<div id="gmap" class="gmap"></div><div class="muted" id="gmaphint" style="font-size:12px;margin-top:4px">Kéo ghim hoặc chạm vào bản đồ để chỉnh đúng chỗ giao.</div>' : ''}`;
  }
  const setPos = async (pos, addr) => {
    S.pos = pos;
    if (addr) { S.info.address = addr; const a = loc?.querySelector('#faddr'); if (a) a.value = addr; }
    S.routing = true; draw();
    try {
      if (!mapsOn()) throw new Error('no maps');
      const r = await drivingDistance(restPos, pos);
      S.km = r.km; S.routeMin = r.min; S.kmSource = 'road';
    } catch (e) {
      S.km = C.haversineKm(pos, restPos); S.routeMin = null; S.kmSource = 'air';
    }
    S.band = C.bandFromKm(S.km, S.settings.maxShipKm);
    S.routing = false;
    if ($('#cartbody')) draw();
  };
  const useMyLocation = () => {
    if (!('geolocation' in navigator)) return C.toast('Máy không hỗ trợ định vị');
    C.toast('Đang lấy vị trí…');
    navigator.geolocation.getCurrentPosition(async (p) => {
      const pos = { lat: p.coords.latitude, lng: p.coords.longitude };
      let addr = '';
      if (mapsOn()) { try { addr = await reverseGeocode(pos); } catch (e) {} picker?.moveTo(pos); }
      setPos(pos, addr);
    }, () => C.toast('Không lấy được vị trí – hãy cho phép định vị hoặc gõ địa chỉ'), { enableHighAccuracy: true, timeout: 12000 });
  };
  let picker = null;
  if (loc) {
    loc.querySelector('#geo') && (loc.querySelector('#geo').onclick = useMyLocation);
    if (mapsOn()) {
      loadMaps()
        .then(() => mountPicker({ acHost: loc.querySelector('#acHost'), mapHost: loc.querySelector('#gmap'), center: restPos, start: S.pos, onPick: setPos }))
        .then((p) => { picker = p; if (S.pos && S.km == null) setPos(S.pos); })
        .catch((e) => {
          console.warn(e); S.maps = 'fail';
          ['#acHost', '#gmap', '#gmaphint'].forEach((s) => loc.querySelector(s)?.remove());
          C.toast('Không tải được Google Maps – chọn khoảng cách bằng tay nhé'); if ($('#cartbody')) draw();
        });
    }
  }

  let draw = () => {
    const t = C.calcTotals(S.cart, S.type, S.band, S.settings);
    const i = S.info;
    $('#cartbody').innerHTML = `
      <div class="head"><h2>Giỏ hàng · ${C.TYPE_LABEL[S.type]}</h2><button class="x" data-close>✕</button></div>
      ${S.cart.map((l) => `<div class="cartline" data-k="${l.key}">
        <div class="t"><b>${C.esc(l.name)}</b>${C.lineText(l) ? `<small>${C.esc(C.lineText(l))}</small>` : ''}${l.note ? `<small>📝 ${C.esc(l.note)}</small>` : ''}
          <div style="margin-top:6px" class="stepper"><button data-a="-">−</button><span>${l.qty}</span><button data-a="+">+</button></div></div>
        <div class="p">${C.fmt(l.unit * l.qty)}</div></div>`).join('')}

      ${S.type === 'dine' ? `
        <label class="f">Bàn</label>
        ${lockedTable ? `<input type="text" value="Bàn ${lockedTable} · ${C.floorOf(lockedTable)}" disabled>` :
          `<select id="ftable"><option value="">— Chọn bàn —</option>${C.TABLES.map((f) => `<optgroup label="${f.floor}">${f.ids.map((id) => `<option ${S.table === id ? 'selected' : ''}>${id}</option>`).join('')}</optgroup>`).join('')}</select>`}
      ` : `
        <label class="f">Tên của bạn</label><input type="text" id="fname" value="${C.esc(i.name)}" placeholder="Nguyễn Văn A">
        <label class="f">Số điện thoại</label><input type="tel" id="fphone" value="${C.esc(i.phone)}" placeholder="09xx xxx xxx" inputmode="tel">
      `}
      ${S.type === 'ship' ? `
        <div id="locslot"></div>
        ${mapsOn() ? `<div class="distline">${S.routing ? '⏳ Đang tính quãng đường bằng Google Maps…'
          : S.km != null ? `🛵 Quãng đường <b>${S.km.toFixed(1).replace('.', ',')} km</b>${S.kmSource === 'air' ? ' (đường chim bay)' : ''}${S.routeMin ? ` · khoảng ${S.routeMin} phút đi xe` : ''}`
          : '📍 Chọn địa chỉ gợi ý, dùng vị trí hiện tại hoặc ghim trên bản đồ để tính phí ship'}</div>`
        : `<label class="f">Khoảng cách tới quán</label>
          <div class="bands">${C.DIST_BANDS.map((b) => `<button data-b="${b.id}" class="${S.band === b.id ? 'on' : ''}">${b.label}</button>`).join('')}</div>
          ${S.km != null ? `<div class="muted" style="font-size:13px;margin-top:6px">Khoảng cách đường chim bay ≈ ${S.km.toFixed(1)} km</div>` : ''}`}
        ${S.band === 'out' ? `<div class="warnbox">Rất tiếc, quán chỉ giao trong bán kính ${S.settings.maxShipKm} km.</div>` : ''}
        <details style="margin-top:8px"><summary class="muted" style="font-size:13px">Xem bảng phí ship</summary>${feeTableHTML()}</details>
      ` : ''}
      ${S.type === 'pickup' ? `
        <label class="f">Giờ tới lấy (tuỳ chọn)</label><input type="time" id="ftime" value="${C.esc(i.time)}">
      ` : ''}
      <label class="f">Ghi chú đơn hàng</label><input type="text" id="fnote" placeholder="vd: mang thêm tương ớt" maxlength="160">

      <div class="summary">
        <div class="row"><span>Tạm tính</span><span>${C.fmt(t.subtotal)}</span></div>
        ${S.type === 'pickup' ? `<div class="row disc"><span>Giảm ${S.settings.pickupPizzaDiscount}% pizza (tới lấy)</span><span>−${C.fmt(t.discount)}</span></div>` : ''}
        ${S.type === 'ship' ? `<div class="row"><span>Phí ship</span><span>${t.fee == null ? (S.band === 'out' ? 'Ngoài vùng' : 'Chọn khoảng cách') : t.fee === 0 ? 'Miễn phí' : C.fmt(t.fee)}</span></div>` : ''}
        <div class="row tot"><span>Tổng cộng</span><span>${C.fmt(t.total)}</span></div>
      </div>
      ${S.type === 'pickup' && !t.pizza ? `<div class="infobox">Thêm pizza vào giỏ để được giảm ${S.settings.pickupPizzaDiscount}% khi tới lấy nhé!</div>` : ''}
      <div class="foot"><button class="btn block" id="send">Gửi đơn · ${C.fmt(t.total)}</button></div>
      <p class="foot-note">${S.type === 'dine' ? 'Thanh toán tại quầy khi dùng bữa xong.' : 'Thanh toán khi nhận hàng. Quán sẽ gọi xác nhận đơn.'}</p>`;

    // giữ lại dữ liệu khi vẽ lại
    const keep = () => {
      if ($('#fname')) S.info.name = $('#fname').value;
      if ($('#fphone')) S.info.phone = $('#fphone').value;
      if ($('#faddr')) S.info.address = $('#faddr').value;
      if ($('#ftime')) S.info.time = $('#ftime').value;
      if ($('#ftable')) S.table = $('#ftable').value;
    };
    bd.querySelectorAll('[data-close]').forEach((b) => b.onclick = closeModal);
    bd.querySelectorAll('.cartline').forEach((row) => {
      row.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => {
        keep();
        const l = S.cart.find((x) => String(x.key) === row.dataset.k);
        l.qty += b.dataset.a === '+' ? 1 : -1;
        if (l.qty <= 0) S.cart = S.cart.filter((x) => x !== l);
        saveCart(); renderCartBar(); renderMenu();
        if (!S.cart.length) closeModal(); else draw();
      });
    });
    bd.querySelectorAll('[data-b]').forEach((b) => b.onclick = () => { keep(); S.band = b.dataset.b; S.km = null; S.pos = null; draw(); });
    $('#send').onclick = () => { keep(); submit(t, mapsOn()); };
  };
  // vẽ lại giỏ nhưng giữ nguyên khối bản đồ
  const draw0 = draw;
  const drawKeep = () => {
    if ($('#faddr')) S.info.address = $('#faddr').value;
    if ($('#fname')) S.info.name = $('#fname').value;
    if ($('#fphone')) S.info.phone = $('#fphone').value;
    loc?.remove();
    draw0();
    if (loc && $('#locslot')) $('#locslot').replaceWith(loc);
  };
  // các hàm bên trên gọi draw() -> dùng bản giữ bản đồ
  draw = drawKeep;
  draw();
}

async function submit(t, viaMaps) {
  const i = S.info;
  const table = lockedTable || S.table;
  if (S.type === 'dine' && !table) return C.toast('Vui lòng chọn bàn');
  if (S.type !== 'dine') {
    if (!i.name.trim()) return C.toast('Vui lòng nhập tên');
    if (!/^[0-9+ .]{9,14}$/.test(i.phone.trim())) return C.toast('Số điện thoại chưa đúng');
  }
  if (S.type === 'ship') {
    if (!i.address.trim()) return C.toast('Vui lòng nhập địa chỉ');
    if (S.routing) return C.toast('Đang tính quãng đường, chờ chút nhé');
    if (!S.band) return C.toast(viaMaps ? 'Chọn địa chỉ trên Google Maps để tính phí ship' : 'Chọn khoảng cách giao hàng');
    if (S.band === 'out') return C.toast('Địa chỉ ngoài vùng giao hàng');
  }
  ls.set('st_c_info', { ...i, time: '', pos: S.type === 'ship' ? S.pos : i.pos || null });
  const now = Date.now();
  const prefix = S.type === 'dine' ? table : S.type === 'ship' ? 'S' : 'L';
  const order = {
    code: `${prefix}-${String(now).slice(-4)}`,
    type: S.type,
    table: S.type === 'dine' ? table : null,
    customer: S.type === 'dine' ? null : {
      name: i.name.trim(), phone: i.phone.trim(),
      address: S.type === 'ship' ? i.address.trim() : '',
      distance: S.type === 'ship' ? (C.DIST_BANDS.find((b) => b.id === S.band) || {}).label : '',
      km: S.km != null ? Math.round(S.km * 10) / 10 : null,
      kmSource: S.type === 'ship' ? S.kmSource : null,
      routeMin: S.type === 'ship' ? S.routeMin : null,
      lat: S.type === 'ship' && S.pos ? S.pos.lat : null,
      lng: S.type === 'ship' && S.pos ? S.pos.lng : null,
      pickupTime: S.type === 'pickup' ? i.time : '',
    },
    note: ($('#fnote')?.value || '').trim(),
    items: S.cart.map(({ key, ...l }) => l),
    subtotal: t.subtotal, discount: t.discount, shipFee: t.fee || 0, total: t.total,
    status: 'new', paid: false, createdAt: now, updatedAt: now,
  };
  $('#send').disabled = true;
  try {
    const id = await store.addOrder(order);
    pushToPOS365({ ...order, id }, S.settings);
    S.mine.push({ id, at: now }); ls.set('st_c_mine', S.mine);
    S.cart = []; saveCart(); watchMine();
    closeModal(); renderCartBar(); renderMenu();
    openMine(true);
  } catch (e) {
    console.error(e); C.toast('Gửi đơn lỗi, thử lại nhé'); $('#send').disabled = false;
  }
}

// ---------------- Theo dõi đơn ----------------
let unMine = null;
function watchMine() {
  unMine && unMine();
  unMine = store.watchOrdersByIds(S.mine.map((m) => m.id), (list) => {
    S.myOrders = list.sort((a, b) => b.createdAt - a.createdAt);
    // báo cho khách khi trạng thái đổi
    for (const o of list) {
      const prev = lastStatus[o.id];
      if (prev && prev !== o.status) {
        if (o.status === 'cooking') C.toast(`👨‍🍳 Bếp đã nhận đơn #${o.code}${o.etaMin ? ` · khoảng ${o.etaMin} phút` : ''}`, 4000);
        if (o.status === 'ready') { C.toast(`✅ Đơn #${o.code} đã xong!`, 4000); C.beep(2); try { navigator.vibrate?.(300); } catch (e) {} }
      }
      lastStatus[o.id] = o.status;
    }
    if ($('#minebody')) drawMine();
    updateMyBtn();
  });
}
const STEP = { new: 0, cooking: 1, ready: 2, completed: 3 };
function statusMsg(o) {
  if (o.status === 'new') return '<div class="eta-msg">⏳ Đang chờ bếp xác nhận đơn…</div>';
  if (o.status === 'cooking') {
    const left = C.minsLeft(o);
    if (left == null) return '<div class="eta-msg">👨‍🍳 Bếp đã nhận và đang làm món</div>';
    return left > 0
      ? `<div class="eta-big"><b>~${left} phút</b><span class="muted">nữa · dự kiến xong lúc ${C.clock(o.etaAt)}</span></div>
         <div class="eta-msg" style="margin-top:2px">👨‍🍳 Bếp đã nhận đơn và đang làm</div>`
      : '<div class="eta-msg">👨‍🍳 Sắp xong rồi, bếp đang hoàn thiện món!</div>';
  }
  if (o.status === 'ready') {
    return `<div class="eta-msg" style="color:var(--ok)">✅ ${o.type === 'dine' ? 'Món đã xong, nhân viên đang mang ra bàn' : o.type === 'pickup' ? 'Món đã xong, mời bạn tới quầy nhận' : 'Món đã xong, đang chuẩn bị giao'}</div>`;
  }
  return `<div class="eta-msg" style="color:var(--ok)">🎉 ${o.type === 'ship' ? 'Đã giao' : o.type === 'pickup' ? 'Đã lấy' : 'Đã phục vụ'} · Chúc ngon miệng!</div>`;
}
// cập nhật đồng hồ đếm ngược khi đang mở "Đơn của tôi"
let lastStatus = {};
setInterval(() => { if ($('#minebody')) drawMine(); }, 15000);
function drawMine(justSent) {
  const tableNow = lockedTable || (S.myOrders.find((o) => o.type === 'dine') || {}).table;
  $('#minebody').innerHTML = `
    <div class="head"><h2>Đơn của tôi</h2><button class="x" data-close>✕</button></div>
    ${justSent ? '<div class="infobox">✅ Đã gửi đơn! Bếp đã nhận được. Bạn có thể theo dõi trạng thái ở đây.</div>' : ''}
    ${tableNow ? `<div class="toolbar" style="margin-top:12px">
        <button class="btn ghost sm" id="callStaff">🙋 Gọi nhân viên</button>
        <button class="btn sm" id="callBill">💳 Yêu cầu thanh toán</button></div>` : ''}
    ${S.myOrders.map((o) => {
      const step = o.status === 'cancelled' ? -1 : STEP[o.status] ?? 0;
      const last = o.type === 'ship' ? 'Đã giao' : o.type === 'pickup' ? 'Đã lấy' : 'Đã phục vụ';
      return `<div class="track">
        <div class="top"><b style="font-family:var(--serif);font-size:18px;color:var(--wine)">#${C.esc(o.code)}</b>
          <span class="pill ${o.type}">${C.TYPE_LABEL[o.type]}${o.table ? ' · ' + o.table : ''}</span></div>
        ${o.status === 'cancelled' ? '<div class="warnbox">Đơn đã bị huỷ. Vui lòng liên hệ quán.</div>' :
          `${statusMsg(o)}<div class="steps">${['Đã gửi', 'Bếp đã nhận', 'Xong món', last].map((s, i) => `<div class="${i <= step ? 'on' : ''}">${s}</div>`).join('')}</div>`}
        <div style="font-size:13.5px;margin-top:6px">${o.items.map((l) => `${l.qty} × ${C.esc(l.name)}${l.size ? ' (' + C.esc(l.size) + ')' : ''}`).join('<br>')}</div>
        <div style="display:flex;justify-content:space-between;margin-top:8px;font-weight:700"><span class="muted" style="font-weight:500">${C.clock(o.createdAt)}</span><span style="color:var(--wine)">${C.fmt(o.total)}</span></div>
      </div>`;
    }).join('') || '<p class="muted">Chưa có đơn nào.</p>'}`;
  document.querySelectorAll('#modal [data-close]').forEach((b) => b.onclick = closeModal);
  const call = async (kind) => {
    await store.addCall({ table: tableNow, kind, createdAt: Date.now(), done: false });
    C.toast(kind === 'bill' ? 'Đã báo thanh toán, nhân viên sẽ tới ngay' : 'Đã gọi nhân viên');
  };
  $('#callStaff') && ($('#callStaff').onclick = () => call('staff'));
  $('#callBill') && ($('#callBill').onclick = () => call('bill'));
}
function updateMyBtn() {
  const act = S.myOrders.find((o) => o.status === 'cooking' && o.etaAt);
  const left = act ? C.minsLeft(act) : null;
  const waiting = S.myOrders.some((o) => o.status === 'new');
  $('#mybtn').textContent = act && left > 0 ? `🧾 Đơn của tôi · còn ~${left}p` : waiting ? '🧾 Đơn của tôi · chờ bếp nhận' : '🧾 Đơn của tôi';
}
setInterval(updateMyBtn, 15000);
function openMine(justSent) { openModal('<div id="minebody"></div>'); drawMine(justSent); }
$('#mybtn').onclick = () => openMine();

// ---------------- Khởi động ----------------
$('#q').oninput = (e) => { S.q = e.target.value; renderMenu(); };
store.watchSettings((s) => { S.settings = { ...C.DEFAULT_SETTINGS, ...(s || {}) }; renderService(); renderPromo(); renderCartBar(); });
store.watchMenu((m) => {
  S.menu = m && m.length ? m : DEFAULT_MENU;
  // cập nhật giá trong giỏ nếu món bị tắt
  renderMenu();
});
renderService(); renderPromo(); renderMenu(); renderCartBar();
if (S.mine.length) watchMine();
setInterval(renderPromo, 60000);
