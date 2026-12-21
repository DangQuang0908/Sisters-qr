# Sisters Tavern & Pizzeria – Web gọi món QR

## 3 trang
| Trang | Dùng cho | Link |
|---|---|---|
| `index.html` | Khách gọi món | Quét QR bàn → `index.html?ban=A1` · Không có `?ban` → chọn Giao hàng / Tới lấy / Ăn tại quán |
| `bep.html` | Bếp (tablet / máy tính) | Chuông kêu liên tục khi có đơn chưa nhận. Bếp bấm **5p / 7p / 10p / 15p / 20p / 30p** để nhận đơn → khách thấy "còn ~X phút". Có nút **+5p** nếu cần thêm thời gian |
| `admin.html` | Chủ quán / thu ngân | PIN mặc định **1234**. Sơ đồ bàn, đơn hàng, sửa thực đơn / báo hết món, in QR, doanh thu, cài đặt |

Bàn: Tầng trệt **A1–A8**, quầy bar **B1–B3**, lầu 1 **C1–C8**.

## Quy tắc tính tiền
- **Tới lấy:** giảm 10% tổng tiền pizza (kể cả phần thêm trên pizza; không áp cho combo trưa). Đổi % trong Cài đặt.
- **Giao hàng:** phí ship theo bảng của quán, tính trên tiền hàng, tối đa 5 km:

| Hoá đơn | <1,5km | 1,5–3km | 3–5km |
|---|---|---|---|
| <300K | Free | 15K | 20K |
| 300–400K | Free | 10K | 15K |
| 400–500K | Free | 5K | 10K |
| 500–700K | Free | Free | 10K |
| ≥700K | Free | Free | Free |

Có Google Maps (xem bên dưới): khách gõ địa chỉ có gợi ý, bấm "Dùng vị trí hiện tại" (GPS) hoặc ghim trên bản đồ → web tự tính **quãng đường lái xe thật** từ quán và tự ra phí ship. Admin có nút **Chỉ đường Google Maps** cho shipper.
Chưa có Google Maps: khách tự chọn khoảng cách.
- **Combo trưa 445K:** chỉ gọi được Thứ 2–Thứ 6, 11:00–16:00.

## Chạy thử ngay (chưa cần Firebase)
Để trống `js/config.js` → **chế độ thử**: dữ liệu lưu trên trình duyệt. Mở 3 tab (khách, bếp, admin) trên **cùng một máy** là thấy realtime.
Lưu ý: phải mở qua web server (Vercel, hoặc extension *Live Server* trong VS Code), không mở file trực tiếp bằng double-click.

## Chạy thật (nhiều điện thoại cùng lúc) – Firebase
1. https://console.firebase.google.com → tạo project → **Firestore Database** → Create database.
2. Project settings → Your apps → **Web** → copy `firebaseConfig` dán vào `js/config.js`.
3. Firestore → Rules, dán tạm:
```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    match /orders/{id} { allow read, create, update: if true; }
    match /calls/{id}  { allow read, create, update: if true; }
    match /config/{id} { allow read, write: if true; }
  }
}
```
⚠️ Rules này mở cho mọi người và PIN admin chỉ kiểm tra trên trình duyệt. Dùng thật lâu dài nên thêm Firebase Authentication cho admin/bếp.

## Bật Google Maps (tự biết vị trí khách)
1. https://console.cloud.google.com → tạo project → bật **Billing** (Google yêu cầu thẻ, có hạn mức miễn phí hàng tháng).
2. APIs & Services → Library → bật 4 API: **Maps JavaScript API**, **Places API (New)**, **Routes API**, **Geocoding API**.
   (Web dùng API mới; các API cũ như Distance Matrix không mở được cho project mới.)
3. Credentials → Create API key → **Restrict key**: Website restrictions → thêm `https://ten-web-cua-ban.vercel.app/*`; API restrictions → chọn 4 API trên.
4. Dán key vào `GOOGLE_MAPS_API_KEY` trong `js/config.js`.
5. Admin → Cài đặt → dán toạ độ quán (mở Google Maps, nhấn giữ đúng chỗ quán → bấm dòng toạ độ để copy) → Lưu.
Nếu Google Maps lỗi / hết hạn mức, web tự quay về cách cho khách chọn khoảng cách.

## Đưa lên Vercel
Upload cả thư mục lên GitHub repo → Import vào Vercel (Framework: **Other**, không cần build). Sau đó vào admin → **Mã QR bàn** → dán link Vercel thật → In tất cả.

## POS365 – tự tạo hoá đơn khi thanh toán
Web đăng nhập vào POS365 bằng một tài khoản của quán rồi tạo hoá đơn qua API của POS365.
1. Trong POS365, nên tạo **1 tài khoản nhân viên riêng** cho web (vd: `web`), có quyền bán hàng.
2. Vercel → project → **Settings → Environment Variables**, thêm:
   - `POS365_URL` = địa chỉ POS365 của quán, vd `https://sisters.pos365.vn`
   - `POS365_USER` = tên đăng nhập
   - `POS365_PASS` = mật khẩu
   rồi vào **Deployments → Redeploy**.
3. Admin → Cài đặt → **Kiểm tra kết nối POS365**. Thấy ✅ và số món là được.
4. **Tên món phải giống tên trên POS365.** Món có size (pizza M/L…) sẽ tìm "Tên + size" (vd `Margherita L`). Nếu tên khác, điền **Mã POS** (mã hàng trên POS365) cho món đó trong admin → Thực đơn → Lưu.
5. Bật **Gửi đơn sang POS365** → Lưu cài đặt.

Từ đó, mỗi lần bấm **Đã thanh toán** (theo bàn hoặc theo đơn), hoá đơn tự lên POS365 và đơn trên web hiện `POS365 ✓ mã hoá đơn`. Lỗi (vd thiếu món) thì hiện `POS365 lỗi` + lý do, sửa xong bấm **Gửi POS365** để gửi lại. Mỗi đơn chỉ gửi 1 lần.

Tuỳ chọn: `POS365_ROOMS` = `{"A1":101,"A2":102}` để gắn đúng bàn bên POS365 (Id phòng/bàn lấy trong POS365); `POS365_STATUS` = trạng thái hoá đơn (mặc định 2 theo tài liệu POS365).
Mật khẩu POS365 chỉ nằm trên server Vercel, không lộ ra trang web.

## Sửa thực đơn
Sửa nhanh trong admin → Thực đơn (giá, tên, hết món, thêm/xoá). Muốn sửa tuỳ chọn (sốt, size, độ chín…) thì sửa `js/menu-data.js` rồi bấm "Khôi phục menu gốc".
Giá từng loại **bia thủ công** là ước lượng (menu in theo khoảng giá) – kiểm tra lại.
