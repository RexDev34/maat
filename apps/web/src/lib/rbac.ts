export type Role = 'SUPER_ADMIN' | 'OWNER' | 'ADMIN' | 'MANAGER' | 'CASHIER';

export type Permission =
  | 'VIEW_DASHBOARD'
  | 'MANAGE_INVENTORY'
  | 'VIEW_INVENTORY'
  | 'MANAGE_POS'
  | 'MANAGE_STAFF'
  | 'MANAGE_SETTINGS'
  | 'MANAGE_BILLING'
  | 'MANAGE_SERVICES'
  | 'VIEW_TRANSACTIONS'
  | 'WORK_ORDERS'
  | 'MANAGE_CHAT'
  | 'MANAGE_AI_SETTINGS'
  | 'APPLY_DISCOUNTS'
  | 'MANAGE_CASH_SHIFTS'
  | 'EXPORT_FINANCIAL_REPORTS';

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  SUPER_ADMIN: [
    'VIEW_DASHBOARD',
    'MANAGE_INVENTORY',
    'VIEW_INVENTORY',
    'MANAGE_POS',
    'MANAGE_STAFF',
    'MANAGE_SETTINGS',
    'MANAGE_BILLING',
    'MANAGE_SERVICES',
    'VIEW_TRANSACTIONS',
    'WORK_ORDERS',
    'MANAGE_CHAT',
    'MANAGE_AI_SETTINGS',
    'APPLY_DISCOUNTS',
    'MANAGE_CASH_SHIFTS',
    'EXPORT_FINANCIAL_REPORTS',
  ],
  OWNER: [
    'VIEW_DASHBOARD',
    'MANAGE_INVENTORY',
    'VIEW_INVENTORY',
    'MANAGE_POS',
    'MANAGE_STAFF',
    'MANAGE_SETTINGS',
    'MANAGE_BILLING',
    'MANAGE_SERVICES',
    'VIEW_TRANSACTIONS',
    'WORK_ORDERS',
    'MANAGE_CHAT',
    'APPLY_DISCOUNTS',
    'MANAGE_CASH_SHIFTS',
    'EXPORT_FINANCIAL_REPORTS',
  ],
  ADMIN: [
    'VIEW_DASHBOARD',
    'MANAGE_INVENTORY',
    'VIEW_INVENTORY',
    'MANAGE_POS',
    'MANAGE_STAFF',
    'MANAGE_SETTINGS',
    'MANAGE_SERVICES',
    'VIEW_TRANSACTIONS',
    'WORK_ORDERS',
    'MANAGE_CHAT',
    'APPLY_DISCOUNTS',
    'MANAGE_CASH_SHIFTS',
    'EXPORT_FINANCIAL_REPORTS',
  ],
  MANAGER: [
    'VIEW_DASHBOARD',
    'MANAGE_INVENTORY',
    'VIEW_INVENTORY',
    'MANAGE_POS',
    'MANAGE_SERVICES',
    'VIEW_TRANSACTIONS',
    'WORK_ORDERS',
    'MANAGE_CHAT',
    'APPLY_DISCOUNTS',
    'MANAGE_CASH_SHIFTS',
  ],
  CASHIER: [
    'VIEW_INVENTORY',
    'MANAGE_POS',
    'WORK_ORDERS',
    'MANAGE_CHAT',
  ],
};

export function hasPermission(
  role: Role | undefined | null,
  permission: Permission,
  isSuperAdmin = false
): boolean {
  if (isSuperAdmin) return true;
  if (!role) return false;
  const normalizedRole = role.toUpperCase() as Role;
  const permissions = ROLE_PERMISSIONS[normalizedRole] || [];
  return permissions.includes(permission);
}

export function isSuperAdminUser(
  user?: { role?: Role | string; isSuperAdmin?: boolean } | null
): boolean {
  if (!user) return false;
  return user.isSuperAdmin === true || String(user.role || '').toUpperCase() === 'SUPER_ADMIN';
}
