import assert from 'node:assert/strict';
import { buildServer, DEFAULT_CONFIG } from 'pay-sandbox';
import { HashAlgorithm, ProductCode, VNPay, VnpLocale } from 'vnpay';
import { vnpayPaymentWindow } from '../src/modules/order/vnpay.js';

assert.deepEqual(vnpayPaymentWindow(new Date('2026-12-21T16:55:00Z')), {
  vnp_CreateDate: 20261221235500,
  vnp_ExpireDate: 20261222001000,
});

const config = DEFAULT_CONFIG.providers.vnpay;
const sandbox = await buildServer({
  config: {
    host: '127.0.0.1',
    port: 0,
    providers: { ...DEFAULT_CONFIG.providers },
  },
});

try {
  const baseUrl = await sandbox.app.listen({ host: '127.0.0.1', port: 0 });
  const vnpay = new VNPay({
    vnpayHost: `${baseUrl}/vnpay`,
    tmnCode: config.tmnCode,
    secureSecret: config.hashSecret,
    hashAlgorithm: HashAlgorithm.SHA512,
  });
  const paymentUrl = vnpay.buildPaymentUrl({
    vnp_Amount: 125_000,
    ...vnpayPaymentWindow(),
    vnp_IpAddr: '127.0.0.1',
    vnp_TxnRef: 'VNP-TEST-ORDER-001',
    vnp_OrderInfo: 'Thanh toan don hang test',
    vnp_OrderType: ProductCode.Other,
    vnp_ReturnUrl: 'http://localhost:5173/#/don-hang/test',
    vnp_Locale: VnpLocale.VN,
  });

  const validResponse = await fetch(paymentUrl);
  const validPage = await validResponse.text();
  assert.equal(validResponse.status, 200, validPage);
  assert.match(validPage, /VNPAY/);

  const tamperedUrl = new URL(paymentUrl);
  tamperedUrl.searchParams.set('vnp_Amount', '12500001');
  const invalidResponse = await fetch(tamperedUrl);
  assert.equal(invalidResponse.status, 400);

  console.log('VNPay sandbox signature: valid URL accepted; tampered URL rejected.');
} finally {
  await sandbox.app.close();
}
