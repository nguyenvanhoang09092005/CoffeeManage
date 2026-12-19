import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  RefreshCw,
  Search,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/auth-context';
import { getRoleLabel } from '../auth/role-home';
import type { AppRole } from '../auth/types';
import { EmployeeDetailPanel } from '../components/admin/EmployeeDetailPanel';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import {
  CreateEmployeeFormSchema,
  translateAdminUserError,
  useAdminUsers,
  type AccountStatus,
  type AdminUserDetail,
  type AdminUserItem,
  type BranchChoice,
  type ContractType,
  type Gender,
  type PayType,
} from '../features/admin-users/api-admin-users-client';

const ROLE_OPTIONS: AppRole[] = ['staff', 'manager', 'admin'];
const STATUS_OPTIONS: Array<{ value: '' | AccountStatus; label: string }> = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'active', label: 'Đang hoạt động' },
  { value: 'pending_activation', label: 'Chưa kích hoạt' },
  { value: 'suspended', label: 'Tạm dừng' },
  { value: 'locked', label: 'Đã khóa' },
  { value: 'offboarded', label: 'Đã nghỉ việc' },
];

const STATUS_LABELS: Record<AccountStatus, string> = {
  active: 'Đang hoạt động',
  pending_activation: 'Chưa kích hoạt',
  suspended: 'Tạm dừng',
  locked: 'Đã khóa',
  offboarded: 'Đã nghỉ việc',
};

const PAGE_SIZE = 20;

