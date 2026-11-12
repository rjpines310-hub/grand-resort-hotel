/**
 * Default role → permission matrix for a single-property hotel.
 *
 * Format: `resource:ACTION`. `*` as resource matches any resource,
 * `MANAGE` as action implies every action on that resource.
 * The seed writes these into `role_permissions`; administrators can
 * change them later through the Users → Roles screen.
 */
export type PermissionAction = 'VIEW' | 'CREATE' | 'EDIT' | 'DELETE' | 'APPROVE' | 'EXPORT' | 'MANAGE';

const all = (resource: string): string[] => [`${resource}:MANAGE`];
const crud = (resource: string): string[] =>
  ['VIEW', 'CREATE', 'EDIT'].map(a => `${resource}:${a}`);
const view = (...resources: string[]): string[] => resources.map(r => `${r}:VIEW`);

export const DEFAULT_ROLE_PERMISSIONS: Record<string, string[]> = {
  SUPER_ADMIN: ['*:MANAGE'],
  GENERAL_MANAGER: [
    '*:VIEW',
    '*:EXPORT',
    ...['inquiries', 'quotations', 'reservations', 'guests', 'rooms', 'roomTypes', 'ratePlans',
      'seasonalRates', 'promotions', 'housekeeping', 'maintenance', 'payments', 'invoices',
      'restaurant', 'inventory', 'ota', 'cms', 'notifications', 'settings'].flatMap(all),
    'users:VIEW',
  ],
  RESERVATION_OFFICER: [
    ...view('dashboard', 'rooms', 'roomTypes', 'ratePlans', 'seasonalRates', 'promotions', 'payments', 'invoices', 'notifications', 'ota'),
    ...crud('inquiries'), ...crud('quotations'), ...crud('reservations'), ...crud('guests'),
    'payments:CREATE', 'invoices:CREATE', 'notifications:EDIT',
  ],
  RECEPTIONIST: [
    ...view('dashboard', 'inquiries', 'quotations', 'rooms', 'roomTypes', 'housekeeping', 'maintenance', 'payments', 'invoices', 'restaurant', 'notifications'),
    ...crud('reservations'), ...crud('guests'),
    'payments:CREATE', 'invoices:CREATE', 'maintenance:CREATE', 'housekeeping:CREATE',
    'rooms:EDIT', 'restaurant:CREATE', 'restaurant:EDIT', 'notifications:EDIT',
  ],
  HOUSEKEEPING_STAFF: [
    ...view('dashboard', 'rooms', 'housekeeping', 'notifications'),
    'housekeeping:EDIT', 'housekeeping:CREATE', 'maintenance:CREATE', 'notifications:EDIT',
  ],
  MAINTENANCE_STAFF: [
    ...view('dashboard', 'rooms', 'maintenance', 'inventory', 'notifications'),
    'maintenance:EDIT', 'maintenance:CREATE', 'notifications:EDIT',
  ],
  ACCOUNTANT: [
    ...view('dashboard', 'reservations', 'guests', 'inventory', 'notifications'),
    ...all('payments'), ...all('invoices'), 'reports:VIEW', 'reports:EXPORT', 'notifications:EDIT',
  ],
  MARKETING_STAFF: [
    ...view('dashboard', 'roomTypes', 'reports', 'notifications'),
    ...all('cms'), ...all('promotions'), 'notifications:EDIT',
  ],
};

/** True when the granted permission list allows `action` on `resource`. */
export function hasPermission(granted: string[], resource: string, action: string): boolean {
  const candidates = [
    `${resource}:${action}`,
    `${resource}:MANAGE`,
    `*:${action}`,
    '*:MANAGE',
  ];
  return candidates.some(c => granted.includes(c));
}
