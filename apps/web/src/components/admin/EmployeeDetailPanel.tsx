import {
  Check,
  Copy,
  History,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  ShieldOff,
  Trash2,
  Unlock,
  UserMinus,
  UserX,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { getRoleLabel } from '../../auth/role-home';
import type { AppRole } from '../../auth/types';
import {
  translateAdminUserError,
  type AccountStatus,
  type AdminUserDetail,
  type AdminUsersClient,
  type BranchChoice,
  type ContractType,
  type Gender,
  type PayType,
} from '../../features/admin-users/api-admin-users-client';
import { Alert, AlertDescription } from '../ui/alert';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { ConfirmDeleteDialog } from '../ui/ConfirmDeleteDialog';
import { Input } from '../ui/input';

const ROLE_OPTIONS: AppRole[] = ['staff', 'manager', 'admin'];

const STATUS_LABELS: Record<AccountStatus, string> = {
  active: 'Đang hoạt động',
  pending_approval: 'Chờ duyệt',
  suspended: 'Tạm dừng',
  locked: 'Đã khóa',
  offboarded: 'Đã nghỉ việc',
  pending_activation: 'Chưa kích hoạt',
};

const CONTRACT_TYPE_LABELS: Record<ContractType, string> = {
  full_time: 'Toàn thời gian',
  part_time: 'Bán thời gian',
  probation: 'Thử việc',
  seasonal: 'Thời vụ',
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
  ADMIN_CREATE_USER: 'Tạo tài khoản',
  ADMIN_UPDATE_USER_ACCESS: 'Cập nhật hồ sơ / quyền',
  ADMIN_UPDATE_CCCD: 'Cập nhật CCCD',
  ADMIN_UPDATE_CONTRACT: 'Cập nhật hợp đồng lương',
  ADMIN_SUSPEND_USER: 'Tạm dừng tài khoản',
  ADMIN_LOCK_USER: 'Khóa tài khoản',
  ADMIN_UNLOCK_USER: 'Mở khóa tài khoản',
  ADMIN_RESET_PASSWORD_TEMP: 'Đặt lại mật khẩu tạm',
  ADMIN_RESET_PASSWORD_EMAIL: 'Gửi email đặt lại mật khẩu',
  ADMIN_FORCE_LOGOUT: 'Buộc đăng xuất mọi thiết bị',
  ADMIN_RESET_MFA: 'Đặt lại xác thực 2 bước (MFA)',
  OFFBOARD_EMPLOYEE: 'Đánh dấu nghỉ việc',
  ADMIN_SOFT_DELETE_USER: 'Xóa mềm tài khoản',
  ADMIN_HARD_DELETE_USER: 'Xóa vĩnh viễn tài khoản',
  AUTO_REACTIVATE_SUSPENSION: 'Tự động kích hoạt lại sau tạm dừng',
};

export interface EmployeeDetailPanelProps {
  user: AdminUserDetail;
  branches: BranchChoice[];
  client: AdminUsersClient;
  isAdmin: boolean;
  isSelf: boolean;
  onClose: () => void;
  onUpdated: (message: string) => Promise<void>;
}

export function EmployeeDetailPanel({
  user,
  branches,
  client,
  isAdmin,
  isSelf,
  onClose,
  onUpdated,
}: EmployeeDetailPanelProps) {
  const [tab, setTab] = useState<'profile' | 'history'>('profile');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [oneTimePassword, setOneTimePassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Edit profile form state
  const [fullName, setFullName] = useState(user.full_name);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [dateOfBirth, setDateOfBirth] = useState(user.date_of_birth ?? '');
  const [gender, setGender] = useState<'' | Gender>(user.gender ?? '');
  const [cccd, setCccd] = useState('');
  const [address, setAddress] = useState(user.address ?? '');
  const [emergencyContact, setEmergencyContact] = useState(user.emergency_contact ?? '');
  const [jobTitle, setJobTitle] = useState(user.job_title ?? '');
  const [hiredAt, setHiredAt] = useState(user.hired_at ?? '');
  const [notes, setNotes] = useState(user.notes ?? '');
  const [role, setRole] = useState<AppRole>(user.role);
  const [branchId, setBranchId] = useState(user.branch_id ?? '');

  // Optional contract update
  const [editContract, setEditContract] = useState(false);
  const [contractType, setContractType] = useState<ContractType>(
    user.contract?.contract_type ?? 'full_time',
  );
  const [payType, setPayType] = useState<PayType>(user.contract?.pay_type ?? 'hourly');
  const [baseRateVnd, setBaseRateVnd] = useState(
    user.contract?.base_rate_vnd ? String(user.contract.base_rate_vnd) : '',
  );

  // Lifecycle action dialogs
  const [actionMode, setActionMode] = useState<
    null | 'suspend' | 'lock' | 'offboard' | 'req_lock' | 'req_offboard'
  >(null);
  const [deleteMode, setDeleteMode] = useState<'soft' | 'hard' | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [suspendUntil, setSuspendUntil] = useState('');
  const [confirmEmail, setConfirmEmail] = useState('');

  const status: AccountStatus = user.status ?? (user.is_active ? 'active' : 'locked');
  const managerCanEditStaff = !isAdmin && !isSelf && user.role === 'staff';

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!isAdmin && !managerCanEditStaff) return;
    setError(null);

    if (!isAdmin) {
      setBusy(true);
      try {
        await client.updateUserAccess(user.id, {
          full_name: fullName.trim(),
          phone: phone.trim() || null,
          job_title: jobTitle.trim() || null,
          hired_at: hiredAt || null,
          notes: notes.trim() || null,
        });
        await onUpdated(`Đã cập nhật thông tin cơ bản của ${fullName.trim()}.`);
      } catch (err) {
        setError(translateAdminUserError(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (cccd.trim() && !/^[0-9]{9}([0-9]{3})?$/.test(cccd.trim())) {
      setError('CCCD phải gồm 9 hoặc 12 chữ số.');
      return;
    }

    let contractPayload:
      | { contract_type: ContractType; pay_type: PayType; base_rate_vnd: number }
      | undefined;
    if (editContract) {
      const rate = Number(baseRateVnd);
      if (!Number.isInteger(rate) || rate <= 0) {
        setError('Mức lương phải là số nguyên dương (VND).');
        return;
      }
      contractPayload = {
        contract_type: contractType,
        pay_type: payType,
        base_rate_vnd: rate,
      };
    }

    setBusy(true);
    try {
      await client.updateUserAccess(user.id, {
        full_name: fullName.trim(),
        phone: phone.trim() || null,
        date_of_birth: dateOfBirth || null,
        gender: gender || null,
        ...(cccd.trim() ? { cccd: cccd.trim() } : {}),
        address: address.trim() || null,
        emergency_contact: emergencyContact.trim() || null,
        job_title: jobTitle.trim() || null,
        hired_at: hiredAt || null,
        notes: notes.trim() || null,
        ...(!isSelf ? { role } : {}),
        ...(branchId ? { branch_id: branchId } : {}),
        ...(contractPayload ? { contract: contractPayload } : {}),
      });
      setCccd('');
      setEditContract(false);
      await onUpdated(`Đã cập nhật thông tin nhân sự ${fullName.trim()}.`);
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleLifecycleConfirm(e: FormEvent) {
    e.preventDefault();
    if (!actionMode) return;
    setError(null);
    setBusy(true);
    try {
      if (actionMode === 'req_lock' || actionMode === 'req_offboard') {
        if (actionReason.trim().length < 3) {
          setError('Vui lòng nhập lý do đề nghị (tối thiểu 3 ký tự).');
          setBusy(false);
          return;
        }
        const kind = actionMode === 'req_lock' ? 'lock' : 'offboard';
        await client.requestManagerAction?.(user.id, kind, actionReason.trim());
        setActionMode(null);
        await onUpdated(
          `Đã gửi đề nghị ${kind === 'lock' ? 'khóa tài khoản' : 'nghỉ việc'} cho Admin duyệt.`,
        );
        return;
      }
      if (actionMode === 'suspend') {
        if (actionReason.trim().length < 3) {
          setError('Vui lòng nhập lý do tạm dừng (tối thiểu 3 ký tự).');
          setBusy(false);
          return;
        }
        const untilIso = suspendUntil ? new Date(suspendUntil).toISOString() : null;
        await client.suspendUser?.(user.id, actionReason.trim(), untilIso);
        setActionMode(null);
        await onUpdated(`Đã tạm dừng tài khoản ${user.full_name}.`);
      } else if (actionMode === 'lock') {
        await client.lockUser?.(user.id, actionReason.trim() || undefined);
        setActionMode(null);
        await onUpdated(`Đã khóa và thu hồi mọi phiên của ${user.full_name}.`);
      } else if (actionMode === 'offboard') {
        await client.offboardUser?.(user.id, actionReason.trim() || undefined);
        setActionMode(null);
        await onUpdated(`Đã đánh dấu nghỉ việc và thu hồi thiết bị của ${user.full_name}.`);
      }
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteMode) return;
    setError(null);
    setBusy(true);
    try {
      if (deleteMode === 'hard') {
        if (!user.email || confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
          setError('Vui lòng gõ lại chính xác email của nhân sự để xác nhận xóa vĩnh viễn.');
          return;
        }
        await client.hardDeleteUser?.(user.id, confirmEmail.trim());
        await onUpdated(`Đã xóa vĩnh viễn tài khoản ${user.full_name}.`);
      } else {
        await client.softDeleteUser?.(user.id, actionReason.trim() || undefined);
        await onUpdated(`Đã xóa mềm tài khoản ${user.full_name} (giữ nguyên dữ liệu chấm công/lương/audit).`);
      }
      setDeleteMode(null);
      onClose();
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setBusy(false);
    }
  }

  async function runQuickAction(fn: () => Promise<void>, successMsg: string) {
    setError(null);
    setBusy(true);
    try {
      await fn();
      await onUpdated(successMsg);
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword(mode: 'temp_password' | 'email') {
    if (!client.resetPassword) return;
    if (
      !window.confirm(
        mode === 'temp_password'
          ? `Sinh mật khẩu tạm mới (≥16 ký tự) cho ${user.full_name}? Nhân sự sẽ bị đăng xuất và buộc đổi mật khẩu ở lần đăng nhập kế tiếp.`
          : `Gửi email đặt lại mật khẩu tới ${user.email ?? 'nhân sự'}?`,
      )
    ) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await client.resetPassword(user.id, mode);
      if (res.temporary_password) {
        setOneTimePassword(res.temporary_password);
      } else {
        await onUpdated(`Đã gửi liên kết đặt lại mật khẩu tới ${user.email ?? user.full_name}.`);
      }
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setBusy(false);
    }
  }

  async function copyTempPassword() {
    if (!oneTimePassword) return;
    try {
      await navigator.clipboard.writeText(oneTimePassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable
    }
  }

  return (
    <Card className="border-primary/30">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-base">{user.full_name}</CardTitle>
            <Badge variant={status === 'active' ? 'accent' : 'outline'}>
              {STATUS_LABELS[status]}
            </Badge>
            <Badge variant="outline">{getRoleLabel(user.role)}</Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {user.email ?? 'Chưa có email'} · {user.branch_name ?? 'Chưa gán chi nhánh'}
            {isAdmin && user.cccd_masked ? ` · CCCD: ${user.cccd_masked}` : ''}
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose} aria-label="Đóng chi tiết nhân sự">
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex gap-2 border-b border-border pb-2">
          <Button
            size="sm"
            variant={tab === 'profile' ? 'default' : 'ghost'}
            onClick={() => setTab('profile')}
          >
            Hồ sơ &amp; Vòng đời
          </Button>
          {isAdmin ? (
            <Button
              size="sm"
              variant={tab === 'history' ? 'default' : 'ghost'}
              onClick={() => setTab('history')}
            >
              <History className="h-4 w-4" aria-hidden="true" /> Lịch sử thay đổi (
              {user.audit_history.length})
            </Button>
          ) : null}
        </div>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {oneTimePassword ? (
          <Alert data-testid="reset-temp-password-box">
            <AlertDescription className="space-y-2">
              <p className="font-semibold">
                Mật khẩu tạm mới (chỉ hiển thị MỘT lần — nhân sự bắt buộc đổi khi đăng nhập):
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded bg-muted px-2.5 py-1 font-mono text-sm">
                  {oneTimePassword}
                </code>
                <Button size="sm" variant="outline" onClick={() => void copyTempPassword()}>
                  {copied ? (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" /> Đã sao chép
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" /> Sao chép
                    </>
                  )}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setOneTimePassword(null)}>
                  Đã lưu, ẩn đi
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        ) : null}

        {tab === 'profile' ? (
          <div className="space-y-5">
            <form onSubmit={(e) => void handleSaveProfile(e)} className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Họ và tên *</span>
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={(!isAdmin && !managerCanEditStaff) || busy}
                  required
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Số điện thoại</span>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  disabled={(!isAdmin && !managerCanEditStaff) || busy}
                  placeholder="0901234567"
                />
              </label>
              {isAdmin ? (
                <>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Ngày sinh</span>
                    <Input
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      disabled={busy}
                    />
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Giới tính</span>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value as '' | Gender)}
                      disabled={busy}
                      className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm disabled:opacity-60"
                    >
                      <option value="">Chưa cập nhật</option>
                      <option value="male">Nam</option>
                      <option value="female">Nữ</option>
                      <option value="other">Khác</option>
                    </select>
                  </label>
                </>
              ) : null}
              <label className="space-y-1 text-sm">
                <span className="font-medium">Chức danh</span>
                <Input
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  disabled={(!isAdmin && !managerCanEditStaff) || busy}
                  placeholder="Pha chế / Phục vụ / Quản lý ca"
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Ngày vào làm</span>
                <Input
                  type="date"
                  value={hiredAt}
                  onChange={(e) => setHiredAt(e.target.value)}
                  disabled={(!isAdmin && !managerCanEditStaff) || busy}
                />
              </label>
              {isAdmin ? (
                <>
                  <label className="space-y-1 text-sm sm:col-span-2">
                    <span className="font-medium">Địa chỉ</span>
                    <Input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      disabled={busy}
                    />
                  </label>
                  <label className="space-y-1 text-sm sm:col-span-2">
                    <span className="font-medium">Người liên hệ khẩn cấp</span>
                    <Input
                      value={emergencyContact}
                      onChange={(e) => setEmergencyContact(e.target.value)}
                      disabled={busy}
                      placeholder="Họ tên - SĐT - Quan hệ"
                    />
                  </label>
                </>
              ) : (
                <label className="space-y-1 text-sm sm:col-span-2">
                  <span className="font-medium">Ghi chú</span>
                  <Input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    disabled={!managerCanEditStaff || busy}
                  />
                </label>
              )}

              {isAdmin ? (
                <>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">
                      CCCD mới (chỉ admin thấy; hiện tại: {user.cccd_masked ?? 'chưa có'})
                    </span>
                    <Input
                      value={cccd}
                      onChange={(e) => setCccd(e.target.value)}
                      disabled={busy}
                      placeholder="Nhập 9 hoặc 12 số nếu cần cập nhật"
                      autoComplete="off"
                    />
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Vai trò</span>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value as AppRole)}
                      disabled={busy || isSelf}
                      className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm disabled:opacity-60"
                    >
                      {ROLE_OPTIONS.map((r) => (
                        <option key={r} value={r}>
                          {getRoleLabel(r)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Chi nhánh chính</span>
                    <select
                      value={branchId}
                      onChange={(e) => setBranchId(e.target.value)}
                      disabled={busy}
                      className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Ghi chú nội bộ</span>
                    <Input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      disabled={busy}
                    />
                  </label>

                  <div className="rounded-lg border border-border p-3 sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm">
                        <span className="font-medium">Hợp đồng &amp; Mức lương (chỉ Admin): </span>
                        {user.contract ? (
                          <span>
                            {CONTRACT_TYPE_LABELS[user.contract.contract_type]} ·{' '}
                            {user.contract.pay_type === 'hourly' ? 'Theo giờ' : 'Theo tháng'} ·{' '}
                            <strong>{user.contract.base_rate_vnd.toLocaleString('vi-VN')} đ</strong>
                          </span>
                        ) : (
                          <span className="text-muted-foreground">Chưa thiết lập</span>
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setEditContract((p) => !p)}
                      >
                        {editContract ? 'Hủy sửa lương' : 'Cập nhật hợp đồng'}
                      </Button>
                    </div>
                    {editContract ? (
                      <div className="mt-3 grid gap-2 sm:grid-cols-3">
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
                          <option value="hourly">Lương theo giờ</option>
                          <option value="monthly">Lương theo tháng</option>
                        </select>
                        <Input
                          type="number"
                          min={1000}
                          step={1000}
                          value={baseRateVnd}
                          onChange={(e) => setBaseRateVnd(e.target.value)}
                          placeholder="Mức lương (VND)"
                        />
                      </div>
                    ) : null}
                  </div>

                  <div className="flex justify-end sm:col-span-2">
                    <Button type="submit" disabled={busy}>
                      {busy ? 'Đang lưu...' : 'Lưu thay đổi'}
                    </Button>
                  </div>
                </>
              ) : managerCanEditStaff ? (
                <div className="flex justify-end sm:col-span-2">
                  <Button type="submit" disabled={busy}>
                    {busy ? 'Đang lưu...' : 'Lưu thông tin cơ bản'}
                  </Button>
                </div>
              ) : null}
            </form>

            {(isAdmin || managerCanEditStaff) && !isSelf ? (
              <div className="space-y-3 border-t border-border pt-4">
                <h3 className="text-sm font-semibold">Thao tác vòng đời &amp; Bảo mật tài khoản</h3>
                <div className="flex flex-wrap gap-2">
                  {client.resendInvite ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void runQuickAction(
                          async () => {
                            await client.resendInvite!(user.id);
                          },
                          `Đã gửi lại email mời kích hoạt cho ${user.full_name}.`,
                        )
                      }
                    >
                      <Mail className="h-4 w-4" aria-hidden="true" /> Gửi lại lời mời
                    </Button>
                  ) : null}

                  {!isAdmin && managerCanEditStaff ? (
                    <>
                      {user.is_active ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            setActionMode('suspend');
                            setActionReason('');
                            setSuspendUntil('');
                          }}
                        >
                          <UserMinus className="h-4 w-4" aria-hidden="true" /> Tạm dừng
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setActionMode('req_lock');
                          setActionReason('');
                        }}
                      >
                        Đề nghị khóa (gửi Admin)
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setActionMode('req_offboard');
                          setActionReason('');
                        }}
                      >
                        Đề nghị nghỉ việc (gửi Admin)
                      </Button>
                    </>
                  ) : null}

                  {isAdmin && user.is_active ? (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setActionMode('suspend');
                          setActionReason('');
                          setSuspendUntil('');
                        }}
                      >
                        <UserMinus className="h-4 w-4" aria-hidden="true" /> Tạm dừng
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setActionMode('lock');
                          setActionReason('');
                        }}
                      >
                        <Lock className="h-4 w-4" aria-hidden="true" /> Khóa tài khoản
                      </Button>
                    </>
                  ) : null}

                  {isAdmin && !user.is_active ? (
                    <Button
                      size="sm"
                      variant="default"
                      disabled={busy}
                      onClick={() =>
                        void runQuickAction(
                          () => client.unlockUser!(user.id),
                          `Đã mở khóa tài khoản ${user.full_name}.`,
                        )
                      }
                    >
                      <Unlock className="h-4 w-4" aria-hidden="true" /> Mở khóa / Kích hoạt lại
                    </Button>
                  ) : null}

                  {isAdmin ? (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void handleResetPassword('temp_password')}
                      >
                        <KeyRound className="h-4 w-4" aria-hidden="true" /> Sinh mật khẩu tạm
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void handleResetPassword('email')}
                      >
                        Gửi email đặt lại MK
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(`Buộc đăng xuất mọi thiết bị của ${user.full_name}?`)) {
                            void runQuickAction(
                              () => client.forceLogout!(user.id),
                              `Đã thu hồi mọi phiên đăng nhập của ${user.full_name}.`,
                            );
                          }
                        }}
                      >
                        <LogOut className="h-4 w-4" aria-hidden="true" /> Buộc đăng xuất
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              `Đặt lại MFA (xóa toàn bộ khóa TOTP) cho ${user.full_name}? Người này sẽ phải quét mã QR mới khi đăng nhập.`,
                            )
                          ) {
                            void runQuickAction(
                              async () => {
                                await client.resetMfa!(user.id);
                              },
                              `Đã đặt lại MFA của ${user.full_name}.`,
                            );
                          }
                        }}
                      >
                        <ShieldOff className="h-4 w-4" aria-hidden="true" /> Reset MFA
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setActionMode('offboard');
                          setActionReason('');
                        }}
                      >
                        <UserX className="h-4 w-4" aria-hidden="true" /> Nghỉ việc
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busy}
                        onClick={() => {
                          setDeleteMode('soft');
                          setActionReason('');
                        }}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" /> Xóa mềm
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        className="text-destructive"
                        onClick={() => {
                          setDeleteMode('hard');
                          setConfirmEmail('');
                        }}
                      >
                        Xóa vĩnh viễn
                      </Button>
                    </>
                  ) : null}
                </div>

                {actionMode ? (
                  <form
                    onSubmit={(e) => void handleLifecycleConfirm(e)}
                    className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3"
                  >
                    <p className="text-sm font-semibold">
                      {actionMode === 'suspend' && 'Xác nhận tạm dừng tài khoản'}
                      {actionMode === 'req_lock' && 'Gửi đề nghị khóa tài khoản lên Admin'}
                      {actionMode === 'req_offboard' && 'Gửi đề nghị nghỉ việc lên Admin'}
                      {actionMode === 'lock' && 'Xác nhận khóa tài khoản & thu hồi phiên'}
                      {actionMode === 'offboard' &&
                        'Xác nhận nghỉ việc (thu hồi thiết bị chấm công & phiên, giữ lịch sử)'}
                    </p>
                    <Input
                      value={actionReason}
                      onChange={(e) => setActionReason(e.target.value)}
                      placeholder={
                        actionMode === 'suspend' ? 'Lý do tạm dừng (bắt buộc, ≥3 ký tự)' : 'Lý do (tùy chọn)'
                      }
                      required={actionMode === 'suspend'}
                    />
                    {actionMode === 'suspend' ? (
                      <label className="block space-y-1 text-xs">
                        <span>Tự kích hoạt lại vào lúc (tùy chọn):</span>
                        <Input
                          type="datetime-local"
                          value={suspendUntil}
                          onChange={(e) => setSuspendUntil(e.target.value)}
                        />
                      </label>
                    ) : null}
                    <div className="flex gap-2">
                      <Button type="submit" size="sm" variant="destructive" disabled={busy}>
                        Xác nhận thực hiện
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setActionMode(null)}
                      >
                        Hủy
                      </Button>
                    </div>
                  </form>
                ) : null}
                <ConfirmDeleteDialog
                  open={deleteMode !== null}
                  title={deleteMode === 'hard' ? 'Xác nhận xóa vĩnh viễn' : 'Xác nhận xóa mềm'}
                  description={
                    deleteMode === 'hard'
                      ? `Xóa vĩnh viễn tài khoản ${user.full_name}? Chỉ thực hiện được nếu chưa có dữ liệu nghiệp vụ. Hành động này không thể hoàn tác.`
                      : `Xóa mềm tài khoản ${user.full_name}? Dữ liệu chấm công, lương và audit được giữ lại. Hành động này không thể hoàn tác.`
                  }
                  busy={busy}
                  confirmDisabled={deleteMode === 'hard' && (!user.email || confirmEmail.trim().toLowerCase() !== user.email.toLowerCase())}
                  onCancel={() => setDeleteMode(null)}
                  onConfirm={() => void handleDeleteConfirm()}
                >
                  {deleteMode === 'soft' ? (
                    <Input
                      value={actionReason}
                      onChange={(e) => setActionReason(e.target.value)}
                      placeholder="Lý do (tùy chọn)"
                    />
                  ) : (
                    <label className="block space-y-1 text-xs">
                      <span>
                        Gõ lại chính xác email <strong>{user.email}</strong> để xác nhận:
                      </span>
                      <Input
                        type="email"
                        value={confirmEmail}
                        onChange={(e) => setConfirmEmail(e.target.value)}
                        placeholder={user.email ?? 'email@quan.vn'}
                        required
                      />
                    </label>
                  )}
                </ConfirmDeleteDialog>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-2">
            {user.audit_history.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                Chưa có bản ghi lịch sử thay đổi cho nhân sự này.
              </p>
            ) : (
              <ul className="divide-y divide-border text-xs">
                {user.audit_history.map((entry) => (
                  <li key={entry.id} className="py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">
                        {AUDIT_ACTION_LABELS[entry.action] ?? entry.action}
                      </span>
                      <span className="text-muted-foreground">
                        {new Date(entry.at).toLocaleString('vi-VN')}
                      </span>
                    </div>
                    {entry.new_data ? (
                      <p className="mt-0.5 break-all text-muted-foreground">
                        Chi tiết: {JSON.stringify(entry.new_data)}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
