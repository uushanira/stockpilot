import type { UserRole } from '@/types/api';

export type Permission = 'operational' | 'financial' | 'admin' | 'user-directory' | 'settings';

const rolePermissions: Record<UserRole, readonly Permission[]> = {
  Admin: ['operational', 'financial', 'admin', 'user-directory', 'settings'],
  Manager: ['operational', 'financial', 'user-directory', 'settings'],
  Staff: ['operational'],
};

export const can = (role: UserRole | undefined, permission: Permission): boolean =>
  role ? rolePermissions[role].includes(permission) : false;

export const roleLabel: Record<UserRole, string> = { Admin: 'Administrator', Manager: 'Manager', Staff: 'Staff' };
