const CLOUDINARY_HOST = 'res.cloudinary.com';
const UPLOAD_MARKER = '/image/upload/';

export const ALLOWED_MENU_IMAGE_FORMATS = ['jpg', 'jpeg', 'png', 'webp'] as const;
export type AllowedMenuImageFormat = (typeof ALLOWED_MENU_IMAGE_FORMATS)[number];
export const MAX_MENU_IMAGE_BYTES = 20 * 1024 * 1024;

export interface CloudinaryTransformOptions {
  height?: number;
  crop?: 'limit' | 'fill';
}

export function buildCloudinaryMenuUrl(
  rawUrl: string | null | undefined,
  width = 320,
  options?: CloudinaryTransformOptions,
): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' || parsed.hostname !== CLOUDINARY_HOST) {
    return null;
  }

  const markerIndex = parsed.pathname.indexOf(UPLOAD_MARKER);
  if (markerIndex === -1) {
    return null;
  }

  const safeWidth = Math.max(64, Math.min(1200, Math.trunc(width)));
  const prefix = parsed.pathname.slice(0, markerIndex + UPLOAD_MARKER.length);
  const rest = parsed.pathname.slice(markerIndex + UPLOAD_MARKER.length);

  if (rest.startsWith('f_auto,q_auto') || rest.startsWith('w_')) {
    return `${parsed.origin}${prefix}${rest}`;
  }

  if (options?.crop === 'fill' && options.height) {
    const safeHeight = Math.max(64, Math.min(1200, Math.trunc(options.height)));
    return `${parsed.origin}${prefix}w_${safeWidth},h_${safeHeight},c_fill,f_auto,q_auto/${rest}`;
  }

  return `${parsed.origin}${prefix}f_auto,q_auto,w_${safeWidth},c_limit/${rest}`;
}

const MIME_TO_FORMAT: Record<string, AllowedMenuImageFormat> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export type ImageValidationResult =
  | { ok: true; format: AllowedMenuImageFormat; size: number }
  | { ok: false; message: string };

export function validateMenuImageFile(file: File): ImageValidationResult {
  if (file.size <= 0) {
    return { ok: false, message: 'Tệp ảnh rỗng.' };
  }
  if (file.size > MAX_MENU_IMAGE_BYTES) {
    return { ok: false, message: 'Ảnh vượt quá giới hạn 20 MB.' };
  }
  const byMime = MIME_TO_FORMAT[file.type.toLowerCase()];
  const ext = file.name.split('.').pop()?.toLowerCase();
  const format =
    byMime ??
    (ext && (ALLOWED_MENU_IMAGE_FORMATS as readonly string[]).includes(ext)
      ? (ext as AllowedMenuImageFormat)
      : null);

  if (!format) {
    return { ok: false, message: 'Chỉ chấp nhận ảnh định dạng JPG, PNG hoặc WebP.' };
  }

  return { ok: true, format, size: file.size };
}
