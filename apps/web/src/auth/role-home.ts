import type { AppRole } from './types';

export function getHomePathForRole(role: AppRole): string {
  switch (role) {
    case 'admin':
      return '/admin/overview';
    case 'manager':
      return '/manager/overview';
    case 'staff':
      return '/staff/overview';
  }
}

export function getRoleLabel(role: AppRole): string {
  switch (role) {
    case 'admin':
      return 'Quản trị viên';
    case 'manager':
      return 'Quản lý';
    case 'staff':
      return 'Nhân viên';
  }
}
