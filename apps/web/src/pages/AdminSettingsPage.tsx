import { Eye, EyeOff, Flame, Save, Settings, ShieldAlert } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/auth-context';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { useBranchKdsSetting } from '../features/operations/use-branch-kds';
import { PageContainer, PageHeader, ToggleSwitch } from '../layouts/PageLayout';
import { useRefreshFallback } from '../realtime/use-refresh-fallback';
import {
  translateAdminUserError,
  useAdminUsers,
  type AppSettingsSnapshot,
} from '../features/admin-users/api-admin-users-client';

export default function AdminSettingsPage() {
  const { state } = useAuth();
  const branchId = state.profile?.branchId ?? '';
  const { kdsEnabled, setKdsEnabled, isUpdating: kdsUpdating } = useBranchKdsSetting(branchId);
  const client = useAdminUsers();
  const [settings, setSettings] = useState<AppSettingsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  const [requireApproval, setRequireApproval] = useState(true);
  const [dailyLimit, setDailyLimit] = useState('10');
  const [monthlyLimit, setMonthlyLimit] = useState('30');
  const [inviteDailyLimit, setInviteDailyLimit] = useState('5');
  const [expiryDays, setExpiryDays] = useState('7');
  const [printWithPw, setPrintWithPw] = useState(false);
  const [newDefaultPassword, setNewDefaultPassword] = useState('');

  const [revealedPassword, setRevealedPassword] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);

  const loadSettings = useCallback(async () => {
    if (!client.getSettings) return;
    setLoading(true);
    setError(null);
    try {
      const s = await client.getSettings();
      setSettings(s);
      setRequireApproval(s.manager_create_requires_approval);
      setDailyLimit(String(s.manager_daily_create_limit));
      setMonthlyLimit(String(s.manager_monthly_create_limit));
      setInviteDailyLimit(String(s.manager_invite_daily_limit));
      setExpiryDays(String(s.initial_password_expiry_days));
      setPrintWithPw(s.print_guide_include_password);
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setLoading(false);
      setLastUpdatedAt(new Date().toISOString());
    }
  }, [client]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);
  useRefreshFallback(loadSettings, true, 45_000);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!client.updateSettings) return;
    setError(null);
    setFeedback(null);

    if (newDefaultPassword.trim()) {
      const pw = newDefaultPassword.trim();
      if (
        pw.length < 12 ||
        !/[a-z]/.test(pw) ||
        !/[A-Z]/.test(pw) ||
        !/[0-9]/.test(pw) ||
        !/[^A-Za-z0-9]/.test(pw)
      ) {
        setError(
          'Mật khẩu mặc định phải đạt chính sách Auth: tối thiểu 12 ký tự gồm chữ hoa, chữ thường, số và ký tự đặc biệt.',
        );
        return;
      }
    }

    setSaving(true);
    try {
      const updated = await client.updateSettings({
        manager_create_requires_approval: requireApproval,
        manager_daily_create_limit: Number(dailyLimit),
        manager_monthly_create_limit: Number(monthlyLimit),
        manager_invite_daily_limit: Number(inviteDailyLimit),
        initial_password_expiry_days: Number(expiryDays),
        print_guide_include_password: printWithPw,
        ...(newDefaultPassword.trim()
          ? { default_new_user_password: newDefaultPassword.trim() }
          : {}),
      });
      setSettings(updated);
      setNewDefaultPassword('');
      setRevealedPassword(null);
      setFeedback('Đã lưu cài đặt hệ thống và ghi nhật ký audit.');
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleReveal() {
    if (revealedPassword !== null) {
      setRevealedPassword(null);
      return;
    }
    if (!client.revealDefaultPassword) return;
    setRevealing(true);
    setError(null);
    try {
      const pw = await client.revealDefaultPassword();
      setRevealedPassword(pw ?? '(Chưa cấu hình mật khẩu mặc định — hệ thống tự sinh ngẫu nhiên ≥16 ký tự)');
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setRevealing(false);
    }
  }

  async function handleToggleBranchKds(nextEnabled: boolean) {
    if (!branchId) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await setKdsEnabled({ enabled: nextEnabled, completeActiveKds: true });
      setFeedback(
        res.kdsEnabled
          ? 'Đã BẬT quy trình pha chế (KDS) và đồng bộ realtime tới mọi thiết bị.'
          : `Đã TẮT quy trình pha chế (KDS)${
              res.transitionedOrderCount > 0
                ? ` — đã chuyển an toàn ${res.transitionedOrderCount} đơn đang dở sang Sẵn sàng thanh toán`
                : ''
            } và ghi nhật ký audit.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật cài đặt KDS.');
    }
  }

  return (
    <PageContainer as="section">
      <PageHeader
        title={
          <span className="inline-flex items-center gap-2">
            <Settings className="h-5 w-5" aria-hidden="true" />
            Cài đặt hệ thống &amp; Mật khẩu mặc định
          </span>
        }
        description="Quản lý mật khẩu khởi tạo, quy trình duyệt tài khoản Quản lý tạo, quy trình pha chế (KDS) và hạn mức vận hành."
        actions={
          <span className="text-xs text-muted-foreground">
            Tự cập nhật ·{' '}
            {lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleTimeString('vi-VN') : 'chưa có mốc'}
          </span>
        }
      />

      {error ? (
        <Alert variant="destructive">
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {feedback ? (
        <Alert>
          <AlertDescription>{feedback}</AlertDescription>
        </Alert>
      ) : null}

      {loading ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="ui-skeleton h-64 w-full" />
          <div className="ui-skeleton h-64 w-full" />
        </div>
      ) : (
        <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">Mật khẩu mặc định cho tài khoản mới</CardTitle>
                  <Badge variant={settings?.has_default_password ? 'accent' : 'outline'}>
                    {settings?.has_default_password ? 'Đã thiết lập' : 'Tự sinh ngẫu nhiên'}
                  </Badge>
                </div>
                <CardDescription>
                  Mật khẩu mặc định được lưu mã hóa trên máy chủ, không bao giờ gửi trong email mời
                  hoặc bundle web. Nhân sự mới bắt buộc đổi mật khẩu ở lần đăng nhập đầu và không được
                  đặt trùng mật khẩu mặc định.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={revealing}
                    onClick={() => void handleToggleReveal()}
                  >
                    {revealedPassword !== null ? (
                      <>
                        <EyeOff className="h-4 w-4" aria-hidden="true" /> Ẩn mật khẩu mặc định
                      </>
                    ) : (
                      <>
                        <Eye className="h-4 w-4" aria-hidden="true" />{' '}
                        {revealing ? 'Đang tải...' : 'Hiện mật khẩu mặc định (ghi audit)'}
                      </>
                    )}
                  </Button>
                  {revealedPassword !== null ? (
                    <code
                      data-testid="revealed-default-password"
                      className="rounded bg-muted px-2.5 py-1 font-mono text-sm"
                    >
                      {revealedPassword}
                    </code>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="default-pw-input">
                    Đổi mật khẩu mặc định (≥12 ký tự, đủ hoa/thường/số/ký tự đặc biệt)
                  </Label>
                  <Input
                    id="default-pw-input"
                    type="password"
                    value={newDefaultPassword}
                    onChange={(e) => setNewDefaultPassword(e.target.value)}
                    placeholder="Để trống nếu giữ nguyên"
                    autoComplete="new-password"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="expiry-days">
                    Thời hạn mật khẩu khởi tạo (ngày; 0 = không hết hạn)
                  </Label>
                  <Input
                    id="expiry-days"
                    type="number"
                    min={0}
                    max={90}
                    value={expiryDays}
                    onChange={(e) => setExpiryDays(e.target.value)}
                    required
                  />
                </div>

                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={printWithPw}
                    onChange={(e) => setPrintWithPw(e.target.checked)}
                  />
                  <span>Cho phép in kèm mật khẩu khởi tạo trên phiếu hướng dẫn đăng nhập</span>
                </label>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Quyền &amp; Hạn mức của Quản lý (Manager)</CardTitle>
                <CardDescription>
                  Quản lý chỉ được tạo Nhân viên (staff) thuộc chi nhánh của mình; không tạo
                  Manager/Admin và không nhập CCCD/lương.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={requireApproval}
                    onChange={(e) => setRequireApproval(e.target.checked)}
                  />
                  <span>
                    Tài khoản do Quản lý tạo phải ở trạng thái &quot;Chờ Admin duyệt&quot; mới đăng
                    nhập được
                  </span>
                </label>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor="mgr-daily">Tối đa tài khoản/ngày</Label>
                    <Input
                      id="mgr-daily"
                      type="number"
                      min={1}
                      max={200}
                      value={dailyLimit}
                      onChange={(e) => setDailyLimit(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="mgr-monthly">Tối đa tài khoản/tháng</Label>
                    <Input
                      id="mgr-monthly"
                      type="number"
                      min={1}
                      max={2000}
                      value={monthlyLimit}
                      onChange={(e) => setMonthlyLimit(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="mgr-invite">Gửi lại lời mời/ngày/người</Label>
                    <Input
                      id="mgr-invite"
                      type="number"
                      min={1}
                      max={50}
                      value={inviteDailyLimit}
                      onChange={(e) => setInviteDailyLimit(e.target.value)}
                      required
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="inline-flex items-center gap-2 text-base">
                    <Flame className="h-4 w-4 text-accent" aria-hidden="true" />
                    Quy trình pha chế (KDS) theo chi nhánh
                  </CardTitle>
                  <Badge variant={kdsEnabled ? 'accent' : 'outline'}>
                    {kdsEnabled ? 'Đang BẬT' : 'Đang TẮT'}
                  </Badge>
                </div>
                <CardDescription>
                  Đồng bộ tức thì tới mọi thiết bị POS/KDS/Thu ngân mà không cần tải lại trang.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-background/50 p-3.5">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-foreground">
                      Sử dụng quy trình pha chế (KDS)
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {kdsEnabled
                        ? 'BẬT: Order → Pha chế (KDS) → Phục vụ → Thu ngân.'
                        : 'TẮT: Gửi đơn bỏ qua KDS, sẵn sàng phục vụ/thu ngân ngay; tab KDS được vô hiệu hóa.'}
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={kdsEnabled}
                    disabled={!branchId || kdsUpdating}
                    label="Sử dụng quy trình pha chế (KDS)"
                    onCheckedChange={(checked) => void handleToggleBranchKds(checked)}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Khi chuyển sang TẮT, mọi đơn đang dở ở quầy pha chế sẽ được chuyển an toàn sang
                  trạng thái Đã phục vụ để không mất đơn hay kẹt trạng thái.
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving ? 'Đang lưu...' : 'Lưu cài đặt'}
            </Button>
          </div>
        </form>
      )}
    </PageContainer>
  );
}
