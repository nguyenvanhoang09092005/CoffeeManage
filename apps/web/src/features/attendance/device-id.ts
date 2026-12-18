const DEVICE_STORAGE_KEY = 'cafe_erp_attendance_device_id';

function generateRandomDeviceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `dev-${crypto.randomUUID()}`;
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `dev-${hex}`;
}

export function getOrCreateLocalDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_STORAGE_KEY);
    if (existing && existing.trim().length >= 4) {
      return existing.trim();
    }
    const created = generateRandomDeviceId();
    window.localStorage.setItem(DEVICE_STORAGE_KEY, created);
    return created;
  } catch {
    return generateRandomDeviceId();
  }
}

export function getDefaultDeviceLabel(): string {
  if (typeof navigator === 'undefined') {
    return 'Thiết bị web';
  }
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) return 'iPhone (PWA)';
  if (/iPad/i.test(ua)) return 'iPad (PWA)';
  if (/Android/i.test(ua)) return 'Android (PWA)';
  return 'Trình duyệt máy tính';
}
