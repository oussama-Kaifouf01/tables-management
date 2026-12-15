import { getLocalRecorderConfig } from './localVideoRecorder'

export async function checkNetworkPrinter(host: string, port: number): Promise<boolean> {
  if (!host.trim()) return false
  const companion = getLocalRecorderConfig()
  try {
    const response = await fetch(`${companion.agentUrl.replace(/\/$/, '')}/printers/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(companion.apiKey ? { 'x-ordevo-recorder-key': companion.apiKey } : {}) },
      body: JSON.stringify({ host, port }),
    })
    return response.ok
  } catch { return false }
}
