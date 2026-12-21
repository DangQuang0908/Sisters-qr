// ===== Lớp dữ liệu realtime: Firebase Firestore hoặc chế độ thử (localStorage) =====
import { FIREBASE_CONFIG } from './config.js';

const useFirebase = !!(FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey);

function createLocalStore() {
  const mem = {};
  const read = (k) => {
    try { const v = localStorage.getItem('st_' + k); return v ? JSON.parse(v) : null; }
    catch (e) { return mem[k] ?? null; }
  };
  const writeRaw = (k, v) => {
    mem[k] = v;
    try { localStorage.setItem('st_' + k, JSON.stringify(v)); } catch (e) {}
  };
  const subs = { orders: new Set(), menu: new Set(), settings: new Set(), calls: new Set() };
  const get = (k) => (k === 'orders' || k === 'calls' ? read(k) || [] : read(k));
  const emit = (k) => subs[k]?.forEach((f) => f(get(k)));
  let bc = null;
  try { bc = new BroadcastChannel('sisters-tavern'); bc.onmessage = (e) => emit(e.data); } catch (e) {}
  window.addEventListener('storage', (e) => { if (e.key && e.key.startsWith('st_')) emit(e.key.slice(3)); });
  const write = (k, v) => { writeRaw(k, v); emit(k); try { bc && bc.postMessage(k); } catch (e) {} };
  const watch = (k, cb) => { subs[k].add(cb); cb(get(k)); return () => subs[k].delete(cb); };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  return {
    mode: 'local',
    watchOrders: (cb) => watch('orders', cb),
    watchOrdersByIds: (ids, cb) => watch('orders', (all) => cb(all.filter((o) => ids.includes(o.id)))),
    async addOrder(o) { const id = uid(); write('orders', [...get('orders'), { ...o, id }]); return id; },
    async updateOrder(id, patch) {
      write('orders', get('orders').map((o) => (o.id === id ? { ...o, ...patch, updatedAt: Date.now() } : o)));
    },
    watchMenu: (cb) => watch('menu', (m) => cb(m?.items || null)),
    async saveMenu(items) { write('menu', { items, updatedAt: Date.now() }); },
    watchSettings: (cb) => watch('settings', cb),
    async saveSettings(s) { write('settings', s); },
    watchCalls: (cb) => watch('calls', cb),
    async addCall(c) { write('calls', [...get('calls'), { ...c, id: uid() }]); },
    async updateCall(id, patch) { write('calls', get('calls').map((c) => (c.id === id ? { ...c, ...patch } : c))); },
    async clearAll() { ['orders', 'calls'].forEach((k) => write(k, [])); },
  };
}

async function createFirebaseStore() {
  const V = '10.12.2';
  const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
  const fs = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`);
  const { getFirestore, collection, doc, addDoc, updateDoc, setDoc, onSnapshot, query, where, orderBy, limit, documentId } = fs;
  const db = getFirestore(initializeApp(FIREBASE_CONFIG));
  const since = () => Date.now() - 2 * 24 * 3600 * 1000; // 2 ngày gần nhất
  const list = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

  return {
    mode: 'firebase',
    watchOrders: (cb) => onSnapshot(query(collection(db, 'orders'), where('createdAt', '>=', since()), orderBy('createdAt', 'desc'), limit(500)), (s) => cb(list(s))),
    watchOrdersByIds: (ids, cb) => {
      if (!ids.length) { cb([]); return () => {}; }
      return onSnapshot(query(collection(db, 'orders'), where(documentId(), 'in', ids.slice(-10))), (s) => cb(list(s)));
    },
    async addOrder(o) { const r = await addDoc(collection(db, 'orders'), o); return r.id; },
    async updateOrder(id, patch) { await updateDoc(doc(db, 'orders', id), { ...patch, updatedAt: Date.now() }); },
    watchMenu: (cb) => onSnapshot(doc(db, 'config', 'menu'), (d) => cb(d.exists() ? d.data().items : null)),
    async saveMenu(items) { await setDoc(doc(db, 'config', 'menu'), { items, updatedAt: Date.now() }); },
    watchSettings: (cb) => onSnapshot(doc(db, 'config', 'settings'), (d) => cb(d.exists() ? d.data() : null)),
    async saveSettings(s) { await setDoc(doc(db, 'config', 'settings'), s); },
    watchCalls: (cb) => onSnapshot(query(collection(db, 'calls'), where('createdAt', '>=', since())), (s) => cb(list(s))),
    async addCall(c) { await addDoc(collection(db, 'calls'), c); },
    async updateCall(id, patch) { await updateDoc(doc(db, 'calls', id), patch); },
    async clearAll() { alert('Ở chế độ Firebase, hãy xoá dữ liệu trong Firebase Console.'); },
  };
}

async function pick() {
  if (!useFirebase) return createLocalStore();
  try { return await createFirebaseStore(); }
  catch (e) { console.error('Không kết nối được Firebase, chuyển sang chế độ thử:', e); return createLocalStore(); }
}
export const store = await pick();

// ----- POS365 (qua /api/pos365 trên Vercel) -----
export async function pushToPOS365(orderId) {
  try {
    const r = await fetch('/api/pos365', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId }) });
    return await r.json();
  } catch (e) { return { ok: false, error: 'Không gọi được /api/pos365: ' + e }; }
}
export async function testPOS365() {
  try { const r = await fetch('/api/pos365?test=1'); return await r.json(); }
  catch (e) { return { ok: false, error: 'Không gọi được /api/pos365 (chỉ chạy được trên Vercel): ' + e }; }
}
