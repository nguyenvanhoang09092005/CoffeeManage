import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import tls from 'node:tls';

export interface InviteEmailPayload {
  to: string;
  fullName: string;
  shopName: string;
  confirmUrl: string;
  webBaseUrl: string;
  installUrl: string;
  appDownloadUrl?: string;
  expiresHours: number;
}

export interface EmailSendResult {
  provider: 'mock' | 'smtp';
  messageId: string;
  filePath?: string;
}

export interface EmailProvider {
  sendInviteEmail(payload: InviteEmailPayload): Promise<EmailSendResult>;
}

export function buildInviteEmailContent(payload: InviteEmailPayload): {
  subject: string;
  text: string;
  html: string;
} {
  const safeName = payload.fullName.replace(/[<>]/g, '');
  const safeShop = payload.shopName.replace(/[<>]/g, '');
  const subject = `[${safeShop}] Mời kích hoạt tài khoản nhân sự`;

  const lines = [
    `Xin chào ${safeName},`,
    '',
    `Chào mừng bạn tham gia hệ thống nội bộ ${safeShop}.`,
    `Vui lòng xác nhận email trong vòng ${payload.expiresHours} giờ (liên kết dùng một lần):`,
    payload.confirmUrl,
    '',
    `Truy cập ứng dụng web: ${payload.webBaseUrl}`,
    `Hướng dẫn cài đặt ứng dụng lên màn hình chính (iPhone/Android): ${payload.installUrl}`,
    ...(payload.appDownloadUrl ? [`Tải ứng dụng di động: ${payload.appDownloadUrl}`] : []),
    '',
    'Lưu ý bảo mật: Mật khẩu ban đầu do quản lý cung cấp trực tiếp, bạn sẽ phải đổi ở lần đăng nhập đầu.',
    'Email này không bao giờ chứa mật khẩu của bạn.',
  ];

  const html = `<!doctype html>
<html lang="vi">
<body style="font-family:sans-serif;line-height:1.5;color:#1f2937;max-width:560px;margin:0 auto;padding:24px;">
  <h2 style="margin:0 0 12px;">Xin chào ${safeName},</h2>
  <p>Chào mừng bạn tham gia hệ thống nội bộ <strong>${safeShop}</strong>.</p>
  <p>Vui lòng bấm nút bên dưới để xác nhận email (liên kết có hiệu lực tối đa ${payload.expiresHours} giờ, chỉ dùng một lần):</p>
  <p style="margin:20px 0;">
    <a href="${payload.confirmUrl}" style="display:inline-block;padding:12px 20px;background:#3e2723;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">
      Xác nhận email
    </a>
  </p>
  <p>Truy cập hệ thống web: <a href="${payload.webBaseUrl}">${payload.webBaseUrl}</a></p>
  <p>Hướng dẫn cài đặt lên màn hình chính (PWA iPhone/Android): <a href="${payload.installUrl}">${payload.installUrl}</a></p>
  ${payload.appDownloadUrl ? `<p>Tải ứng dụng di động: <a href="${payload.appDownloadUrl}">${payload.appDownloadUrl}</a></p>` : ''}
  <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;" />
  <p style="font-size:13px;color:#4b5563;">
    Mật khẩu ban đầu do quản lý cung cấp trực tiếp, bạn sẽ phải đổi ở lần đăng nhập đầu.
  </p>
</body>
</html>`;

  return { subject, text: lines.join('\n'), html };
}

/**
 * Development & test mock email provider: writes rendered invite email to tmp/emails/
 * without sending over network and never storing passwords.
 */
export class MockFileEmailProvider implements EmailProvider {
  private readonly outDir: string;

  constructor(outDir = path.resolve(process.cwd(), 'tmp', 'emails')) {
    this.outDir = outDir;
  }

