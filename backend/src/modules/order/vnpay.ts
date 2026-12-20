import { HashAlgorithm, VNPay, type ReturnQueryFromVNPay } from 'vnpay';
import { env } from '../../config/env.js';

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
