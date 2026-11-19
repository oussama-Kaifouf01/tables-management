import * as Crypto from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'

const TOKEN_KEY = 'ordevo.pos.auth.token'
const USER_KEY = 'ordevo.pos.auth.user'
const DEVICE_KEY = 'ordevo.pos.device.record'
const DEVICE_ID_KEY = 'ordevo.pos.device.id'

export type NativeCredentials = {
  jwt: string
  user: unknown
  device: unknown
}

export async function loadCredentials(): Promise<NativeCredentials | null> {
  const [jwt, userJson, deviceJson] = await Promise.all([
    SecureStore.getItemAsync(TOKEN_KEY),
    SecureStore.getItemAsync(USER_KEY),
    SecureStore.getItemAsync(DEVICE_KEY),
  ])
  if (!jwt || !userJson || !deviceJson) return null
  try {
    return { jwt, user: JSON.parse(userJson), device: JSON.parse(deviceJson) }
  } catch {
    await clearCredentials()
    return null
  }
}

export async function saveCredentials(credentials: NativeCredentials): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(TOKEN_KEY, credentials.jwt),
    SecureStore.setItemAsync(USER_KEY, JSON.stringify(credentials.user)),
    SecureStore.setItemAsync(DEVICE_KEY, JSON.stringify(credentials.device)),
  ])
}

export async function clearCredentials(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(TOKEN_KEY),
    SecureStore.deleteItemAsync(USER_KEY),
    SecureStore.deleteItemAsync(DEVICE_KEY),
  ])
}

export async function getDeviceId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(DEVICE_ID_KEY)
  if (existing) return existing
  const created = Crypto.randomUUID()
  await SecureStore.setItemAsync(DEVICE_ID_KEY, created)
  return created
}