  async sendInviteEmail(payload: InviteEmailPayload): Promise<EmailSendResult> {
    await fs.mkdir(this.outDir, { recursive: true });
    const messageId = `mock-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const content = buildInviteEmailContent(payload);
    const safeEmail = payload.to.replace(/[^a-zA-Z0-9._-]/g, '_');
    const filePath = path.join(this.outDir, `${messageId}-${safeEmail}.json`);

    await fs.writeFile(
      filePath,
      JSON.stringify(
        {
          id: messageId,
          to: payload.to,
          subject: content.subject,
          text: content.text,
          html: content.html,
          confirmUrl: payload.confirmUrl,
          webBaseUrl: payload.webBaseUrl,
          installUrl: payload.installUrl,
          sentAt: new Date().toISOString(),
        },
        null,
        2,
      ),
      'utf8',
    );

    return { provider: 'mock', messageId, filePath };
  }
}

export interface SmtpConfig {
  host: string;
  port: number;
  user?: string;
  pass?: string;
  from: string;
}

/**
 * Minimal SMTP adapter using Node built-in net/tls (zero extra dependency).
 * Supports SMTPS (port 465) and plain/AUTH LOGIN SMTP on custom relays.
 */
export class SmtpEmailProvider implements EmailProvider {
  private readonly cfg: SmtpConfig;

  constructor(cfg: SmtpConfig) {
    this.cfg = cfg;
  }

  async sendInviteEmail(payload: InviteEmailPayload): Promise<EmailSendResult> {
    const content = buildInviteEmailContent(payload);
    const messageId = `smtp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const rawMsg = [
      `From: ${this.cfg.from}`,
      `To: ${payload.to}`,
      `Subject: =?UTF-8?B?${Buffer.from(content.subject, 'utf8').toString('base64')}?=`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(content.html, 'utf8').toString('base64'),
      '',
      '.',
    ].join('\r\n');

    await new Promise<void>((resolve, reject) => {
      const socket =
        this.cfg.port === 465
          ? tls.connect({ host: this.cfg.host, port: this.cfg.port, servername: this.cfg.host })
          : net.connect({ host: this.cfg.host, port: this.cfg.port });

      socket.setTimeout(10_000, () => {
        socket.destroy(new Error('SMTP timeout'));
      });

      const commands: string[] = [
        'EHLO localhost',
        ...(this.cfg.user && this.cfg.pass
          ? [
              'AUTH LOGIN',
              Buffer.from(this.cfg.user, 'utf8').toString('base64'),
              Buffer.from(this.cfg.pass, 'utf8').toString('base64'),
            ]
          : []),
        `MAIL FROM:<${this.cfg.from}>`,
        `RCPT TO:<${payload.to}>`,
        'DATA',
        rawMsg,
        'QUIT',
      ];

      let idx = 0;
      let buffer = '';

      socket.on('error', (err) => reject(err));
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        if (!buffer.endsWith('\r\n')) return;
        const lastLine = buffer.trim().split('\r\n').pop() ?? '';
        const code = Number(lastLine.slice(0, 3));
        buffer = '';

        if (code >= 400) {
          socket.destroy();
          reject(new Error(`SMTP rejected with code ${code}`));
          return;
        }

        if (idx >= commands.length) {
          socket.end();
          resolve();
          return;
        }

        const nextCmd = commands[idx]!;
        idx += 1;
        socket.write(`${nextCmd}\r\n`);
      });
    });

    return { provider: 'smtp', messageId };
  }
}

export function createEmailProvider(cfg: {
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  smtpFrom?: string;
  mockOutDir?: string;
}): EmailProvider {
  if (cfg.smtpHost && cfg.smtpFrom) {
    return new SmtpEmailProvider({
      host: cfg.smtpHost,
      port: cfg.smtpPort ?? 587,
      user: cfg.smtpUser,
      pass: cfg.smtpPass,
      from: cfg.smtpFrom,
    });
  }
  return new MockFileEmailProvider(cfg.mockOutDir);
}
