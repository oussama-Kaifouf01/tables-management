export function currentPOSPermissions(): string[] | null {
  try {
    const value = JSON.parse(localStorage.getItem('ordevo_pos_device') ?? 'null')?.cashierPermissions
    return Array.isArray(value) ? value.map(String) : null
  } catch { return null }
}

export function hasPOSPermission(permission: string) {
  const permissions = currentPOSPermissions()
  return permissions === null || permissions.includes(permission)
}
