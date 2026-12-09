import { translateUi } from '@/lib/uiTranslation'
export type VideoReplayProvider = 'imou' | 'local_rtsp' | 'disabled'

export interface LocalRecorderConfig {
  provider: VideoReplayProvider
  agentUrl: string
  apiKey: string
  rtspUrl: string
  cameraName: string
}

const STORAGE_KEY = 'ordevo_local_recorder_config_v1'

export const DEFAULT_LOCAL_RECORDER_CONFIG: LocalRecorderConfig = {
  provider: 'imou',
  agentUrl: 'http://127.0.0.1:17871',
  apiKey: '',
  rtspUrl: '',
  cameraName: 'POS camera',
}

export function getLocalRecorderConfig(): LocalRecorderConfig {
  try {
    return { ...DEFAULT_LOCAL_RECORDER_CONFIG, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') }
  } catch {
    return DEFAULT_LOCAL_RECORDER_CONFIG
  }
}

export function saveLocalRecorderConfig(config: LocalRecorderConfig) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
}

async function recorderRequest<T>(path: string, body?: unknown): Promise<T> {
  const config = getLocalRecorderConfig()
  const response = await fetch(`${config.agentUrl.replace(/\/$/, '')}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json', ...(config.apiKey ? { 'x-ordevo-recorder-key': config.apiKey } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(translateUi(payload.error || "") || translateUi("Recorder request failed ({{value0}})", { value0: response.status }))
  return payload as T
}

export function checkLocalRecorder() {
  return recorderRequest<{ ok: boolean; ffmpeg: boolean; activeOrderIds: string[] }>('/health')
}

export async function startLocalOrderRecording(orderId: string, startedAt: string) {
  const config = getLocalRecorderConfig()
  if (config.provider !== 'local_rtsp' || !config.rtspUrl) return
  await recorderRequest('/recordings/start', { orderId, startedAt, rtspUrl: config.rtspUrl, cameraName: config.cameraName })
}

export async function stopLocalOrderRecording(orderId: string, stoppedAt: string, tailSeconds = 30) {
  const config = getLocalRecorderConfig()
  if (config.provider !== 'local_rtsp') return
  await recorderRequest('/recordings/stop', { orderId, stoppedAt, tailSeconds })
}

export async function getLocalOrderReplay(orderId: string, timestamp: string) {
  const config = getLocalRecorderConfig()
  if (config.provider !== 'local_rtsp') return null
  const result = await recorderRequest<{ url: string }>(`/recordings/replay?orderId=${encodeURIComponent(orderId)}&timestamp=${encodeURIComponent(timestamp)}`)
  return { ...result, provider: 'local_rtsp' as const }
}
