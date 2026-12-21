import { Link } from 'react-router';
import { useAuth } from '../../auth/auth-context';
import { useBranchKdsSetting } from '../operations/use-branch-kds';
export function ManagerPreferences() { const { state } = useAuth(); const { kdsEnabled } = useBranchKdsSetting(state.profile?.branchId ?? ''); return <div className="space-y-4"><p>Quy trình KDS: <strong>{kdsEnabled ? 'Đang bật' : 'Đang tắt'}</strong></p><p className="text-sm text-muted-foreground">Cấu hình quy trình toàn hệ thống do Quản trị viên quản lý.</p><Link className="inline-flex min-h-11 items-center underline" to="/manager/floorplan">Điều chỉnh sơ đồ chi nhánh</Link><Link className="inline-flex min-h-11 items-center underline" to="/manager/branches">Thông tin chi nhánh</Link></div>; }
