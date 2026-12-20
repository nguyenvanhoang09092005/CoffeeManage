import { createHash } from 'node:crypto';

export const MENU_IMAGE_ALLOWED_FORMATS = ['jpg', 'jpeg', 'png', 'webp'] as const;
export type MenuImageFormat = (typeof MENU_IMAGE_ALLOWED_FORMATS)[number];
export const MENU_IMAGE_MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export interface SignedCloudinaryUpload {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  allowedFormats: readonly MenuImageFormat[];
  maxFileSize: number;
  uploadUrl: string;
}

export function buildMenuUploadFolder(branchId: string): string {
  return `cafe-erp/menu/${branchId}`;
}

export function signCloudinaryMenuUpload(
  config: CloudinaryConfig,
  branchId: string,
  nowMs: number = Date.now(),
): SignedCloudinaryUpload {
  const timestamp = Math.floor(nowMs / 1000);
  const folder = buildMenuUploadFolder(branchId);
  const allowedFormatsCsv = MENU_IMAGE_ALLOWED_FORMATS.join(',');

  // Cloudinary signature spec: sort signed parameters alphabetically by key, join as k=v&, append apiSecret, SHA-1 hex
  const paramsToSign: Array<[string, string]> = [
    ['allowed_formats', allowedFormatsCsv],
    ['folder', folder],
    ['timestamp', String(timestamp)],
  ];
  const serialized = paramsToSign.map(([key, value]) => `${key}=${value}`).join('&');
  const signature = createHash('sha1')
    .update(`${serialized}${config.apiSecret}`)
    .digest('hex');

  return {
    cloudName: config.cloudName,
    apiKey: config.apiKey,
    timestamp,
    signature,
    folder,
    allowedFormats: MENU_IMAGE_ALLOWED_FORMATS,
    maxFileSize: MENU_IMAGE_MAX_FILE_SIZE_BYTES,
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/upload`,
  };
}
