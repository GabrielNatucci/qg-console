import assert from 'node:assert/strict';

const origin = process.env.QG_ORIGIN ?? 'http://localhost:3000';
const response = await fetch(origin);
assert.equal(response.status, 200);
assert.match(await response.text(), /<h1>Bem-vindo ao QG Console!<\/h1>/);
