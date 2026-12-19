import { Coffee, Smartphone } from 'lucide-react';
import { Link } from 'react-router';
import { QrCodeSvg } from '../components/QrCodeSvg';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';

export default function InstallPwaPage() {
  const webUrl = typeof window !== 'undefined' ? window.location.origin : 'https://app.quancaphe.vn';

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-4 px-4 py-8">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-on-primary">
          <Coffee className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-xl font-bold">Cài đặt ứng dụng Quản lý Quán Cà Phê</h1>
          <p className="text-sm text-muted-foreground">
            Hướng dẫn thêm ứng dụng lên màn hình chính điện thoại (PWA) cho nhân sự nội bộ.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Smartphone className="h-4 w-4" aria-hidden="true" />
            Quét mã QR để mở trên điện thoại
          </CardTitle>
          <CardDescription>
            Mở camera điện thoại và quét mã QR bên dưới để truy cập trực tiếp hệ thống.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-3">
          <QrCodeSvg value={webUrl} size={180} label="Mã QR mở ứng dụng web nội bộ" />
          <code className="rounded bg-muted px-3 py-1 text-xs">{webUrl}</code>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">iPhone / iPad (Safari)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>1. Mở đường dẫn trên bằng trình duyệt <strong>Safari</strong>.</p>
            <p>2. Nhấn nút <strong>Chia sẻ (Share)</strong> ở thanh dưới cùng.</p>
            <p>3. Chọn <strong>Thêm vào MH chính (Add to Home Screen)</strong>.</p>
            <p>4. Nhấn <strong>Thêm</strong> ở góc trên bên phải để hoàn tất.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Android (Chrome)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>1. Mở đường dẫn trên bằng trình duyệt <strong>Google Chrome</strong>.</p>
            <p>2. Nhấn biểu tượng menu <strong>⋮</strong> ở góc trên bên phải.</p>
            <p>3. Chọn <strong>Cài đặt ứng dụng</strong> hoặc <strong>Thêm vào màn hình chính</strong>.</p>
            <p>4. Xác nhận <strong>Cài đặt</strong> để đưa biểu tượng ra màn hình chính.</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex justify-center pt-2">
        <Link
          to="/login"
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-6 text-sm font-semibold text-on-primary transition-colors hover:bg-secondary"
        >
          Đi tới trang Đăng nhập
        </Link>
      </div>
    </main>
  );
}
