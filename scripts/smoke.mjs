import assert from 'node:assert/strict';

const origin = process.env.QG_ORIGIN ?? 'http://localhost:3000';

const health = await fetch(new URL('/healthz', origin));
assert.equal(health.status, 200, 'GET /healthz deve responder 200');

const response = await fetch(origin);
assert.equal(response.status, 200, 'GET / deve responder 200');
const html = await response.text();

assert.match(html, /<h1[^>]*>Homelab<\/h1>/, 'título do painel');
assert.match(html, /Seus serviços na rede local/, 'subtítulo do painel');

const services = [
  ['Jellyfin', 'jellyfin.lan:8096'],
  ['Home Assistant', 'homeassistant.lan:8123'],
  ['Portainer', 'portainer.lan:9443'],
  ['Pi-hole', 'pihole.lan/admin'],
  ['Grafana', 'grafana.lan:3000'],
  ['Nextcloud', 'nextcloud.lan'],
  ['Immich', 'immich.lan:2283'],
  ['Syncthing', 'syncthing.lan:8384'],
  ['Uptime Kuma', 'uptime.lan:3001']
];
for (const [name, host] of services) {
  assert.match(html, new RegExp(`<h2[^>]*>${name}</h2>`), `cartão ${name}`);
  assert.ok(html.includes(host), `host de ${name}`);
}

const cards = html.match(/<article class="card/g) ?? [];
assert.equal(cards.length, services.length, 'quantidade de cartões');

// O status precisa estar em texto, não só na cor.
const online = html.match(/status--online/g) ?? [];
const offline = html.match(/status--offline/g) ?? [];
assert.equal(online.length, 8, 'serviços online');
assert.equal(offline.length, 1, 'serviços offline');
assert.match(html, /Online/);
assert.match(html, /Offline/);

assert.doesNotMatch(html, /Bem-vindo ao QG Console!/, 'página de boas-vindas removida');

console.log(`smoke ok: ${origin}`);
