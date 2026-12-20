import {
  Building2,
  LocateFixed,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { ConfirmDeleteDialog } from '../components/ui/ConfirmDeleteDialog';
import { Input } from '../components/ui/input';
import { EmptyState, PageContainer, PageHeader } from '../layouts/PageLayout';
import { useRefreshFallback } from '../realtime/use-refresh-fallback';
import {
  BranchFormSchema,
  translateAdminUserError,
  useAdminUsers,
  type BranchChoice,
} from '../features/admin-users/api-admin-users-client';

const WAGE_REGIONS: Array<{ value: 1 | 2 | 3 | 4; label: string }> = [
  { value: 1, label: 'Vùng I (TP.HCM, Hà Nội, ...)' },
  { value: 2, label: 'Vùng II' },
  { value: 3, label: 'Vùng III' },
  { value: 4, label: 'Vùng IV' },
];

export default function AdminBranchesPage() {
  const client = useAdminUsers();
  const [branches, setBranches] = useState<BranchChoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BranchChoice | null>(null);

  // Create/Edit form state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [wageRegion, setWageRegion] = useState<1 | 2 | 3 | 4>(1);
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [geofenceM, setGeofenceM] = useState('100');
  const [openingHours, setOpeningHours] = useState('07:00 - 22:00');
  const [isActive, setIsActive] = useState(true);
  const [locating, setLocating] = useState(false);

  const loadBranches = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await client.listBranches();
      setBranches(list);
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setLoading(false);
      setLastUpdatedAt(new Date().toISOString());
    }
  }, [client]);

  useEffect(() => {
    void loadBranches();
  }, [loadBranches]);
  useRefreshFallback(loadBranches, true, 45_000);

  function openCreate() {
    setEditingId(null);
    setName('');
    setAddress('');
    setWageRegion(1);
    setLat('');
    setLng('');
    setGeofenceM('100');
    setOpeningHours('07:00 - 22:00');
    setIsActive(true);
    setShowForm(true);
    setError(null);
  }

  function openEdit(branch: BranchChoice) {
    setEditingId(branch.id);
    setName(branch.name);
    setAddress(branch.address ?? '');
    setWageRegion(branch.wage_region ?? 1);
    setLat(branch.lat != null ? String(branch.lat) : '');
    setLng(branch.lng != null ? String(branch.lng) : '');
    setGeofenceM(String(branch.geofence_m ?? 100));
    setOpeningHours(branch.opening_hours ?? '');
    setIsActive(branch.is_active ?? true);
    setShowForm(true);
    setError(null);
  }

  function handleGetCurrentLocation() {
    if (!navigator.geolocation) {
      setError('Trình duyệt không hỗ trợ định vị GPS.');
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setLocating(false);
      },
      () => {
        setError('Không lấy được vị trí hiện tại. Vui lòng cấp quyền vị trí hoặc nhập tọa độ thủ công.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    const parsedGeofence = Number(geofenceM);
    const parsed = BranchFormSchema.safeParse({
      name,
      wage_region: wageRegion,
      geofence_m: parsedGeofence,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Vui lòng kiểm tra thông tin chi nhánh.');
      return;
    }

    const latNum = lat.trim() ? Number(lat) : null;
    const lngNum = lng.trim() ? Number(lng) : null;
    if (
      (latNum !== null && (!Number.isFinite(latNum) || latNum < -90 || latNum > 90)) ||
      (lngNum !== null && (!Number.isFinite(lngNum) || lngNum < -180 || lngNum > 180))
    ) {
      setError('Tọa độ lat (-90..90) hoặc lng (-180..180) không hợp lệ.');
      return;
    }

    setBusy(true);
    try {
      const payload = {
        name: name.trim(),
        address: address.trim() || null,
        wage_region: wageRegion,
        lat: latNum,
        lng: lngNum,
        geofence_m: Math.round(parsedGeofence),
        opening_hours: openingHours.trim() || null,
        is_active: isActive,
      };
      if (editingId) {
        await client.updateBranch?.(editingId, payload);
        setFeedback(`Đã cập nhật chi nhánh "${name.trim()}".`);
      } else {
        await client.createBranch?.(payload);
        setFeedback(`Đã tạo chi nhánh "${name.trim()}".`);
      }
      setShowForm(false);
      setEditingId(null);
      await loadBranches();
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleActive(branch: BranchChoice) {
    const nextActive = !(branch.is_active ?? true);
    if (
      !nextActive &&
      !window.confirm(`Chuyển chi nhánh "${branch.name}" sang trạng thái Ngừng hoạt động?`)
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await client.updateBranch?.(branch.id, { is_active: nextActive });
      setFeedback(
        nextActive
          ? `Đã kích hoạt lại chi nhánh "${branch.name}".`
          : `Đã chuyển chi nhánh "${branch.name}" sang Ngừng hoạt động.`,
      );
      await loadBranches();
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    const branch = deleteTarget;
    if (!branch) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await client.deleteBranch?.(branch.id);
      setFeedback(`Đã xóa chi nhánh "${branch.name}".`);
      setDeleteTarget(null);
      await loadBranches();
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageContainer as="section">
      <PageHeader
        title="Quản lý chi nhánh"
        description="Cấu hình thông tin chi nhánh, vùng lương tối thiểu (I–IV), tọa độ geofence chấm công và giờ mở cửa."
        badge={
          <Badge variant="outline" className="tabular-nums">
            {branches.length} chi nhánh
          </Badge>
        }
        actions={
          <>
            <span className="text-xs text-muted-foreground">
              Tự cập nhật ·{' '}
              {lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleTimeString('vi-VN') : 'chưa có mốc'}
            </span>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Thêm chi nhánh
            </Button>
          </>
        }
      />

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

      {showForm ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {editingId ? 'Chỉnh sửa chi nhánh' : 'Thêm chi nhánh mới'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleSubmit(e)} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Tên chi nhánh *</span>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Chi nhánh Quận 1"
                  required
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Vùng lương tối thiểu *</span>
                <select
                  value={wageRegion}
                  onChange={(e) => setWageRegion(Number(e.target.value) as 1 | 2 | 3 | 4)}
                  className="ui-select w-full"
                >
                  {WAGE_REGIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Giờ mở cửa</span>
                <Input
                  value={openingHours}
                  onChange={(e) => setOpeningHours(e.target.value)}
                  placeholder="07:00 - 22:00"
                />
              </label>
              <label className="space-y-1 text-sm sm:col-span-2 lg:col-span-3">
                <span className="font-medium">Địa chỉ</span>
                <Input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="123 Lê Lợi, Phường Bến Thành, Quận 1, TP.HCM"
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Vĩ độ (Lat)</span>
                <Input
                  type="number"
                  step="any"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                  placeholder="10.775800"
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Kinh độ (Lng)</span>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    step="any"
                    value={lng}
                    onChange={(e) => setLng(e.target.value)}
                    placeholder="106.701800"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleGetCurrentLocation}
                    disabled={locating}
                  >
                    <LocateFixed className="h-4 w-4" aria-hidden="true" />
                    {locating ? 'Đang lấy...' : 'Vị trí hiện tại'}
                  </Button>
                </div>
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Bán kính geofence (mét, 10–1000) *</span>
                <Input
                  type="number"
                  min={10}
                  max={1000}
                  value={geofenceM}
                  onChange={(e) => setGeofenceM(e.target.value)}
                  required
                />
              </label>
              <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-3">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                <span>Đang hoạt động</span>
              </label>
              <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
                <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                  Hủy
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? 'Đang lưu...' : editingId ? 'Lưu chi nhánh' : 'Tạo chi nhánh'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-4 w-4" aria-hidden="true" />
            Danh sách chi nhánh ({branches.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Đang tải danh sách chi nhánh...
            </p>
          ) : branches.length === 0 ? (
            <EmptyState
              icon={<Building2 className="h-5 w-5" aria-hidden="true" />}
              title="Chưa có chi nhánh nào"
              description="Bấm Thêm chi nhánh để khởi tạo điểm bán đầu tiên."
            />
          ) : (
            <div className="grid gap-3 xl:grid-cols-2">
              {branches.map((b) => {
                const active = b.is_active ?? true;
                return (
                  <div
                    key={b.id}
                    className="flex flex-col justify-between gap-3 rounded-lg border border-border p-3 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{b.name}</span>
                        <Badge variant={active ? 'accent' : 'outline'}>
                          {active ? 'Đang hoạt động' : 'Ngừng hoạt động'}
                        </Badge>
                        <Badge variant="outline">Vùng {b.wage_region ?? 1}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {b.address || 'Chưa cập nhật địa chỉ'}
                        {b.opening_hours ? ` · Giờ mở cửa: ${b.opening_hours}` : ''}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Geofence: {b.geofence_m ?? 100}m
                        {b.lat != null && b.lng != null
                          ? ` · Tọa độ: ${b.lat.toFixed(5)}, ${b.lng.toFixed(5)}`
                          : ' · Chưa gán tọa độ GPS'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => openEdit(b)}>
                        <Pencil className="h-4 w-4" aria-hidden="true" /> Sửa
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void handleToggleActive(b)}
                      >
                        {active ? 'Ngừng hoạt động' : 'Kích hoạt lại'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        disabled={busy}
                        onClick={() => setDeleteTarget(b)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" /> Xóa
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
      <ConfirmDeleteDialog
        open={deleteTarget !== null}
        title="Xóa chi nhánh"
        description={
          deleteTarget
            ? `Xóa chi nhánh "${deleteTarget.name}"? Chỉ xóa được nếu chi nhánh chưa có nhân viên, đơn hàng hoặc dữ liệu vận hành. Hành động này không thể hoàn tác.`
            : undefined
        }
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
    </PageContainer>
  );
}
