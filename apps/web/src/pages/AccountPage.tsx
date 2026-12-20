import { KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/auth-context';
import { getRoleLabel } from '../auth/role-home';
import { requiresMfa } from '../auth/validation';
import { Alert } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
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
import { PageContainer, PageHeader } from '../layouts/PageLayout';
import { useOptionalAdminUsers } from '../features/admin-users/api-admin-users-client';

export function AccountPage() {
  const { state, changePassword, signOut } = useAuth();
  const adminUsers = useOptionalAdminUsers();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const profile = state.profile;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      if (adminUsers?.checkNewPassword) {
        const check = await adminUsers.checkNewPassword(newPassword);
        if (!check.allowed) {
          setError(
            check.message ?? 'Mật khẩu mới không được trùng với mật khẩu mặc định của hệ thống.',
          );
          return;
        }
      }
      const result = await changePassword(newPassword, confirmPassword);
      if (!result.ok) {
        setError(result.error);
      } else {
        setSuccess('Đã cập nhật mật khẩu thành công.');
        setNewPassword('');
        setConfirmPassword('');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer size="narrow">
      <PageHeader
        title="Tài khoản & bảo mật"
        description="Thông tin vai trò, xác thực hai lớp và đổi mật khẩu nội bộ."
      />
      {profile?.mustChangePassword ? (
        <Alert variant="destructive" data-testid="force-password-change-banner">
          Bạn đang sử dụng mật khẩu tạm. Vui lòng đổi sang mật khẩu mới (≥12 ký tự, đủ hoa/thường/số/ký tự đặc biệt) để tiếp tục sử dụng hệ thống.
        </Alert>
      ) : null}
      {profile ? (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>{profile.fullName || 'Tài khoản nội bộ'}</CardTitle>
              <Badge variant="default">{getRoleLabel(profile.role)}</Badge>
            </div>
            <CardDescription className="flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" />
              {requiresMfa(profile.role)
                ? 'Xác thực hai lớp (TOTP) đang bật'
                : 'Đăng nhập tiêu chuẩn nhân viên'}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-secondary" aria-hidden="true" />
            <CardTitle>Đổi mật khẩu</CardTitle>
          </div>
          <CardDescription>
            Tối thiểu 12 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error ? <Alert variant="destructive">{error}</Alert> : null}
            {success ? <Alert variant="default">{success}</Alert> : null}

            <div className="space-y-1.5">
              <Label htmlFor="new-password">Mật khẩu mới</Label>
              <Input
                id="new-password"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={submitting}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="confirm-password">Xác nhận mật khẩu mới</Label>
              <Input
                id="confirm-password"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={submitting}
                required
              />
            </div>

            <Button
              type="submit"
              variant="accent"
              className="w-full"
              disabled={submitting}
            >
              {submitting ? 'Đang cập nhật...' : 'Đổi mật khẩu'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-5">
          <Button
            type="button"
            variant="destructive"
            className="w-full"
            onClick={() => void signOut()}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Đăng xuất khỏi thiết bị này
          </Button>
        </CardContent>
      </Card>
    </PageContainer>
  );
}

export default AccountPage;
