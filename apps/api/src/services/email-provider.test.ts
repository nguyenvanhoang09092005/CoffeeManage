import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildInviteEmailContent, MockFileEmailProvider } from './email-provider.js';

describe('EmailProvider & Vietnamese invite template (G4)', () => {
  it('renders invite email with confirm link, web link, /install link, and NO password', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cafe-mail-'));
    const provider = new MockFileEmailProvider(tmpDir);

    const res = await provider.sendInviteEmail({
      to: 'staff@quan.vn',
      fullName: 'Nguyễn Văn A',
      shopName: 'Quán Cà Phê Nội Bộ',
      confirmUrl: 'https://app.quan.vn/auth/confirm?token_hash=abc123&type=invite',
      webBaseUrl: 'https://app.quan.vn',
      installUrl: 'https://app.quan.vn/install',
      expiresHours: 24,
    });

    expect(res.provider).toBe('mock');
    expect(res.filePath).toBeTruthy();

    const saved = JSON.parse(await fs.readFile(res.filePath!, 'utf8')) as {
      text: string;
      html: string;
      confirmUrl: string;
      installUrl: string;
    };

    expect(saved.html).toContain('Xác nhận email');
    expect(saved.html).toContain('https://app.quan.vn/install');
    expect(saved.html).toContain('https://app.quan.vn');
    expect(saved.text).toContain('Mật khẩu ban đầu do quản lý cung cấp trực tiếp');
    expect(saved.text).not.toContain('TempPass');

    const content = buildInviteEmailContent({
      to: 'a@b.vn',
      fullName: 'Test',
      shopName: 'Cafe',
      confirmUrl: 'https://app.quan.vn/auth/confirm?token=1',
      webBaseUrl: 'https://app.quan.vn',
      installUrl: 'https://app.quan.vn/install',
      appDownloadUrl: 'https://download.quan.vn/app',
      expiresHours: 24,
    });
    expect(content.html).toContain('https://download.quan.vn/app');

    await fs.rm(tmpDir, { recursive: true, force: true });
  });
});
