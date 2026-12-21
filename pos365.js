// ===== Vercel Function: /api/pos365 — đẩy đơn từ web sang POS365 =====
// Cài trên Vercel -> Project -> Settings -> Environment Variables:
//   POS365_URL       = https://ten-quan.pos365.vn   (địa chỉ bạn dùng để vào POS365 trên web)
//   POS365_USER      = tên đăng nhập POS365 (nên tạo 1 tài khoản nhân viên riêng cho web)
//   POS365_PASS      = mật khẩu tài khoản đó
//   POS365_STATUS    = (tuỳ chọn) trạng thái đơn, mặc định 2 như tài liệu mẫu của POS365
//   POS365_ROOMS     = (tuỳ chọn) JSON nối bàn web -> Id phòng/bàn POS365, vd {"A1":101,"A2":102}
//
// Bảo mật: trình duyệt chỉ gửi mã đơn (orderId). Server tự đọc đơn thật từ Firestore,
// nên người ngoài không bịa được đơn giả để đẩy vào POS365, và mỗi đơn chỉ đẩy 1 lần.

const FB_PROJECT = process.env.FIREBASE_PROJECT_ID || 'sisters-qr';
const FB_KEY = process.env.FIREBASE_API_KEY || 'AIzaSyAkXbyPGWkkWjfVQzDt4dUoWILe4B-ArNE';
const FS = `https://firestore.googleapis.com/v1/projects/${FB_PROJECT}/databases/(default)/documents`;

const BASE = (process.env.POS365_URL || '').replace(/\/+$/, '');
const USER = process.env.POS365_USER || '';
const PASS = process.env.POS365_PASS || '';

let session = null;
let productCache = null, productAt = 0;

// ---------- Firestore REST ----------
function fromFs(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFs);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromFs(x)]));
  return null;
}
function toFs(x) {
  if (x === null || x === undefined) return { nullValue: null };
  if (typeof x === 'boolean') return { booleanValue: x };
  if (typeof x === 'number') return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (typeof x === 'string') return { stringValue: x };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(toFs) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k, v]) => [k, toFs(v)])) } };
}
async function getOrder(id) {
  const r = await fetch(`${FS}/orders/${encodeURIComponent(id)}?key=${FB_KEY}`);
  if (!r.ok) throw new Error('Không tìm thấy đơn trên Firebase');
  const d = await r.json();
  return fromFs({ mapValue: { fields: d.fields } });
}
async function markOrder(id, pos365) {
  await fetch(`${FS}/orders/${encodeURIComponent(id)}?key=${FB_KEY}&updateMask.fieldPaths=pos365`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { pos365: toFs(pos365) } }),
  });
}

// ---------- POS365 ----------
async function login() {
  const url = `${BASE}/api/auth/credentials?Username=${encodeURIComponent(USER)}&Password=${encodeURIComponent(PASS)}&format=json`;
  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.SessionId) throw new Error('Đăng nhập POS365 thất bại – kiểm tra POS365_URL / USER / PASS');
  session = j.SessionId;
}
async function pos(path, opt = {}, retry = true) {
  if (!session) await login();
  const r = await fetch(BASE + path, {
    ...opt,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Cookie: `ss-id=${session}`, ...(opt.headers || {}) },
  });
  if (r.status === 401 && retry) { session = null; return pos(path, opt, false); }
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch (e) { j = { raw: text }; }
  if (!r.ok) throw new Error(`POS365 báo lỗi ${r.status}: ${text.slice(0, 300)}`);
  return j;
}
async function products() {
  if (productCache && Date.now() - productAt < 10 * 60e3) return productCache;
  const all = [];
  for (let skip = 0; skip < 5000; skip += 100) {
    const j = await pos(`/api/products?format=json&$top=100&$skip=${skip}`);
    const list = j.results || [];
    all.push(...list);
    if (list.length < 100 || (j.__count && all.length >= j.__count)) break;
  }
  productCache = all; productAt = Date.now();
  return all;
}
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '');
function findProduct(line, list) {
  if (line.posCode) {
    const byCode = list.find((p) => norm(p.Code) === norm(line.posCode));
    if (byCode) return byCode;
  }
  const n = line.name, sz = line.size;
  const tries = sz ? [`${n} ${sz}`, `${n} (${sz})`, `${n} - ${sz}`, `${n} ${sz.split(' ')[0]}`, n] : [n];
  for (const t of tries) {
    const hit = list.find((p) => norm(p.Name) === norm(t));
    if (hit) return hit;
  }
  return null;
}

function describe(o) {
  const where = o.type === 'dine' ? `Bàn ${o.table}` : o.type === 'ship' ? `Ship – ${o.customer?.name || ''} ${o.customer?.phone || ''} – ${o.customer?.address || ''}` : `Tới lấy – ${o.customer?.name || ''} ${o.customer?.phone || ''}`;
  return `Web Sisters #${o.code} · ${where}${o.note ? ' · ' + o.note : ''}`;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!BASE || !USER || !PASS) {
    return res.status(501).json({ ok: false, error: 'Chưa cài POS365_URL, POS365_USER, POS365_PASS trên Vercel' });
  }
  try {
    // Kiểm tra kết nối: /api/pos365?test=1
    if (req.method === 'GET') {
      const list = await products();
      return res.json({ ok: true, products: list.length, sample: list.slice(0, 30).map((p) => ({ Code: p.Code, Name: p.Name, Price: p.Price })) });
    }
    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'GET hoặc POST' });

    const orderId = (req.body && req.body.orderId) || '';
    if (!orderId) return res.status(400).json({ ok: false, error: 'Thiếu orderId' });
    const o = await getOrder(orderId);
    if (o.pos365?.id) return res.json({ ok: true, already: true, ...o.pos365 });
    if (o.status === 'cancelled') return res.status(400).json({ ok: false, error: 'Đơn đã huỷ' });

    const list = await products();
    const details = [], missing = [];
    for (const l of o.items || []) {
      const p = findProduct(l, list);
      if (!p) { missing.push(l.size ? `${l.name} (${l.size})` : l.name); continue; }
      const extra = [...(l.options || []), l.note ? 'Ghi chú: ' + l.note : ''].filter(Boolean).join(', ');
      details.push({ ProductId: p.Id, Code: p.Code, Name: p.Name, Price: l.unit, Quantity: l.qty, ...(extra ? { Description: extra } : {}) });
    }
    if (missing.length) {
      const error = 'POS365 chưa có món trùng tên: ' + missing.join('; ');
      await markOrder(orderId, { error, at: Date.now() });
      return res.status(422).json({ ok: false, error, missing });
    }

    let rooms = {};
    try { rooms = JSON.parse(process.env.POS365_ROOMS || '{}'); } catch (e) {}
    const order = {
      Id: 0, Code: '',
      PurchaseDate: new Date(o.createdAt || Date.now()).toISOString(),
      Status: Number(process.env.POS365_STATUS || 2),
      Discount: o.discount || 0,
      VAT: 0,
      ShippingCost: o.shipFee || 0,
      Total: o.total, TotalPayment: o.total, AmountReceived: o.total, ExcessCash: 0,
      Description: describe(o),
      AccountId: null,
      OrderDetails: details,
      ...(o.table && rooms[o.table] ? { RoomId: rooms[o.table] } : {}),
    };
    const r = await pos('/api/orders?format=json', { method: 'POST', body: JSON.stringify({ Order: order }) });
    const result = { id: r.Id ?? null, code: r.Code ?? '', at: Date.now() };
    await markOrder(orderId, result);
    return res.json({ ok: true, ...result });
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e.message || e) });
  }
}
