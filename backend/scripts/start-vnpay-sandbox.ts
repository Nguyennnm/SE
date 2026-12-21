import { buildServer, DEFAULT_CONFIG } from 'pay-sandbox';
import { env } from '../src/config/env.js';

const sandbox = await buildServer({
  config: {
    host: env.PAY_SANDBOX_HOST,
    port: env.PAY_SANDBOX_PORT,
    providers: {
      ...DEFAULT_CONFIG.providers,
      vnpay: {
        ...DEFAULT_CONFIG.providers.vnpay,
        tmnCode: env.VNPAY_TMN_CODE,
        hashSecret: env.VNPAY_HASH_SECRET,
        ipnUrl: env.VNPAY_IPN_URL,
        defaultReturnUrl: env.VNPAY_RETURN_URL,
        ipnMethod: 'GET',
      },
    },
  },
});
if (process.env.RENDER === 'true') {
  sandbox.app.get('/health', () => ({ status: 'ok' }));

  sandbox.app.addHook('onRequest', async (request, reply) => {
    const path = request.routeOptions.url;
    const allowed =
      (request.method === 'GET' &&
        (path === '/health' || path === '/vnpay/paymentv2/vpcpay.html')) ||
      (request.method === 'POST' && path === '/vnpay/pay/:txnRef');

    if (!allowed) return reply.code(404).send({ error: 'Not found' });
  });
}
const address = await sandbox.app.listen({ port: sandbox.config.port, host: sandbox.config.host });
console.log(`pay-sandbox VNPay đang chạy: ${address}/dashboard`);
console.log(`VNPay IPN URL: ${sandbox.config.providers.vnpay.ipnUrl}`);

let closing = false;
const shutdown = async () => {
  if (closing) return;
  closing = true;
  await sandbox.app.close();
};

process.on('SIGINT', () => { void shutdown(); });
process.on('SIGTERM', () => { void shutdown(); });
