import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  Printer,
  Search,
  ShieldAlert,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useDebouncedValue } from '../hooks/use-debounced-value';
import { useAuth } from '../auth/auth-context';
import { useRealtimeTables } from '../realtime/RealtimeProvider';
import { getRoleLabel } from '../auth/role-home';
import type { AppRole } from '../auth/types';
import { BulkImportPanel } from '../components/admin/BulkImportPanel';
import { EmployeeDetailPanel } from '../components/admin/EmployeeDetailPanel';
import { QrCodeSvg } from '../components/QrCodeSvg';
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
  type ManagerActionRequestItem,
  type PayType,
  type PermissionTemplate,
} from '../features/admin-users/api-admin-users-client';

const ROLE_OPTIONS: AppRole[] = ['staff', 'manager', 'admin'];
const STATUS_OPTIONS: Array<{ value: '' | AccountStatus; label: string }> = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'active', label: 'Đang hoạt động' },
  { value: 'pending_approval', label: 'Chờ duyệt' },
  { value: 'pending_activation', label: 'Chưa kích hoạt' },
  { value: 'suspended', label: 'Tạm dừng' },
  { value: 'locked', label: 'Đã khóa' },
  { value: 'offboarded', label: 'Đã nghỉ việc' },
];

const STATUS_LABELS: Record<AccountStatus, string> = {
  active: 'Đang hoạt động',
  pending_approval: 'Chờ duyệt',
  pending_activation: 'Chưa kích hoạt',
  suspended: 'Tạm dừng',
  locked: 'Đã khóa',
  offboarded: 'Đã nghỉ việc',
};

const PERMISSION_TEMPLATES: Array<{ value: PermissionTemplate; label: string }> = [
  { value: 'standard', label: 'Mặc định (nhân viên đầy đủ)' },
  { value: 'cashier', label: 'Thu ngân (Order + Thu ngân)' },
  { value: 'barista', label: 'Pha chế (Order + KDS)' },
  { value: 'shift_lead', label: 'Trưởng ca (POS + Xem kho)' },
];

const PAGE_SIZE = 20;

