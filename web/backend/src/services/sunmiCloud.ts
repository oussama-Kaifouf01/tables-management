import crypto from 'node:crypto';

export async function bindSunmiPrinter(args: { msn: string; shopId: string }) {
  const appId = String(process.env.SUNMI_APP_ID ?? '').trim();
  const appKey = String(process.env.SUNMI_APP_KEY ?? '').trim();
  if (!appId || !appKey) throw new Error('SUNMI_APP_ID and SUNMI_APP_KEY are not configured.');
  const params = { app_id: appId, msn: args.msn, shop_id: args.shopId, timestamp: String(Math.floor(Date.now() / 1000)) };
  const signingString = Object.keys(params).sort().map((key) => `${key}=${params[key as keyof typeof params]}`).join('&');
  const sign = crypto.createHash('md5').update(`${signingString}${appKey}`, 'utf8').digest('hex').toUpperCase();
  const baseUrl = String(process.env.SUNMI_CLOUD_ENVIRONMENT ?? 'production').toLowerCase() === 'uat' ? 'https://uat.openapi.sunmi.com' : 'https://openapi.eu.sunmi.com';
  const response = await fetch(`${baseUrl}/v1/printer/printerAdd`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...params, sign }) });
  const raw = await response.text();
  let result: any;
  try { result = JSON.parse(raw); } catch { result = { raw }; }
  if (!response.ok) throw new Error(`SUNMI binding HTTP ${response.status}: ${raw.slice(0, 500)}`);
  return result;
}
