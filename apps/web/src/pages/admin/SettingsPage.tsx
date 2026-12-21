import { BranchDiscountLimits } from '../../features/workspaces/BranchDiscountLimits';
import { WorkspaceFrame } from '../../features/workspaces/WorkspacePrimitives';
import Panel from '../AdminSettingsPage';
export default function AdminSettingsPage() { return <WorkspaceFrame title="Cài đặt · Hệ thống" description="Quản trị và kiểm soát toàn hệ thống"><BranchDiscountLimits /><Panel /></WorkspaceFrame>; }
