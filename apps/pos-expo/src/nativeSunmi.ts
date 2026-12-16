import { Platform } from 'react-native'
import * as SunmiPrinterLibrary from '@mitsuharu/react-native-sunmi-printer-library'

export async function printBuiltinBitmap(data: string, width: number): Promise<void> {
  if (Platform.OS !== 'android') throw new Error('Sunmi built-in printing is available on Android only.')
  if (!data || !Number.isFinite(width) || width < 1 || width > 576) throw new Error('Invalid Sunmi receipt bitmap.')
  await SunmiPrinterLibrary.prepare()
  const base64 = data.includes(',') ? data.slice(data.indexOf(',') + 1) : data
  await SunmiPrinterLibrary.printImage(base64, Math.round(width), 'binary')
  await SunmiPrinterLibrary.lineWrap(3)
}
