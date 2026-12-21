// ===== CẤU HÌNH FIREBASE =====
// Để TRỐNG apiKey  -> web chạy "chế độ thử": dữ liệu lưu trên trình duyệt này,
//                     các tab khách / bếp / admin mở trên CÙNG một máy vẫn thấy nhau realtime.
// Điền cấu hình Firebase -> chạy thật: mọi điện thoại, máy bếp, máy admin đồng bộ realtime.
// (Firebase Console -> Project settings -> Your apps -> Web app -> firebaseConfig)

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAkXbyPGWkkWjfVQzDt4dUoWILe4B-ArNE',
  authDomain: 'sisters-qr.firebaseapp.com',
  projectId: 'sisters-qr',
  storageBucket: 'sisters-qr.firebasestorage.app',
  messagingSenderId: '1085776440721',
  appId: '1:1085776440721:web:35163464f12f4121963e30',
  measurementId: 'G-VBLW6FREJQ',
};

// ===== GOOGLE MAPS =====
// Có key -> khách đặt ship sẽ gõ địa chỉ có gợi ý của Google Maps / ghim trên bản đồ / dùng GPS,
//           web tự tính quãng đường LÁI XE thật tới quán và tự ra phí ship.
// Để trống -> khách tự chọn khoảng cách (dưới 1,5 km / 1,5–3 km / 3–5 km).
// Cần bật trong Google Cloud: Maps JavaScript API, Places API (New), Routes API, Geocoding API.
export const GOOGLE_MAPS_API_KEY = '';
