import { ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import { useAuth } from '../auth/auth-context';
import { getHomePathForRole } from '../auth/role-home';
import type { TotpEnrollmentResult } from '../auth/types';
import { Alert } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';

export function MfaPage() {
  const { state, enrollTotp, verifyTotp, signOut } = useAuth();
  const [enrollment, setEnrollment] = useState<TotpEnrollmentResult | null>(null);
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isEnrollMode = state.status === 'mfa_enroll';

  useEffect(() => {
    if (!isEnrollMode) return;
    let active = true;

    async function startEnroll() {
      setEnrollError(null);
      try {
        const result = await enrollTotp();
        if (active) {
          setEnrollment(result);
        }
      } catch {
        if (active) {
          setEnrollError('Không thể tạo mã QR xác thực hai lớp. Vui lòng thử lại.');
        }
      }
    }

    void startEnroll();
    return () => {
      active = false;
    };
  }, [isEnrollMode, enrollTotp]);

  if (state.status === 'loading') {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background px-4">
        <p className="text-sm text-muted-foreground">Đang kiểm tra bảo mật...</p>
      </main>
    );
  }

  if (state.status === 'unauthenticated') {
    return <Navigate to="/login" replace />;
  }

  if (state.status === 'authenticated' && state.profile) {
    return <Navigate to={getHomePathForRole(state.profile.role)} replace />;
  }

  const activeFactorId = isEnrollMode
    ? enrollment?.factorId ?? null
    : state.verifiedTotpFactorId;

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeFactorId) {
      setVerifyError('Chưa sẵn sàng xác thực. Vui lòng tải lại trang.');
      return;
    }

    setVerifyError(null);
    setSubmitting(true);
    try {
      const result = await verifyTotp(activeFactorId, code);
      if (!result.ok) {
        setVerifyError(result.error);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-col justify-center bg-background px-4 py-8">
      <div className="mx-auto w-full max-w-sm">
        <Card>
          <CardHeader>
            <div className="mb-1 flex items-center gap-2 text-accent">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-wide">
                Bảo mật hai lớp (TOTP)
              </span>
            </div>
            <CardTitle>
              {isEnrollMode
                ? 'Thiết lập xác thực hai lớp'
                : 'Nhập mã xác thực hai lớp'}
            </CardTitle>
            <CardDescription>
              {isEnrollMode
                ? 'Bắt buộc cho Quản lý và Quản trị viên. Quét mã QR bằng Google Authenticator hoặc ứng dụng TOTP.'
                : 'Mở ứng dụng xác thực trên điện thoại và nhập mã 6 chữ số.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {enrollError ? <Alert variant="destructive">{enrollError}</Alert> : null}

            {isEnrollMode && enrollment ? (
              <div className="space-y-3 rounded-lg border border-border bg-background p-4 text-center">
                <img
                  src={enrollment.qrCode}
                  alt="Mã QR xác thực hai lớp"
                  width={192}
                  height={192}
                  className="mx-auto h-48 w-48 rounded border border-border bg-card p-2"
                />
                <div className="text-left">
                  <p className="text-xs text-muted-foreground">
                    Hoặc nhập mã thủ công:
                  </p>
                  <code className="mt-1 block break-all rounded bg-muted px-2.5 py-1.5 font-mono text-xs text-foreground">
                    {enrollment.secret}
                  </code>
                </div>
              </div>
            ) : null}

            <form onSubmit={handleVerify} className="space-y-4" noValidate>
              {verifyError ? (
                <Alert variant="destructive">{verifyError}</Alert>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="totp-code">Mã xác thực 6 số</Label>
                <Input
                  id="totp-code"
                  name="code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="000000"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  disabled={submitting || !activeFactorId}
                  required
                />
              </div>

              <Button
                type="submit"
                variant="accent"
                size="lg"
                className="w-full"
                disabled={submitting || !activeFactorId}
              >
                {submitting ? 'Đang xác nhận...' : 'Xác nhận'}
              </Button>
            </form>

            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => void signOut()}
            >
              Đăng xuất
            </Button>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export default MfaPage;
