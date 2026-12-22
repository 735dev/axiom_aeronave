/** Flight crew manages airports. A separately granted administrator permission opens all catalogs. */
export function airportsOnlyCatalogs(roleCode: string | null | undefined, canManageAll: boolean): boolean {
  return !canManageAll && (roleCode === 'pilot' || roleCode === 'copilot');
}
