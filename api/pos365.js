// Vercel Serverless Function: /api/pos365
// Nhận đơn từ web và gửi sang POS365 để tạo hoá đơn.
// ⚠️ POS365 chưa công khai tài liệu API. Khi có tài liệu + API key từ POS365:
//   1. Vercel -> Project -> Settings -> Environment Variables: thêm POS365_API_KEY, POS365_BASE_URL
//   2. Sửa phần TODO bên dưới theo đúng tài liệu (endpoint tạo đơn, mã món, mã bàn…)
//   3. Bật "Gửi đơn sang POS365" trong admin -> Cài đặt

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });
  const key = process.env.POS365_API_KEY;
  const base = process.env.POS365_BASE_URL;
  if (!key || !base) return res.status(501).json({ ok: false, error: 'Chưa cấu hình POS365' });

  const order = req.body;
  try {
    // TODO: đổi theo tài liệu API thật của POS365
    const r = await fetch(`${base}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        table: order.table,
        note: order.note,
        items: order.items.map((l) => ({ name: l.name, size: l.size, options: l.options, quantity: l.qty, price: l.unit })),
        discount: order.discount,
        shippingFee: order.shipFee,
        total: order.total,
      }),
    });
    const data = await r.json().catch(() => ({}));
    return res.status(r.ok ? 200 : 502).json({ ok: r.ok, data });
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e) });
  }
}
