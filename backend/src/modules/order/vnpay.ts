import { HashAlgorithm, VNPay, type ReturnQueryFromVNPay } from 'vnpay';
import { env } from '../../config/env.js';

const vietnamClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function formatVnpayTimestamp(date: Date): number {
  const parts = Object.fromEntries(vietnamClock.formatToParts(date).map(({ type, value }) => [type, value]));
  const { year, month, day, hour, minute, second } = parts;
  return Number(`${year}${month}${day}${hour}${minute}${second}`);
}

export function vnpayPaymentWindow(createdAt = new Date()) {
  const expiresAt = new Date(createdAt.getTime() + 15 * 60_000);
  return {
    vnp_CreateDate: formatVnpayTimestamp(createdAt),
    vnp_ExpireDate: formatVnpayTimestamp(expiresAt),
  };
}

export const vnpayClient = new VNPay({
  vnpayHost: env.PAY_SANDBOX_URL,
  tmnCode: env.VNPAY_TMN_CODE,
  secureSecret: env.VNPAY_HASH_SECRET,
  hashAlgorithm: HashAlgorithm.SHA512,
});

export function parseVnpayQuery(input: unknown): ReturnQueryFromVNPay | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;

  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!key.startsWith('vnp_')) continue;
    if (typeof value !== 'string' && typeof value !== 'number') return null;
    params[key] = String(value);
  }

  const txnRef = params.vnp_TxnRef;
  const orderInfo = params.vnp_OrderInfo;
  const amount = params.vnp_Amount;
  const responseCode = params.vnp_ResponseCode;
  if (!txnRef || !orderInfo || !amount || !responseCode || !params.vnp_SecureHash) return null;

  return {
    ...params,
    vnp_TxnRef: txnRef,
    vnp_OrderInfo: orderInfo,
    vnp_Amount: amount,
    vnp_ResponseCode: responseCode,
  };
}
