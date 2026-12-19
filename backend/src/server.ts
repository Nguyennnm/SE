import app from './app.js';
import { env } from './config/env.js';
import { checkDatabaseConnection, isDatabaseConnected } from './config/database.js';
import { startRagWorker } from './modules/ai-advisor/admin/rag-worker.js';

async function bootstrap() {
  console.log('--- Khởi động Backend Smart Electronics Store ---');
  console.log(`Môi trường: ${env.NODE_ENV}`);
  
  // Kiểm tra kết nối cơ sở dữ liệu (PostgreSQL)
  await checkDatabaseConnection();
  const stopRagWorker = startRagWorker();

  const server = app.listen(env.PORT, () => {
    console.log(`[Server] Backend đang chạy tại http://localhost:${env.PORT}`);
    console.log(`[Server] Endpoint API Tìm kiếm: http://localhost:${env.PORT}/api/products/search`);
    console.log(`[Server] Endpoint Healthcheck: http://localhost:${env.PORT}/api/health`);
  });

  const reconnectTimer = setInterval(() => {
    if (!isDatabaseConnected()) {
      void checkDatabaseConnection();
    }
  }, 5_000);

  // Graceful shutdown
  const handleExit = () => {
    clearInterval(reconnectTimer);
    console.log('\n[Server] Đang đóng kết nối...');
    server.close(async () => {
      await stopRagWorker();
      console.log('[Server] Đã dừng server.');
      process.exit(0);
    });
  };

  process.on('SIGINT', handleExit);
  process.on('SIGTERM', handleExit);
}

bootstrap().catch((err) => {
  console.error('[Server] Lỗi khởi động:', err);
  process.exit(1);
});
