export type POSStaffIdentity = { id: string; name: string; role?: string }

export function requestPOSStaffForOrder(): Promise<POSStaffIdentity | null> {
  let device: any = null
  try { device = JSON.parse(localStorage.getItem('ordevo_pos_device') ?? 'null') } catch { /* no enrolled device */ }
  if (!device?.staffRequired) return Promise.resolve(null)
  return new Promise((resolve, reject) => {
    window.dispatchEvent(new CustomEvent('ordevo:request-order-staff', { detail: { resolve, reject } }))
  })
}
