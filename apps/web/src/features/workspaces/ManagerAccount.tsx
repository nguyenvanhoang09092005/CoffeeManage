import SecurityForm from '../../pages/AccountPage';
import { Link } from 'react-router';
export function ManagerAccount() { return <div className="space-y-4"><Link className="inline-flex min-h-11 items-center underline" to="/manager/devices">Quản lý thiết bị và phiên đăng nhập</Link><SecurityForm /></div>; }