export default function AdminUsersPage() {
  const { state } = useAuth();
  const client = useAdminUsers();
  const currentUserId = state.profile?.id ?? null;
  const isAdmin = state.profile?.role === 'admin';
  const isManager = state.profile?.role === 'manager';

  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [actionRequests, setActionRequests] = useState<ManagerActionRequestItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [branches, setBranches] = useState<BranchChoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [createdTempPassword, setCreatedTempPassword] = useState<{
    email: string;
    password?: string;
    inviteStatus?: string;
    pendingApproval?: boolean;
  } | null>(null);
  const [copiedTemp, setCopiedTemp] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [exportSensitive, setExportSensitive] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 250);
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
  const [branchId, setBranchId] = useState(state.profile?.branchId ?? '');
  const [permissionTemplate, setPermissionTemplate] = useState<PermissionTemplate>('standard');
  const [customPassword, setCustomPassword] = useState('');
  const [mustChangePw, setMustChangePw] = useState(true);
  const [expiryDays, setExpiryDays] = useState('7');
  const [activateImmediately, setActivateImmediately] = useState(false);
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
        const [branchList, userRes, reqList] = await Promise.all([
          client.listBranches(),
          client.listUsers({
            q: debouncedSearch.trim() || undefined,
            role: roleFilter || undefined,
            branch_id: branchFilter || undefined,
            status: statusFilter || undefined,
            page: targetPage,
            page_size: PAGE_SIZE,
          }),
          client.listManagerActionRequests ? client.listManagerActionRequests().catch(() => []) : Promise.resolve([]),
        ]);
        setBranches(branchList);
        setActionRequests(reqList.filter((r) => r.status === 'pending'));
        if (Array.isArray(userRes)) {
          setUsers(userRes);
          setTotal(userRes.length);
        } else {
          setUsers(userRes.users);
          setTotal(userRes.total);
        }
        setBranchId((prev) => prev || state.profile?.branchId || branchList[0]?.id || '');
      } catch (err) {
        setError(translateAdminUserError(err));
      } finally {
        setLoading(false);
        setLastUpdatedAt(new Date().toISOString());
      }
    },
    [client, page, debouncedSearch, roleFilter, branchFilter, statusFilter, state.profile?.branchId],
  );

  useEffect(() => {
    void loadData(page);
  }, [loadData, page]);

  useRealtimeTables('admin', ['profiles', 'manager_action_requests'], () => void loadData(page));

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
    if (!isAdmin && !isManager) return;
    setError(null);
    setFeedback(null);

    const effectiveBranchId = isManager ? (state.profile?.branchId ?? branchId) : branchId;
    const parsed = CreateEmployeeFormSchema.safeParse({
      full_name: fullName,
      email,
      phone: phone.trim(),
      cccd: isAdmin ? cccd.trim() : '',
      branch_id: effectiveBranchId,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Vui lòng kiểm tra lại thông tin nhập.');
      return;
    }

    let contractPayload:
      | { contract_type: ContractType; pay_type: PayType; base_rate_vnd: number; effective_from?: string }
      | undefined;
    if (isAdmin && includeContract) {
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
      const payload = isManager
        ? {
            email: email.trim(),
            full_name: fullName.trim(),
            ...(phone.trim() ? { phone: phone.trim() } : {}),
            ...(jobTitle.trim() ? { job_title: jobTitle.trim() } : {}),
            ...(hiredAt ? { hired_at: hiredAt } : {}),
            ...(notes.trim() ? { notes: notes.trim() } : {}),
            role: 'staff' as const,
            branch_id: effectiveBranchId,
            permission_template: permissionTemplate,
          }
        : {
            email: email.trim(),
            ...(customPassword.trim() ? { password: customPassword.trim() } : {}),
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
            branch_id: effectiveBranchId,
            permission_template: permissionTemplate,
            must_change_password: mustChangePw,
            initial_password_expires_days: Number(expiryDays) || 0,
            activate_immediately: activateImmediately,
            ...(contractPayload ? { contract: contractPayload } : {}),
          };

      const created = await client.createUser(payload);

      setCreatedTempPassword({
        email: created.email ?? email.trim(),
        password: created.temporary_password ?? (customPassword.trim() || undefined),
        inviteStatus: created.invite_status ?? undefined,
        pendingApproval: created.approval_status === 'pending',
      });
      setFeedback(
        created.approval_status === 'pending'
          ? `Đã tạo nhân sự ${fullName.trim()} ở trạng thái Chờ Admin duyệt.`
          : `Đã tạo tài khoản cho ${fullName.trim()}.`,
      );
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
      setCustomPassword('');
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

  async function handleApprove(u: AdminUserItem) {
    if (!client.approveUser) return;
    setError(null);
    try {
      await client.approveUser(u.id);
      setFeedback(`Đã duyệt và kích hoạt tài khoản ${u.full_name}.`);
      await loadData(page);
    } catch (err) {
      setError(translateAdminUserError(err));
    }
  }

  async function handleReject(u: AdminUserItem) {
    if (!client.rejectUser) return;
    const reason = window.prompt(`Nhập lý do từ chối tài khoản ${u.full_name} (≥3 ký tự):`);
    if (!reason || reason.trim().length < 3) return;
    setError(null);
    try {
      await client.rejectUser(u.id, reason.trim());
      setFeedback(`Đã từ chối yêu cầu tạo tài khoản ${u.full_name}.`);
      await loadData(page);
    } catch (err) {
      setError(translateAdminUserError(err));
    }
  }

  async function handleExportCsv() {
    if (!client.exportUsersCsv) return;
    setError(null);
    try {
      const csv = await client.exportUsersCsv(exportSensitive);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nhan-su-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback('Đã xuất danh sách nhân sự CSV (đã ghi audit).');
    } catch (err) {
      setError(translateAdminUserError(err));
    }
  }

  async function copyCreatedPassword() {
    if (!createdTempPassword?.password) return;
    try {
      await navigator.clipboard.writeText(createdTempPassword.password);
      setCopiedTemp(true);
      setTimeout(() => setCopiedTemp(false), 2000);
    } catch {
      // clipboard unavailable
    }
  }

  const { pendingUsers, activeCount, lockedOrSuspendedCount } = useMemo(() => {
    const pending: AdminUserItem[] = [];
    let active = 0;
    let lockedOrSuspended = 0;
    for (const u of users) {
      if (u.status === 'pending_approval') pending.push(u);
      const s = u.status ?? (u.is_active ? 'active' : 'locked');
      if (s === 'active') active += 1;
      else if (s === 'locked' || s === 'suspended') lockedOrSuspended += 1;
    }
    return { pendingUsers: pending, activeCount: active, lockedOrSuspendedCount: lockedOrSuspended };
  }, [users]);

  return (
    <section className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Quản lý nhân sự &amp; tài khoản</h1>
          <p className="text-sm text-muted-foreground">
            {isAdmin
              ? 'Quản lý hồ sơ nhân viên, phân quyền, hợp đồng lương, duyệt tài khoản và vòng đời tài khoản (yêu cầu MFA AAL2).'
              : 'Quản lý nhân viên chi nhánh của bạn (thêm nhân viên mới chờ Admin duyệt, sửa cơ bản & tạm dừng — ẩn lương & CCCD).'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">
            Tự cập nhật · {lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleTimeString('vi-VN') : 'chưa có mốc'}
          </span>
          {client.bulkImportUsers ? (
            <Button variant="outline" size="sm" onClick={() => setShowImport((p) => !p)}>
              <Upload className="h-4 w-4" aria-hidden="true" /> Nhập CSV
            </Button>
          ) : null}
          {isAdmin && client.exportUsersCsv ? (
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="sm" onClick={() => void handleExportCsv()}>
                <Download className="h-4 w-4" aria-hidden="true" /> Xuất CSV
              </Button>
              <label className="flex items-center gap-1 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={exportSensitive}
                  onChange={(e) => setExportSensitive(e.target.checked)}
                />
                Kèm CCCD/lương
              </label>
            </div>
          ) : null}
          {isAdmin || isManager ? (
            <Button size="sm" onClick={() => setShowCreate((prev) => !prev)}>
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              {showCreate ? 'Đóng biểu mẫu' : 'Thêm nhân viên'}
            </Button>
          ) : null}
        </div>
      </div>

      {/* G6.9 HR Summary Dashboard strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="p-3">
            <p className="text-xs text-muted-foreground">Tổng nhân sự</p>
            <p className="text-xl font-bold tabular-nums">{total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-xs text-muted-foreground">Đang hoạt động</p>
            <p className="text-xl font-bold tabular-nums">{activeCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-xs text-muted-foreground">Chờ Admin duyệt</p>
            <p className="text-xl font-bold tabular-nums">{pendingUsers.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-xs text-muted-foreground">Tạm dừng / Đã khóa</p>
            <p className="text-xl font-bold tabular-nums">{lockedOrSuspendedCount}</p>
          </CardContent>
        </Card>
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
          <AlertDescription className="space-y-3">
            <p className="font-semibold">
              {createdTempPassword.pendingApproval
                ? `Tài khoản ${createdTempPassword.email} đang ở trạng thái Chờ Admin duyệt.`
                : `Đã tạo tài khoản ${createdTempPassword.email} (Email mời: ${createdTempPassword.inviteStatus ?? 'đã xử lý'}).`}
            </p>
            {createdTempPassword.password ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs">Mật khẩu ban đầu (chỉ hiện MỘT lần):</span>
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
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-4 rounded border border-border bg-card p-3">
              <QrCodeSvg
                value={typeof window !== 'undefined' ? `${window.location.origin}/install` : 'https://app.quancaphe.vn/install'}
                size={84}
                label="Mã QR hướng dẫn cài đặt"
              />
              <div className="space-y-1 text-xs">
                <p className="font-semibold">Phiếu hướng dẫn đăng nhập</p>
                <p>Email: {createdTempPassword.email}</p>
                <p>
                  Web:{' '}
                  {typeof window !== 'undefined' ? window.location.origin : 'https://app.quancaphe.vn'}
                </p>
                <p>Nhân viên bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên.</p>
                <div className="flex gap-2 pt-1">
                  <Button size="sm" variant="outline" onClick={() => window.print()}>
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" /> In phiếu hướng dẫn
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setCreatedTempPassword(null)}>
                    Đóng
                  </Button>
                </div>
              </div>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      {showImport ? (
        <BulkImportPanel
          client={client}
          isAdmin={isAdmin}
          defaultBranchId={state.profile?.branchId ?? branches[0]?.id ?? ''}
          onClose={() => setShowImport(false)}
          onImported={async (msg) => {
            setFeedback(msg);
            await loadData(1);
          }}
        />
      ) : null}

      {isAdmin && (pendingUsers.length > 0 || actionRequests.length > 0) ? (
        <Card className="border-amber-500/40">
          <CardHeader>
            <CardTitle className="text-base">
              Hàng đợi chờ Admin duyệt ({pendingUsers.length} tài khoản · {actionRequests.length} đề
              nghị từ Quản lý)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {pendingUsers.map((u) => (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-border p-2.5"
              >
                <div>
                  <span className="font-medium">{u.full_name}</span>{' '}
                  <span className="text-xs text-muted-foreground">
                    ({u.email}) · {u.branch_name ?? 'Chưa gán'}
                  </span>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => void handleApprove(u)}>
                    <UserCheck className="h-4 w-4" aria-hidden="true" /> Duyệt
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void handleReject(u)}>
                    <UserX className="h-4 w-4" aria-hidden="true" /> Từ chối
                  </Button>
                </div>
              </div>
            ))}
            {actionRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-border p-2.5"
              >
                <div className="text-xs">
                  <Badge variant="outline" className="mr-2">
                    {req.action_kind === 'lock' ? 'Đề nghị khóa' : 'Đề nghị nghỉ việc'}
                  </Badge>
                  <span>Lý do: {req.reason}</span>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={() =>
                      void client
                        .resolveManagerActionRequest?.(req.id, 'approved')
                        .then(() => loadData(page))
                    }
                  >
                    Chấp thuận
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void client
                        .resolveManagerActionRequest?.(req.id, 'rejected')
                        .then(() => loadData(page))
                    }
                  >
                    Từ chối
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {(isAdmin || isManager) && showCreate ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {isAdmin
                ? 'Thêm nhân viên mới (Admin — không giới hạn vai trò/chi nhánh)'
                : 'Thêm nhân viên mới (Chờ Admin duyệt — chỉ vai trò Nhân viên trong chi nhánh của bạn)'}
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
                <span className="font-medium">Mẫu quyền chức năng</span>
                <select
                  value={permissionTemplate}
                  onChange={(e) => setPermissionTemplate(e.target.value as PermissionTemplate)}
                  className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
                >
                  {PERMISSION_TEMPLATES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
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

              {isAdmin ? (
                <>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">
                      Mật khẩu khởi tạo (để trống = dùng mật khẩu mặc định / sinh ngẫu nhiên ≥16 ký
                      tự)
                    </span>
                    <Input
                      type="password"
                      value={customPassword}
                      onChange={(e) => setCustomPassword(e.target.value)}
                      placeholder="Để trống để hệ thống tự gán"
                      autoComplete="new-password"
                    />
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">
                      Thời hạn mật khẩu khởi tạo (ngày; 0 = không hết hạn)
                    </span>
                    <Input
                      type="number"
                      min={0}
                      max={90}
                      value={expiryDays}
                      onChange={(e) => setExpiryDays(e.target.value)}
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
                  <div className="flex flex-wrap gap-4 text-sm sm:col-span-2">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={mustChangePw}
                        onChange={(e) => setMustChangePw(e.target.checked)}
                      />
                      Bắt buộc đổi mật khẩu ở lần đăng nhập đầu
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={activateImmediately}
                        onChange={(e) => setActivateImmediately(e.target.checked)}
                      />
                      Kích hoạt ngay (bỏ qua xác nhận email)
                    </label>
                  </div>
                </>
              ) : null}

              <label className="space-y-1 text-sm sm:col-span-2">
                <span className="font-medium">Ghi chú</span>
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ghi chú nội bộ..."
                />
              </label>

              {isAdmin ? (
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
              ) : null}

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
