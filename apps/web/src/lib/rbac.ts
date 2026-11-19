export type Role = 'OWNER' | 'ADMIN' | 'MANAGER' | 'CASHIER';

// Permissions list
export type Permission = 
  | 'VIEW_DASHBOARD'
  | 'MANAGE_INVENTORY'
  | 'VIEW_INVENTORY'
  | 'MANAGE_POS'
  | 'MANAGE_STAFF'
  | 'MANAGE_SETTINGS'
  | 'MANAGE_BILLING'
  | 'MANAGE_SERVICES'
  | 'VIEW_TRANSACTIONS';

// Role definitions map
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
    'VIEW_TRANSACTIONS'
  ],
  ADMIN: [
    'VIEW_DASHBOARD', 
    'MANAGE_INVENTORY', 
    'VIEW_INVENTORY',
    'MANAGE_POS', 
    'MANAGE_STAFF', 
    'MANAGE_SETTINGS',
    'VIEW_TRANSACTIONS'
    // Admins usually can't manage billing
  ],
  MANAGER: [
    'VIEW_DASHBOARD',
    'MANAGE_INVENTORY',
    'VIEW_INVENTORY',
    'MANAGE_POS',
    'VIEW_TRANSACTIONS'
    // Managers might see staff but not necessarily manage them entirely
  ],
  CASHIER: [
    'VIEW_INVENTORY', // Just view stock, not modify it directly
    'MANAGE_POS'      // Main job is to process sales
  ]
};

/**
 * Helper to check if a role has a specific permission
 */
export function hasPermission(role: Role, permission: Permission): boolean {
  if (!role) return false;
  const permissions = ROLE_PERMISSIONS[role] || [];
  return permissions.includes(permission);
}
