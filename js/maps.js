// ===== Google Maps: gợi ý địa chỉ, ghim vị trí, tính quãng đường lái xe =====
// Dùng API mới (Places API New + Routes API) vì bản cũ không mở được cho dự án Google Cloud mới.
import { GOOGLE_MAPS_API_KEY } from './config.js';

let loading = null;
export const hasMapsKey = () => !!GOOGLE_MAPS_API_KEY;

export function loadMaps() {
  if (!hasMapsKey()) return Promise.reject(new Error('Chưa có Google Maps API key'));
  if (window.google?.maps?.importLibrary) return Promise.resolve(window.google.maps);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const timer = setTimeout(() => { loading = null; reject(new Error('Tải Google Maps quá lâu')); }, 15000);
    window.__sistersMapsReady = () => { clearTimeout(timer); resolve(window.google.maps); };
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_API_KEY)}&v=weekly&language=vi&region=VN&loading=async&callback=__sistersMapsReady`;
    s.async = true;
    s.onerror = () => { clearTimeout(timer); loading = null; reject(new Error('Không tải được Google Maps')); };
    document.head.appendChild(s);
  });
  return loading;
}

/** Quãng đường lái xe thật (xe máy/ô tô) từ quán tới khách. Trả về { km, min } */
export async function drivingDistance(from, to) {
  const { RouteMatrix } = await google.maps.importLibrary('routes');
  const res = await RouteMatrix.computeRouteMatrix({
    origins: [from],
    destinations: [to],
    travelMode: 'DRIVING',
    fields: ['distanceMeters', 'durationMillis', 'condition'],
  });
  const it = res?.matrix?.rows?.[0]?.items?.[0];
  if (!it || it.distanceMeters == null) throw new Error('Không tìm được đường đi');
  return { km: it.distanceMeters / 1000, min: it.durationMillis ? Math.round(it.durationMillis / 60000) : null };
}

export async function reverseGeocode(pos) {
  const { Geocoder } = await google.maps.importLibrary('geocoding');
  const { results } = await new Geocoder().geocode({ location: pos });
  return results?.[0]?.formatted_address || '';
}

/**
 * Gắn ô gợi ý địa chỉ + bản đồ có ghim kéo được.
 * onPick({lat,lng}, address) được gọi khi khách chọn gợi ý, kéo ghim hoặc chạm vào bản đồ.
 */
export async function mountPicker({ acHost, mapHost, center, start, onPick }) {
  const [{ Map }, { PlaceAutocompleteElement }, { Marker }] = await Promise.all([
    google.maps.importLibrary('maps'),
    google.maps.importLibrary('places'),
    google.maps.importLibrary('marker'),
  ]);
  const map = new Map(mapHost, {
    center: start || center, zoom: start ? 16 : 14,
    disableDefaultUI: true, zoomControl: true, gestureHandling: 'greedy', clickableIcons: false,
  });
  // ghim quán
  new Marker({ map, position: center, title: 'Sisters Tavern & Pizzeria', label: { text: 'S', color: '#fff', fontWeight: '700' } });
  // ghim khách
  const pin = new Marker({ map, position: start || null, draggable: true, title: 'Vị trí giao hàng' });
  const moveTo = (pos, zoom = true) => { pin.setPosition(pos); map.panTo(pos); if (zoom) map.setZoom(17); };

  const ac = new PlaceAutocompleteElement({
    includedRegionCodes: ['vn'],
    locationBias: { center, radius: 8000 },
  });
  ac.setAttribute('placeholder', 'Gõ địa chỉ để Google Maps gợi ý…');
  acHost.innerHTML = '';
  acHost.appendChild(ac);
  ac.addEventListener('gmp-select', async ({ placePrediction }) => {
    const place = placePrediction.toPlace();
    await place.fetchFields({ fields: ['location', 'formattedAddress', 'displayName'] });
    const pos = place.location.toJSON();
    moveTo(pos);
    onPick(pos, place.formattedAddress || place.displayName || '');
  });

  const pickPoint = async (latLng) => {
    const pos = latLng.toJSON();
    moveTo(pos, false);
    let addr = '';
    try { addr = await reverseGeocode(pos); } catch (e) {}
    onPick(pos, addr);
  };
  pin.addListener('dragend', (e) => pickPoint(e.latLng));
  map.addListener('click', (e) => pickPoint(e.latLng));

  return { moveTo };
}

export const directionsUrl = (lat, lng, address) =>
  lat != null && lng != null
    ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address || '')}`;

/** Đọc toạ độ từ chuỗi "10.77, 106.70" hoặc link Google Maps có "@10.77,106.70" */
export function parseLatLng(text) {
  const m = String(text || '').match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  return m ? { lat: +m[1], lng: +m[2] } : null;
}
