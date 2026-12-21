import { AdminInventoryTools } from '../../features/workspaces/AdminInventoryTools';
import { WorkspaceFrame } from '../../features/workspaces/WorkspacePrimitives';
import Panel from '../InventoryPage';
export default function AdminInventoryPage() { return <WorkspaceFrame title="Kho · Hệ thống" description="Quản trị và kiểm soát toàn hệ thống"><AdminInventoryTools /><Panel /></WorkspaceFrame>; }
