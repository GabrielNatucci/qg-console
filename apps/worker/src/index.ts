import { getDatabase } from '@qg/core';
import { Queue } from 'bullmq';

getDatabase();

const queue = new Queue('qg-monitoring', {
  connection: { url: process.env.REDIS_URL ?? 'redis://127.0.0.1:6379' }
});

queue.on('error', (error) => console.error(error));

async function shutdown() {
  await queue.close();
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);

await queue.waitUntilReady();
