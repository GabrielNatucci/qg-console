import { CHECK_INTERVAL_MS, getDatabase, getMonitoredService, listServices, saveCheck } from '@qg/core';
import { Queue, Worker } from 'bullmq';

const redisUrl = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';
const connection = { url: redisUrl };
const queueName = 'qg-monitoring';

getDatabase();
const queue = new Queue<{ id?: number }>(queueName, { connection });
await queue.upsertJobScheduler('scan-services', { every: CHECK_INTERVAL_MS }, {
  name: 'scan',
  data: {},
  opts: { removeOnComplete: true, removeOnFail: 100 }
});

const worker = new Worker<{ id?: number }>(queueName, async (job) => {
  if (job.name === 'scan') {
    const services = listServices().filter((service) => service.monitoring);
    if (services.length > 0) {
      await queue.addBulk(services.map(({ id }) => ({
        name: 'check',
        data: { id },
        opts: { deduplication: { id: String(id) }, removeOnComplete: true, removeOnFail: 100 }
      })));
    }
    return;
  }

  if (job.data.id === undefined) throw new Error('Checagem sem ID de serviço');
  const service = getMonitoredService(job.data.id);
  if (!service) return;

  const start = performance.now();
  let online = false;
  try {
    const response = await fetch(service.url, {
      signal: AbortSignal.timeout(5000),
      redirect: 'manual'
    });
    online = response.status >= 200 && response.status < 400;
    await response.body?.cancel();
  } catch {
    online = false;
  }
  saveCheck(service.id, online, Math.round(performance.now() - start), Date.now());
}, { connection, concurrency: 4 });

worker.on('error', (error) => console.error(error));
worker.on('failed', (job, error) => console.error('Falha no job', job?.id, error));

async function shutdown() {
  await worker.close();
  await queue.close();
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
