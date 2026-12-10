import assert from 'node:assert/strict';

const origin = process.env.QG_ORIGIN ?? 'http://localhost:3000';

const health = await fetch(new URL('/healthz', origin));
assert.equal(health.status, 200, 'GET /healthz deve responder 200');

const response = await fetch(origin);
assert.equal(response.status, 200, 'GET / deve responder 200');
const html = await response.text();

assert.match(html, /<h1[^>]*>Homelab<\/h1>/, 'título do painel');
assert.match(html, /Seus serviços na rede local/, 'subtítulo do painel');
assert.doesNotMatch(html, /Bem-vindo ao QG Console!/, 'página de boas-vindas removida');

const expected = [
  { name: 'Jellyfin', group: 'Mídia', status: 'Online', host: 'jellyfin.lan:8096', url: 'http://jellyfin.lan:8096' },
  { name: 'Home Assistant', group: 'Casa', status: 'Online', host: 'homeassistant.lan:8123', url: 'http://homeassistant.lan:8123' },
  { name: 'Portainer', group: 'Infraestrutura', status: 'Online', host: 'portainer.lan:9443', url: 'https://portainer.lan:9443' },
  { name: 'Pi-hole', group: 'Rede', status: 'Online', host: 'pihole.lan/admin', url: 'http://pihole.lan/admin' },
  { name: 'Grafana', group: 'Monitoramento', status: 'Online', host: 'grafana.lan:3000', url: 'http://grafana.lan:3000' },
  { name: 'Nextcloud', group: 'Arquivos', status: 'Offline', host: 'nextcloud.lan', url: 'http://nextcloud.lan' },
  { name: 'Immich', group: 'Fotos', status: 'Online', host: 'immich.lan:2283', url: 'http://immich.lan:2283' },
  { name: 'Syncthing', group: 'Sincronização', status: 'Online', host: 'syncthing.lan:8384', url: 'http://syncthing.lan:8384' },
  { name: 'Uptime Kuma', group: 'Monitoramento', status: 'Online', host: 'uptime.lan:3001', url: 'http://uptime.lan:3001' }
];

// Cada cartão é validado isoladamente, na ordem do design.
const cards = [...html.matchAll(/<article class="card[\s\S]*?<\/article>/g)].map((match) => match[0]);
assert.equal(cards.length, expected.length, 'quantidade de cartões');

const text = (fragment) =>
  fragment
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

expected.forEach((service, index) => {
  const card = cards[index];
  const label = `cartão ${index + 1} (${service.name})`;

  assert.match(card, new RegExp(`<h3[^>]*>${service.name}</h3>`), `${label}: nome`);
  assert.match(card, new RegExp(`>${service.group}</p>`), `${label}: grupo`);

  // O status precisa estar em texto, não só na cor.
  const status = card.match(/<p class="status status--(online|offline)[^"]*">([\s\S]*?)<\/p>/);
  assert.ok(status, `${label}: status`);
  assert.equal(status[1], service.status.toLowerCase(), `${label}: classe do status`);
  assert.equal(text(status[2]), `Status: ${service.status}`, `${label}: texto do status`);

  const link = card.match(/<a class="card__link[^"]*" href="([^"]+)"([^>]*)>([\s\S]*?)<\/a>/);
  assert.ok(link, `${label}: link`);
  assert.equal(link[1], service.url, `${label}: destino do link`);
  assert.match(link[2], /target="_blank"/, `${label}: abre em nova aba`);
  assert.match(link[2], /rel="noopener noreferrer"/, `${label}: rel do link`);
  assert.ok(text(link[3]).startsWith(service.host), `${label}: host`);
});

console.log(`smoke ok: ${origin}`);
