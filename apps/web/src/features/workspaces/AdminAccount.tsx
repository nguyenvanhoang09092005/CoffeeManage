import SecurityForm from '../../pages/AccountPage';
import { Link } from 'react-router';
export function AdminAccount() { return <div className="space-y-4"><Link className="inline-flex min-h-11 items-center underline" to="/admin/devices">Quản lý thiết bị và phiên đăng nhập</Link><SecurityForm /></div>; }
