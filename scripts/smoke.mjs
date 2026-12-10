import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';

const origin = process.env.QG_ORIGIN ?? 'http://localhost:3000';
const name = `Smoke ${Date.now()}`;
const response = await fetch(origin, {
  method: 'POST',
  headers: { Origin: origin },
  body: new URLSearchParams({
    name,
    url: process.env.SMOKE_TARGET ?? 'http://web:3000/healthz',
    monitoring: 'on'
  })
});
assert.equal(response.status, 200);
assert.match(await response.text(), /Serviço cadastrado/);

const deadline = Date.now() + 90_000;
while (Date.now() < deadline) {
  const page = await fetch(origin);
  assert.equal(page.status, 200);
  const row = (await page.text()).split('</li>').find((item) => item.includes(`>${name}</a>`));
  if (row?.includes('Disponível')) {
    console.log('Cadastro, fila, checagem e resultado persistido validados.');
    process.exit(0);
  }
  await setTimeout(2000);
}
throw new Error('O resultado da checagem não apareceu no painel.');
