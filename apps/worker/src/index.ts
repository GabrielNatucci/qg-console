import { startWorker } from './worker.js';

const worker = startWorker();

function shutdown() {
  worker.stop().then(
    () => process.exit(0),
    (error) => {
      console.error('[qg-worker] Falha ao parar:', error);
      process.exit(1);
    }
  );
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
