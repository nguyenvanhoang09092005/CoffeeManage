import { AppShell, type AppShellProps } from './AppShell';
export default function AdminShell(props: AppShellProps) {
 return <AppShell {...props} area="admin" title="Quản trị hệ thống" />;
}
