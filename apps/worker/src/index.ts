import { startWorker } from './worker.js';

const worker = startWorker();

process.once('SIGTERM', () => worker.stop());
process.once('SIGINT', () => worker.stop());
