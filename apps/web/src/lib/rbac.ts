export type Role = 'OWNER' | 'ADMIN' | 'MANAGER' | 'CASHIER';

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
  | 'MANAGE_AI_SETTINGS';

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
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
    'MANAGE_AI_SETTINGS',
  ],
  ADMIN: [
    'VIEW_DASHBOARD',
    'MANAGE_INVENTORY',
    'VIEW_INVENTORY',
    'MANAGE_POS',
    'MANAGE_STAFF',
    'MANAGE_SETTINGS',
    'VIEW_TRANSACTIONS',
    'WORK_ORDERS',
    'MANAGE_CHAT',
    'MANAGE_AI_SETTINGS',
  ],
  MANAGER: [
    'VIEW_DASHBOARD',
    'MANAGE_INVENTORY',
    'VIEW_INVENTORY',
    'MANAGE_POS',
    'VIEW_TRANSACTIONS',
    'WORK_ORDERS',
    'MANAGE_CHAT',
  ],
  CASHIER: [
    'VIEW_INVENTORY',
    'MANAGE_POS',
    'WORK_ORDERS',
    'MANAGE_CHAT',
  ],
};

export function hasPermission(role: Role, permission: Permission): boolean {
  if (!role) return false;
  const normalizedRole = role.toUpperCase() as Role;
  const permissions = ROLE_PERMISSIONS[normalizedRole] || [];
  return permissions.includes(permission);
}
