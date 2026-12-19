import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';

export default function AuthConfirmPage() {
  const [params] = useSearchParams();
  const [status, setStatus] = useState<'checking' | 'ok' | 'error'>('checking');
  const [message, setMessage] = useState('Đang xác nhận liên kết email của bạn...');

  useEffect(() => {
    const errorCode = params.get('error') || params.get('error_code');
    const errorDesc = params.get('error_description');
    if (errorCode) {
      setStatus('error');
      setMessage(
        errorDesc?.toLowerCase().includes('expired')
          ? 'Liên kết xác nhận đã hết hạn hoặc đã được sử dụng. Vui lòng liên hệ Quản lý / Admin để gửi lại lời mời.'
          : 'Không thể xác nhận email từ liên kết này. Vui lòng yêu cầu gửi lại lời mời mới.',
      );
      return;
    }

    setStatus('ok');
    setMessage(
      'Xác nhận email thành công! Bạn có thể đăng nhập bằng mật khẩu ban đầu do quản lý cung cấp và đổi sang mật khẩu mới.',
    );
  }, [params]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md items-center justify-center px-4">
      <Card className="w-full">
        <CardHeader>
          <div className="mb-1 flex items-center gap-2">
            {status === 'error' ? (
              <ShieldAlert className="h-5 w-5 text-destructive" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-5 w-5 text-accent" aria-hidden="true" />
            )}
            <CardTitle className="text-lg">
              {status === 'error' ? 'Liên kết không hợp lệ' : 'Xác nhận tài khoản'}
            </CardTitle>
          </div>
          <CardDescription>{message}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Link
            to="/login"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary transition-colors hover:bg-secondary"
          >
            Đăng nhập ngay
          </Link>
          <Link
            to="/install"
            className="inline-flex min-h-10 w-full items-center justify-center rounded-lg border border-border px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted"
          >
            Hướng dẫn cài ứng dụng lên điện thoại
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}