export default function AdminUsersPage() {
  const { state } = useAuth();
  const client = useAdminUsers();
  const currentUserId = state.profile?.id ?? null;
  const isAdmin = state.profile?.role === 'admin';

  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [branches, setBranches] = useState<BranchChoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [createdTempPassword, setCreatedTempPassword] = useState<{
    email: string;
    password: string;
  } | null>(null);
  const [copiedTemp, setCopiedTemp] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'' | AppRole>('');
  const [branchFilter, setBranchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | AccountStatus>('');

  // Create form
  const [showCreate, setShowCreate] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<'' | Gender>('');
  const [cccd, setCccd] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [hiredAt, setHiredAt] = useState('');
  const [role, setRole] = useState<AppRole>('staff');
  const [branchId, setBranchId] = useState('');
  const [notes, setNotes] = useState('');
  const [includeContract, setIncludeContract] = useState(false);
  const [contractType, setContractType] = useState<ContractType>('full_time');
  const [payType, setPayType] = useState<PayType>('hourly');
  const [baseRateVnd, setBaseRateVnd] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Detail drawer
  const [selectedDetail, setSelectedDetail] = useState<AdminUserDetail | null>(null);
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);

  const loadData = useCallback(
    async (targetPage = page) => {
      setLoading(true);
      setError(null);
      try {
        const [branchList, userRes] = await Promise.all([
          client.listBranches(),
          client.listUsers({
            q: search.trim() || undefined,
            role: roleFilter || undefined,
            branch_id: branchFilter || undefined,
            status: statusFilter || undefined,
            page: targetPage,
            page_size: PAGE_SIZE,
          }),
        ]);
        setBranches(branchList);
        if (Array.isArray(userRes)) {
          setUsers(userRes);
          setTotal(userRes.length);
        } else {
          setUsers(userRes.users);
          setTotal(userRes.total);
        }
        setBranchId((prev) => prev || branchList[0]?.id || '');
      } catch (err) {
        setError(translateAdminUserError(err));
      } finally {
        setLoading(false);
      }
    },
    [client, page, search, roleFilter, branchFilter, statusFilter],
  );

  useEffect(() => {
    void loadData(page);
  }, [loadData, page]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  async function openDetail(user: AdminUserItem) {
    setError(null);
    if (!client.getUserDetail) {
      setSelectedDetail({ ...user, audit_history: [] });
      return;
    }
    setLoadingDetailId(user.id);
    try {
      const detail = await client.getUserDetail(user.id);
      setSelectedDetail(detail);
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setLoadingDetailId(null);
    }
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setError(null);
    setFeedback(null);

    const parsed = CreateEmployeeFormSchema.safeParse({
      full_name: fullName,
      email,
      phone: phone.trim(),
      cccd: cccd.trim(),
      branch_id: branchId,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Vui lòng kiểm tra lại thông tin nhập.');
      return;
    }

    let contractPayload:
      | { contract_type: ContractType; pay_type: PayType; base_rate_vnd: number; effective_from?: string }
      | undefined;
    if (includeContract) {
      const rate = Number(baseRateVnd);
      if (!Number.isInteger(rate) || rate <= 0) {
        setError('Mức lương hợp đồng phải là số nguyên dương (VND).');
        return;
      }
      contractPayload = {
        contract_type: contractType,
        pay_type: payType,
        base_rate_vnd: rate,
        ...(hiredAt ? { effective_from: hiredAt } : {}),
      };
    }

    setSubmitting(true);
    try {
      const created = await client.createUser({
        email: email.trim(),
        full_name: fullName.trim(),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        ...(dateOfBirth ? { date_of_birth: dateOfBirth } : {}),
        ...(gender ? { gender } : {}),
        ...(cccd.trim() ? { cccd: cccd.trim() } : {}),
        ...(address.trim() ? { address: address.trim() } : {}),
        ...(emergencyContact.trim() ? { emergency_contact: emergencyContact.trim() } : {}),
        ...(jobTitle.trim() ? { job_title: jobTitle.trim() } : {}),
        ...(hiredAt ? { hired_at: hiredAt } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        role,
        branch_id: branchId,
        must_change_password: true,
        ...(contractPayload ? { contract: contractPayload } : {}),
      });

      if (created.temporary_password) {
        setCreatedTempPassword({
          email: created.email ?? email.trim(),
          password: created.temporary_password,
        });
      }
      setFeedback(`Đã tạo tài khoản cho ${fullName.trim()}.`);
      setFullName('');
      setEmail('');
      setPhone('');
      setDateOfBirth('');
      setGender('');
      setCccd('');
      setAddress('');
      setEmergencyContact('');
      setJobTitle('');
      setHiredAt('');
      setNotes('');
      setRole('staff');
      setIncludeContract(false);
      setBaseRateVnd('');
      setShowCreate(false);
      setPage(1);
      await loadData(1);
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function copyCreatedPassword() {
    if (!createdTempPassword) return;
    try {
      await navigator.clipboard.writeText(createdTempPassword.password);
      setCopiedTemp(true);
      setTimeout(() => setCopiedTemp(false), 2000);
    } catch {
      // clipboard unavailable
    }
  }

  return (
    <section className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Quản lý nhân sự &amp; tài khoản</h1>
          <p className="text-sm text-muted-foreground">
            {isAdmin
              ? 'Quản lý hồ sơ nhân viên, phân quyền, hợp đồng lương và vòng đời tài khoản (yêu cầu MFA AAL2).'
              : 'Danh sách nhân sự thuộc chi nhánh của bạn (chế độ chỉ đọc — ẩn thông tin lương & CCCD).'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadData(page)} disabled={loading}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Làm mới
          </Button>
          {isAdmin ? (
            <Button size="sm" onClick={() => setShowCreate((prev) => !prev)}>
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              {showCreate ? 'Đóng biểu mẫu' : 'Thêm nhân viên'}
            </Button>
          ) : null}
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {feedback ? (
        <div
          role="status"
          className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-foreground"
        >
          {feedback}
        </div>
      ) : null}

      {createdTempPassword ? (
        <Alert data-testid="created-temp-password-alert">
          <AlertDescription className="space-y-2">
            <p className="font-semibold">
              Mật khẩu tạm cho {createdTempPassword.email} (chỉ hiển thị MỘT lần — nhân viên bắt
              buộc đổi ở lần đăng nhập đầu tiên):
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded bg-muted px-2.5 py-1 font-mono text-sm">
                {createdTempPassword.password}
              </code>
              <Button size="sm" variant="outline" onClick={() => void copyCreatedPassword()}>
                {copiedTemp ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" /> Đã sao chép
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" /> Sao chép mật khẩu
                  </>
                )}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setCreatedTempPassword(null)}>
                Đã chuyển cho nhân viên, ẩn đi
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      {isAdmin && showCreate ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Thêm nhân viên mới (hệ thống tự sinh mật khẩu tạm ≥16 ký tự)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleCreateSubmit(e)} className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Họ và tên *</span>
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nguyễn Văn A"
                  required
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Email đăng nhập *</span>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nhanvien@quan.vn"
                  required
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Số điện thoại</span>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0901234567"
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">CCCD (9 hoặc 12 số — mã hóa, chỉ admin thấy)</span>
                <Input
                  value={cccd}
                  onChange={(e) => setCccd(e.target.value)}
                  placeholder="079099012345"
                  autoComplete="off"
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Ngày sinh</span>
                <Input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Giới tính</span>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as '' | Gender)}
                  className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
                >
                  <option value="">Chưa chọn</option>
                  <option value="male">Nam</option>
                  <option value="female">Nữ</option>
                  <option value="other">Khác</option>
                </select>
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Chức danh</span>
                <Input
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="Pha chế / Phục vụ / Thu ngân"
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Ngày vào làm</span>
                <Input
                  type="date"
                  value={hiredAt}
                  onChange={(e) => setHiredAt(e.target.value)}
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Vai trò *</span>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as AppRole)}
                  className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {getRoleLabel(r)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Chi nhánh chính *</span>
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
                  required
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-sm sm:col-span-2">
                <span className="font-medium">Địa chỉ</span>
                <Input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Số nhà, đường, quận/huyện..."
                />
              </label>
              <label className="space-y-1 text-sm sm:col-span-2">
                <span className="font-medium">Người liên hệ khẩn cấp</span>
                <Input
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                  placeholder="Họ tên - SĐT - Mối quan hệ"
                />
              </label>
              <label className="space-y-1 text-sm sm:col-span-2">
                <span className="font-medium">Ghi chú</span>
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ghi chú nội bộ..."
                />
              </label>

              <div className="space-y-2 rounded-lg border border-border p-3 sm:col-span-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={includeContract}
                    onChange={(e) => setIncludeContract(e.target.checked)}
                  />
                  Thiết lập hợp đồng &amp; mức lương ban đầu (lưu vào bảng hợp đồng, chỉ admin thấy)
                </label>
                {includeContract ? (
                  <div className="grid gap-2 sm:grid-cols-3">
                    <select
                      value={contractType}
                      onChange={(e) => setContractType(e.target.value as ContractType)}
                      aria-label="Loại hợp đồng"
                      className="h-9 rounded-md border border-border bg-background px-2 text-sm"
                    >
                      <option value="full_time">Toàn thời gian</option>
                      <option value="part_time">Bán thời gian</option>
                      <option value="probation">Thử việc</option>
                      <option value="seasonal">Thời vụ</option>
                    </select>
                    <select
                      value={payType}
                      onChange={(e) => setPayType(e.target.value as PayType)}
                      aria-label="Kiểu lương"
                      className="h-9 rounded-md border border-border bg-background px-2 text-sm"
                    >
                      <option value="hourly">Lương theo giờ (VND/giờ)</option>
                      <option value="monthly">Lương theo tháng (VND/tháng)</option>
                    </select>
                    <Input
                      type="number"
                      min={1000}
                      step={1000}
                      value={baseRateVnd}
                      onChange={(e) => setBaseRateVnd(e.target.value)}
                      placeholder="Mức lương (VND)"
                      required
                    />
                  </div>
                ) : null}
              </div>

              <div className="flex justify-end gap-2 sm:col-span-2">
                <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>
                  Hủy
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? 'Đang tạo...' : 'Tạo nhân viên'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {selectedDetail ? (
        <EmployeeDetailPanel
          key={selectedDetail.id}
          user={selectedDetail}
          branches={branches}
          client={client}
          isAdmin={isAdmin}
          isSelf={selectedDetail.id === currentUserId}
          onClose={() => setSelectedDetail(null)}
          onUpdated={async (msg) => {
            setFeedback(msg);
            await loadData(page);
            if (client.getUserDetail) {
              try {
                const refreshed = await client.getUserDetail(selectedDetail.id);
                setSelectedDetail(refreshed);
              } catch {
                setSelectedDetail(null);
              }
            }
          }}
        />
      ) : null}

      <Card>
        <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <CardTitle className="text-base">Danh sách nhân sự ({total})</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm tên, email, SĐT..."
                aria-label="Tìm kiếm nhân sự"
                className="h-9 w-52 pl-8"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value as '' | AppRole);
                setPage(1);
              }}
              aria-label="Lọc theo vai trò"
              className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
            >
              <option value="">Tất cả vai trò</option>
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {getRoleLabel(r)}
                </option>
              ))}
            </select>
            {isAdmin ? (
              <select
                value={branchFilter}
                onChange={(e) => {
                  setBranchFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Lọc theo chi nhánh"
                className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
              >
                <option value="">Tất cả chi nhánh</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            ) : null}
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as '' | AccountStatus);
                setPage(1);
              }}
              aria-label="Lọc theo trạng thái"
              className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </CardHeader>

        <CardContent>
          {loading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Đang tải danh sách nhân sự...
            </p>
          ) : users.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Không có nhân sự nào phù hợp với bộ lọc hiện tại.
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Nhân sự</th>
                      <th className="py-2 pr-3 font-medium">Vai trò</th>
                      <th className="py-2 pr-3 font-medium">Chi nhánh</th>
                      <th className="py-2 pr-3 font-medium">Trạng thái</th>
                      <th className="py-2 text-right font-medium">Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {users.map((u) => {
                      const isSelf = u.id === currentUserId;
                      const status: AccountStatus =
                        u.status ?? (u.is_active ? 'active' : 'locked');
                      return (
                        <tr key={u.id} className="align-middle">
                          <td className="py-2.5 pr-3">
                            <div className="font-medium">
                              {u.full_name}
                              {isSelf ? (
                                <Badge variant="outline" className="ml-2 text-xs">
                                  Bạn
                                </Badge>
                              ) : null}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {u.email ?? '—'}
                              {u.phone ? ` · ${u.phone}` : ''}
                              {u.job_title ? ` · ${u.job_title}` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 pr-3">
                            <Badge variant="outline">{getRoleLabel(u.role)}</Badge>
                          </td>
                          <td className="py-2.5 pr-3 text-xs">
                            {u.branch_name ?? 'Chưa gán'}
                          </td>
                          <td className="py-2.5 pr-3">
                            <Badge variant={status === 'active' ? 'accent' : 'outline'}>
                              {STATUS_LABELS[status]}
                            </Badge>
                          </td>
                          <td className="py-2.5 text-right">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={loadingDetailId === u.id}
                              onClick={() => void openDetail(u)}
                            >
                              <Eye className="h-4 w-4" aria-hidden="true" />
                              {loadingDetailId === u.id ? 'Đang mở...' : 'Chi tiết'}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 ? (
                <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
                  <span>
                    Trang {page} / {totalPages} (tổng {total} nhân sự)
                  </span>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={page <= 1 || loading}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Trước
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={page >= totalPages || loading}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Sau <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
