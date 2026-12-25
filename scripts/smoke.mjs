import assert from 'node:assert/strict';

// Endereço da stack: QG_URL ou, sem ela, a porta publicada em QG_PORT.
const origin = process.env.QG_URL || `http://localhost:${process.env.QG_PORT || 3000}`;

const health = await fetch(new URL('/healthz', origin));
assert.equal(health.status, 200, 'GET /healthz deve responder 200');

// `/` abre o primeiro painel na rota dele, que pode ser favoritada.
const root = await fetch(origin, { redirect: 'manual' });
assert.equal(root.status, 307, 'GET / redireciona para o primeiro painel');
const home = new URL(root.headers.get('location'), origin).pathname;
assert.match(home, /^\/painel\/[1-9]\d*$/, 'rota do primeiro painel');

const response = await fetch(new URL(home, origin));
assert.equal(response.status, 200, `GET ${home} deve responder 200`);
const html = await response.text();
assert.match(html, /<a[^>]*href="\/painel\/\d+"[^>]*aria-current="page"/, 'seletor marca o painel atual');
assert.match(html, /<html[^>]*data-theme="(estacao|obsidiana|mare|ambar)"/, 'página com o tema da aplicação');
const missing = await fetch(new URL('/painel/999999', origin));
assert.equal(missing.status, 404, 'painel inexistente responde 404');
const missingHtml = await missing.text();
assert.match(missingHtml, /<a[^>]*href="\/"[^>]*>Ir para o primeiro painel<\/a>/, 'página 404 leva de volta ao primeiro painel');
assert.match(missingHtml, /Este painel não existe/, '404 de painel explica que ele pode ter sido removido');
const unknownPage = await fetch(new URL('/endereco-inexistente', origin));
assert.equal(unknownPage.status, 404, 'endereço desconhecido responde 404');
assert.match(await unknownPage.text(), /Este endereço não existe/, '404 genérico não fala em painel removido');

// Homelab numa instalação nova; o admin pode ter renomeado o painel.
assert.match(html, /<h1[^>]*>[^<]+<\/h1>/, 'título do painel');
assert.match(html, /Seus serviços na rede local/, 'subtítulo do painel');
assert.doesNotMatch(html, /Bem-vindo ao QG Console!/, 'página de boas-vindas removida');

/**
 * Confere que os favicons (32 e 192 px) e, se `mark`, a marca da barra (36 e
 * 72 px) usam a variante QG Terminal do tema. Devolve os caminhos dos ícones.
 */
function assertBrand(page, theme, label, { mark = true } = {}) {
  const small = page.match(/<link rel="icon"[^>]* sizes="32x32" href="([^"]*\/icons\/qg-terminal-(\w+)-32\.png)"/);
  const large = page.match(/<link rel="icon"[^>]* sizes="192x192" href="([^"]*\/icons\/qg-terminal-(\w+)-192\.png)"/);
  assert.ok(small && large, `${label}: favicons de 32 e 192 px`);
  assert.equal(page.match(/<link rel="icon"/g).length, 2, `${label}: só os dois favicons do tema`);
  assert.deepEqual([small[2], large[2]], [theme, theme], `${label}: favicons do tema ${theme}`);
  const paths = [small[1], large[1]];
  if (mark) {
    const icon = page.match(
      /<img class="brand__mark[^"]*" src="([^"]*\/icons\/qg-terminal-(\w+)-36\.png)"[^>]* srcset="[^"]*\/icons\/qg-terminal-(\w+)-36\.png 1x, ([^"]*\/icons\/qg-terminal-(\w+)-72\.png) 2x"/
    );
    assert.ok(icon, `${label}: marca QG Terminal`);
    assert.deepEqual([icon[2], icon[3], icon[5]], [theme, theme, theme], `${label}: marca do tema ${theme}`);
    paths.push(icon[1], icon[4]);
  }
  return paths;
}

/** Confere que os ícones existem e são servidos como PNG. */
async function assertIconsServed(paths, base) {
  for (const path of paths) {
    const icon = await fetch(new URL(path, base));
    assert.equal(icon.status, 200, `GET ${path} deve responder 200`);
    assert.equal(icon.headers.get('content-type'), 'image/png', `${path} servido como PNG`);
    await icon.arrayBuffer();
  }
}

const themeOf = (page) => page.match(/<html[^>]*data-theme="(\w+)"/)?.[1];
await assertIconsServed(assertBrand(html, themeOf(html), 'painel'), response.url);
assertBrand(missingHtml, themeOf(missingHtml), 'página 404', { mark: false });

const text = (fragment) =>
  fragment
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Cartões da grade, cada um com nome, status, link e host. */
function parseCards(page) {
  return [...page.matchAll(/<article class="card[\s\S]*?<\/article>/g)].map(([card], index) => {
    const label = `cartão ${index + 1}`;
    const name = card.match(/<h3[^>]*>([\s\S]*?)<\/h3>/);
    assert.ok(name, `${label}: nome`);

    // O status precisa estar em texto, não só na cor.
    const status = card.match(/<p class="status status--(online|offline|pending|disabled|stale)[^"]*"[^>]*>([\s\S]*?)<\/p>/);
    assert.ok(status, `${label}: status`);
    const labels = { online: 'Online', offline: 'Offline', pending: 'Pendente', disabled: 'Desativado', stale: 'Desatualizado' };
    const statusText = text(status[2]);
    const expectedText = `Status: ${labels[status[1]]}`;
    // Online e offline (com resposta 5xx) podem vir com a latência: "Status: Online · 12 ms".
    const withLatency = ['online', 'offline'].includes(status[1]) && new RegExp(`^${expectedText} · \\d+ ms$`).test(statusText);
    assert.ok(
      statusText === expectedText || withLatency,
      `${label}: texto do status (${statusText})`
    );

    const link = card.match(/<a class="card__link[^"]*" href="([^"]+)"([^>]*)>([\s\S]*?)<\/a>/);
    assert.ok(link, `${label}: link`);
    assert.match(link[2], /target="_blank"/, `${label}: abre em nova aba`);
    assert.match(link[2], /rel="noopener noreferrer"/, `${label}: rel do link`);
    const host = card.match(/<span class="card__host[^"]*">([\s\S]*?)<\/span>/);
    assert.ok(host, `${label}: host`);
    // Todo cartão tem um ícone: o escolhido ou o padrão.
    const icon = card.match(/class="card__icon[^"]*"[^>]*><svg[^>]*data-icon="([\w-]+)"/);
    assert.ok(icon, `${label}: ícone`);

    return {
      name: text(name[1]),
      status: status[1],
      statusText,
      url: link[1],
      host: text(host[1]),
      icon: icon[1],
      // Os grupos foram removidos (#40): nenhum cartão mostra a linha do grupo.
      hasGroup: /card__group/.test(card)
    };
  });
}

/** Contadores da faixa Saúde da rede, ou `undefined` se ela não estiver na página. */
function parseHealth(page) {
  const band = page.match(/<section class="health[\s\S]*?<\/section>/)?.[0];
  if (!band) return undefined;
  assert.match(band, /<h2[^>]*>Saúde da rede<\/h2>/, 'título da faixa Saúde da rede');
  const count = (key) => {
    const value = band.match(new RegExp(`data-count="${key}"[\\s\\S]*?<span class="visually-hidden[^"]*">(\\d+)<\/span>`));
    assert.ok(value, `Saúde da rede: contador ${key}`);
    return Number(value[1]);
  };
  return { online: count('online'), offline: count('offline'), registered: count('registered') };
}

/** O painel mostra Relógio e clima no lugar da faixa Saúde da rede. */
function showsClock(page) {
  return /data-widgets="clock-weather"/.test(page);
}

/** Os contadores da faixa batem com os cartões da mesma página. */
function assertHealthMatchesCards(page, label) {
  const pageCards = parseCards(page);
  const health = parseHealth(page);
  if (showsClock(page)) {
    assert.equal(health, undefined, `${label}: com Relógio e clima, sem faixa Saúde da rede`);
    return;
  }
  if (pageCards.length === 0) {
    assert.equal(health, undefined, `${label}: sem serviços, sem faixa Saúde da rede`);
    return;
  }
  assert.deepEqual(
    health,
    {
      online: pageCards.filter((card) => card.status === 'online').length,
      offline: pageCards.filter((card) => card.status === 'offline').length,
      registered: pageCards.length
    },
    `${label}: contadores da Saúde da rede batem com os cartões`
  );
}

const cards = parseCards(html);
assertHealthMatchesCards(html, 'página inicial');
if (cards.length === 0) {
  assert.match(html, /Nenhum serviço cadastrado/, 'estado vazio sem serviços');
  assert.match(html, /<a href="\/login\?next=%2Fpainel%2F\d+"[^>]*>Entre como admin<\/a>/, 'estado vazio convida o visitante a entrar');
}

// Acesso de administrador.
const editLabels = ['Editar painel', 'Adicionar serviço', 'Configurações'];
const hasEditActions = (page) => editLabels.every((label) => page.includes(`aria-label="${label}"`));

assert.ok(!editLabels.some((label) => html.includes(`aria-label="${label}"`)), 'visitante não vê ações de edição');
assert.match(html, /<a[^>]*href="\/login\?next=%2Fpainel%2F\d+"[^>]*>Entrar<\/a>/, 'visitante vê o link Entrar');

const loginPage = await fetch(new URL('/login', origin));
assert.equal(loginPage.status, 200, 'GET /login deve responder 200');
const loginHtml = await loginPage.text();
assert.match(loginHtml, /type="password"/, 'formulário de login');
assertBrand(loginHtml, themeOf(loginHtml), 'login');

function post(path, { base = origin, cookie, body = new URLSearchParams(), headers = {} } = {}) {
  return fetch(new URL(path, base), {
    method: 'POST',
    redirect: 'manual',
    // Como o envio de um formulário pelo navegador; sem isso o SvelteKit responde em JSON.
    headers: {
      accept: 'text/html',
      'content-type': 'application/x-www-form-urlencoded',
      origin: new URL(base).origin,
      ...(cookie ? { cookie } : {}),
      ...headers
    },
    body
  });
}

/** Envia um formulário como o `use:enhance` do SvelteKit e devolve o resultado da action. */
async function action(path, cookie, fields, base = origin) {
  const response = await post(path, {
    base,
    cookie,
    body: new URLSearchParams(fields),
    headers: { accept: 'application/json', 'x-sveltekit-action': 'true' }
  });
  return { status: response.status, result: await response.json() };
}

const anonymousWrite = await post(`${home}?/addService`, { body: new URLSearchParams({ name: 'x' }) });
assert.equal(anonymousWrite.status, 401, 'escrita sem sessão é recusada');
const anonymousAction = await action(`${home}?/addService`, undefined, { name: 'x', url: 'http://x.lan' });
assert.equal(anonymousAction.status, 401, 'cadastro sem sessão é recusado');
assert.equal(anonymousAction.result.type, 'error', 'cadastro sem sessão: resultado de erro para o modal');

const crossSiteWrite = await post('/login', { headers: { origin: 'http://evil.example' } });
assert.equal(crossSiteWrite.status, 403, 'escrita de outra origem é recusada');
const { host: panelHost, protocol: panelProtocol } = new URL(origin);
const otherScheme = `${panelProtocol === 'https:' ? 'http' : 'https'}://${panelHost}`;
assert.equal((await post('/login', { headers: { origin: otherScheme } })).status, 403, 'escrita com outro esquema no Origin é recusada');
// O segundo formato não é de formulário: só a checagem do próprio painel o recusa.
for (const contentType of ['application/x-www-form-urlencoded', 'application/json']) {
  const withoutOrigin = await fetch(new URL('/login', origin), {
    method: 'POST',
    redirect: 'manual',
    headers: { accept: 'text/html', 'content-type': contentType },
    body: ''
  });
  assert.equal(withoutOrigin.status, 403, `escrita sem Origin é recusada (${contentType})`);
}

// Atrás de um proxy: com QG_PROTOCOL_HEADER e QG_HOST_HEADER iguais aos da stack, o smoke
// se passa pelo proxy HTTPS. Sem elas, os mesmos cabeçalhos precisam ser ignorados.
// Se QG_URL já é HTTPS, há um proxy de verdade no caminho e a simulação não se aplica.
const protocolHeader = panelProtocol === 'http:' ? process.env.QG_PROTOCOL_HEADER : undefined;
const hostHeader = process.env.QG_HOST_HEADER;
const proxyHost = hostHeader ? 'qg.example' : panelHost;
const proxyHeaders = {
  origin: `https://${proxyHost}`,
  [protocolHeader || 'x-forwarded-proto']: 'https',
  ...(hostHeader ? { [hostHeader]: proxyHost } : {})
};
if (panelProtocol === 'http:' && !protocolHeader) {
  assert.equal((await post('/login', { headers: proxyHeaders })).status, 403, 'cabeçalho de proxy não configurado é ignorado');
}

/** Cookie de sessão de uma resposta; o nome depende do esquema (HTTP ou HTTPS). */
const sessionCookieOf = (response) => response.headers.getSetCookie().find((c) => /^(__Host-qg_session|qg_session_http)=/.test(c));

const adminPassword = process.env.QG_ADMIN_PASSWORD;
if (adminPassword) {
  const loginResponse = await post('/login', { body: new URLSearchParams({ password: adminPassword }) });
  assert.equal(loginResponse.status, 303, 'login com a senha certa redireciona');
  const sessionCookie = sessionCookieOf(loginResponse);
  assert.ok(sessionCookie, 'login grava o cookie de sessão');
  assert.match(sessionCookie, /HttpOnly/i, 'cookie HttpOnly');
  assert.match(sessionCookie, /SameSite=Lax/i, 'cookie SameSite=Lax');
  assert.equal(/; *Secure/i.test(sessionCookie), panelProtocol === 'https:', 'cookie Secure só em HTTPS');
  const cookie = sessionCookie.split(';')[0];

  const adminPage = await (await fetch(origin, { headers: { cookie } })).text();
  assert.ok(hasEditActions(adminPage), 'admin vê as ações de edição');
  const addButton = adminPage.match(/<button[^>]*aria-label="Adicionar serviço"[^>]*>/)?.[0];
  assert.ok(addButton && !/\sdisabled/.test(addButton), 'botão Adicionar serviço habilitado');
  assert.match(adminPage, /<dialog[^>]*>[\s\S]*Adicionar serviço/, 'modal de cadastro presente');

  // Cadastro de serviço pelo modal (mesmo formato de requisição do use:enhance).
  const invalid = await action(`${home}?/addService`, cookie, { name: 'Smoke', url: 'smoke.lan:8080' });
  assert.equal(invalid.result.status, 400, 'URL sem esquema é recusada');
  assert.equal(invalid.result.type, 'failure', 'URL sem esquema: resultado de falha');
  assert.match(invalid.result.data, /http:\/\/ ou https:\/\//, 'URL sem esquema: mensagem clara');

  const serviceName = `Smoke ${Date.now()}`;
  const created = await action(`${home}?/addService`, cookie, {
    name: serviceName,
    url: 'http://smoke.invalid:8080/painel'
  });
  assert.equal(created.result.type, 'success', 'cadastro de serviço válido');

  const afterCreate = parseCards(await (await fetch(origin)).text());
  const card = afterCreate.find((item) => item.name === serviceName);
  assert.ok(card, 'serviço cadastrado aparece na grade');
  assert.equal(card.url, 'http://smoke.invalid:8080/painel', 'link do serviço cadastrado');
  assert.equal(card.host, 'smoke.invalid:8080/painel', 'host do serviço cadastrado');
  assert.equal(afterCreate.at(-1), card, 'serviço novo entra no fim da grade');
  assert.match(
    await (await fetch(origin, { headers: { cookie } })).text(),
    new RegExp(`aria-label="Editar ${serviceName}"`),
    'admin vê o botão de editar no cartão'
  );
  assert.doesNotMatch(await (await fetch(origin)).text(), /class="card__edit/, 'visitante não vê o botão de editar');

  // O mesmo container aceita login e escrita por outro endereço, sem configuração.
  const otherHost = { localhost: '127.0.0.1', '127.0.0.1': 'localhost' }[new URL(origin).hostname];
  if (otherHost) {
    const base = Object.assign(new URL(origin), { hostname: otherHost }).origin;
    const otherLogin = await post('/login', { base, body: new URLSearchParams({ password: adminPassword }) });
    assert.equal(otherLogin.status, 303, `login por ${base}`);
    const otherCookie = sessionCookieOf(otherLogin).split(';')[0];
    const otherName = `Smoke ${otherHost} ${Date.now()}`;
    const otherFields = { name: otherName, url: 'http://smoke.invalid/' };
    const otherCreated = await action(`${home}?/addService`, otherCookie, otherFields, base);
    assert.equal(otherCreated.result.type, 'success', `cadastro por ${base}`);
    const otherFlat = JSON.parse(otherCreated.result.data);
    const otherId = String(otherFlat[otherFlat[0].saved]);
    const otherEdited = await action(`${home}?/updateService`, otherCookie, { ...otherFields, id: otherId, version: '1', name: `${otherName} editado` }, base);
    assert.equal(otherEdited.result.type, 'success', `edição por ${base}`);
    assert.ok(
      parseCards(await (await fetch(origin)).text()).some((item) => item.name === `${otherName} editado`),
      'serviço editado pelo outro endereço aparece no painel'
    );
    const crossAddress = await post('/login', { base, headers: { origin: new URL(origin).origin } });
    assert.equal(crossAddress.status, 403, 'Origin de um endereço não vale para o outro');
    const otherRemoved = await action(`${home}?/deleteService`, otherCookie, { id: otherId }, base);
    assert.equal(otherRemoved.result.type, 'success', `remoção por ${base}`);
    assert.equal((await post('/logout', { base, cookie: otherCookie })).status, 303, `logout por ${base}`);
  }

  if (protocolHeader) {
    const proxied = await post('/login', { headers: proxyHeaders, body: new URLSearchParams({ password: adminPassword }) });
    assert.equal(proxied.status, 303, 'login atrás de um proxy HTTPS');
    const proxiedCookie = sessionCookieOf(proxied);
    assert.match(proxiedCookie ?? '', /^__Host-.*; *Secure/i, 'cookie Secure atrás de um proxy HTTPS');
    const secureCookie = proxiedCookie.split(';')[0];
    const proxiedWrite = await post(`${home}?/addService`, { headers: proxyHeaders, cookie: secureCookie });
    assert.equal(proxiedWrite.status, 400, 'escrita atrás do proxy passa pela sessão e chega à validação');
    const proxiedCross = await post('/login', { headers: { ...proxyHeaders, origin: 'https://evil.example' } });
    assert.equal(proxiedCross.status, 403, 'escrita de outra origem atrás do proxy é recusada');
    assert.equal((await post('/logout', { headers: proxyHeaders, cookie: secureCookie })).status, 303, 'logout atrás do proxy');
  }

  // Edição: o id vem do resultado do cadastro.
  // `data` vem no formato do devalue: um vetor em que a raiz aponta para os valores por índice.
  const flat = JSON.parse(created.result.data);
  const id = String(flat[flat[0].saved]);
  assert.match(id, /^[1-9]\d*$/, 'cadastro devolve o id do serviço');
  const invalidEdit = await action(`${home}?/updateService`, cookie, { id, name: serviceName, url: 'ftp://smoke.invalid' });
  assert.equal(invalidEdit.result.status, 400, 'edição com URL ftp:// é recusada');

  const editedName = `${serviceName} editado`;
  const edited = await action(`${home}?/updateService`, cookie, { id, version: '1', name: editedName, url: 'https://smoke.invalid:8443/' });
  assert.equal(edited.result.type, 'success', 'edição de serviço válida');
  const afterEdit = parseCards(await (await fetch(origin)).text()).find((item) => item.name === editedName);
  assert.ok(afterEdit, 'cartão mostra o nome editado');
  assert.equal(afterEdit.url, 'https://smoke.invalid:8443/', 'cartão abre a URL editada');
  assert.equal(afterEdit.icon, 'default', 'serviço sem ícone usa o ícone padrão');
  assert.equal(afterEdit.hasGroup, false, 'cartão não mostra grupo');

  // Uma edição aberta antes da anterior (versão 1) é recusada e não desfaz nada.
  const staleEdit = await action(`${home}?/updateService`, cookie, { id, version: '1', name: serviceName, url: 'http://smoke.invalid/' });
  assert.equal(staleEdit.result.status, 409, 'edição desatualizada é recusada');
  assert.match(staleEdit.result.data, /Este serviço foi alterado em outra aba/, 'edição desatualizada: aviso de conflito');
  assert.equal(
    parseCards(await (await fetch(origin)).text()).find((item) => item.name === editedName)?.url,
    'https://smoke.invalid:8443/',
    'edição desatualizada não sobrescreve o serviço'
  );

  // Ícones: persistem e aparecem no cartão. Os grupos foram removidos: um campo
  // `group` enviado por um formulário antigo é ignorado, e a grade não tem filtro.
  const badIcon = await action(`${home}?/updateService`, cookie, { id, name: editedName, url: 'https://smoke.invalid:8443/', icon: 'nao-existe' });
  assert.equal(badIcon.result.status, 400, 'ícone fora do catálogo é recusado');
  const withIcon = await action(`${home}?/updateService`, cookie, {
    id,
    version: '2',
    name: editedName,
    url: 'https://smoke.invalid:8443/',
    group: 'Smoke grupo',
    icon: 'media'
  });
  assert.equal(withIcon.result.type, 'success', 'edição com ícone (grupo ignorado)');
  const iconPage = await (await fetch(origin)).text();
  const iconCard = parseCards(iconPage).find((item) => item.name === editedName);
  assert.equal(iconCard.icon, 'media', 'cartão mostra o ícone escolhido');
  assert.equal(iconCard.hasGroup, false, 'grupo enviado não aparece no cartão');
  assert.doesNotMatch(iconPage, /id="group-filter"|Todos os grupos/, 'grade sem filtro de grupos');
  assert.doesNotMatch(adminPage, /Novo grupo|name="group"/, 'modal de serviço sem campo Grupo');

  // Layout da grade: salvo por painel, exige login e persiste ao recarregar.
  const gridLayout = (page) => {
    const grid = page.match(/<ul[^>]*class="services[^"]*"[^>]*>/)?.[0];
    assert.ok(grid, 'grade de serviços');
    return {
      columns: grid.match(/data-columns="(\d)"/)?.[1],
      density: grid.match(/data-density="(\w+)"/)?.[1],
      style: grid.match(/--qg-grid-columns:\s*(\d)/)?.[1]
    };
  };
  const originalLayout = gridLayout(await (await fetch(origin)).text());
  assert.equal(originalLayout.style, originalLayout.columns, 'a grade usa as colunas salvas');
  assert.match(adminPage, /<dialog[^>]*>[\s\S]*Editar painel[\s\S]*Nome do painel[\s\S]*Salvar painel/, 'modal Editar painel presente');
  const editDashboardButton = adminPage.match(/<button[^>]*aria-label="Editar painel"[^>]*>/)?.[0];
  assert.ok(editDashboardButton && !/\sdisabled/.test(editDashboardButton), 'botão Editar painel habilitado');

  const anonymousLayout = await action(`${home}?/saveLayout`, undefined, { columns: '1', density: 'compact' });
  assert.equal(anonymousLayout.status, 401, 'salvar layout sem sessão é recusado');
  const invalidLayout = await action(`${home}?/saveLayout`, cookie, { columns: '9', density: 'compact' });
  assert.equal(invalidLayout.result.status, 400, 'layout com colunas fora das opções é recusado');
  const newLayout = originalLayout.columns === '2' ? { columns: '1', density: 'compact' } : { columns: '2', density: 'compact' };
  const savedLayout = await action(`${home}?/saveLayout`, cookie, newLayout);
  assert.equal(savedLayout.result.type, 'success', 'salvar layout');
  assert.deepEqual(
    gridLayout(await (await fetch(origin)).text()),
    { ...newLayout, style: newLayout.columns },
    'layout salvo persiste ao recarregar'
  );
  const restoredLayout = await action(`${home}?/saveLayout`, cookie, {
    columns: originalLayout.columns,
    density: originalLayout.density
  });
  assert.equal(restoredLayout.result.type, 'success', 'layout original restaurado');

  // Status ao vivo: o worker checa em segundo plano e o endpoint de polling reflete o resultado.
  const live = [
    // O web responde na rede interna do Compose.
    { name: `${serviceName} web`, url: 'http://web:3000/healthz', expected: 'online' },
    { name: `${serviceName} recusado`, url: 'http://127.0.0.1:9/', expected: 'offline' },
    { name: `${serviceName} metadados`, url: 'http://169.254.169.254/latest/meta-data/', expected: 'offline' },
    { name: `${serviceName} desligado`, url: 'http://web:3000/healthz', expected: 'disabled', monitoring: false }
  ];
  // Checagens já gravadas no intervalo atual, antes dos serviços deste smoke.
  const getAvailability = async () => (await (await fetch(new URL('/api/services', origin))).json()).availability;
  const recentSince = (await getAvailability()).buckets.at(-1).start;
  const recentTotals = (availability) =>
    availability.buckets
      .filter((bucket) => bucket.start >= recentSince)
      .reduce((sum, bucket) => ({ total: sum.total + bucket.total, online: sum.online + bucket.online }), {
        total: 0,
        online: 0
      });
  const recentBefore = recentTotals(await getAvailability());

  const liveIds = [];
  for (const item of live) {
    const fields = { name: item.name, url: item.url, options: '1' };
    if (item.monitoring !== false) fields.monitoring = 'on';
    const saved = await action(`${home}?/addService`, cookie, fields);
    assert.equal(saved.result.type, 'success', `cadastro de ${item.name}`);
    const savedFlat = JSON.parse(saved.result.data);
    liveIds.push(String(savedFlat[savedFlat[0].saved]));
  }

  const deadline = Date.now() + 30_000;
  let statuses;
  for (;;) {
    const response = await fetch(new URL('/api/services', origin));
    assert.equal(response.status, 200, 'GET /api/services');
    const { services } = await response.json();
    statuses = Object.fromEntries(services.map((service) => [service.name, service]));
    if (live.every((item) => statuses[item.name]?.status === item.expected)) break;
    if (Date.now() > deadline) {
      assert.fail(`status ao vivo: ${JSON.stringify(live.map((item) => [item.name, statuses[item.name]?.status]))}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  assert.ok(statuses[`${serviceName} web`].latencyMs >= 0, 'serviço online informa a latência');

  // Disponibilidade em 24 h: o worker grava o histórico e o polling devolve o agregado.
  const availability = await getAvailability();
  assert.ok([48, 49].includes(availability.buckets.length), 'disponibilidade: intervalos de 30 min (o primeiro e o último podem ser parciais)');
  assert.equal(availability.end - availability.start, 24 * 60 * 60_000, 'disponibilidade: janela de 24 h');
  // Só os intervalos a partir do início deste smoke, que nunca saem da janela durante o teste
  // (logo depois de :00 ou :30, as checagens novas podem estar em dois intervalos).
  const recentAfter = recentTotals(availability);
  const newOnline = recentAfter.online - recentBefore.online;
  const newOffline = recentAfter.total - recentAfter.online - (recentBefore.total - recentBefore.online);
  assert.ok(newOnline >= 1, `disponibilidade: checagens online novas no histórico (${newOnline})`);
  assert.ok(newOffline >= 2, `disponibilidade: checagens offline novas no histórico (${newOffline})`);

  const livePage = await (await fetch(origin)).text();
  const liveCards = parseCards(livePage);
  assertHealthMatchesCards(livePage, 'status ao vivo');
  // Com Relógio e clima no primeiro painel, a faixa Saúde da rede não aparece.
  if (!showsClock(livePage)) {
    assert.match(livePage, /<h3[^>]*>Disponibilidade nas últimas 24 h<\/h3>/, 'gráfico de disponibilidade na faixa');
    assert.ok([48, 49].includes((livePage.match(/class="chart__slot/g) ?? []).length), 'gráfico com um slot por intervalo');
    const liveHealth = parseHealth(livePage);
    assert.ok(liveHealth.online >= 1 && liveHealth.offline >= 2, 'Saúde da rede conta os serviços online e offline');
  }
  const webCard = liveCards.find((item) => item.name === `${serviceName} web`);
  // O cartão quadrado não mostra a latência (como no design); o retangular mostra.
  if (/data-card-shape="square"/.test(livePage)) {
    assert.match(webCard.statusText, /^Status: Online$/, 'cartão quadrado online sem latência');
  } else {
    assert.match(webCard.statusText, /^Status: Online · \d+ ms$/, 'cartão online mostra a latência');
  }
  assert.equal(
    liveCards.find((item) => item.name === `${serviceName} desligado`).statusText,
    'Status: Desativado',
    'cartão sem monitoramento mostra Desativado'
  );

  for (const liveId of liveIds) await action(`${home}?/deleteService`, cookie, { id: liveId });

  // Remoção: o cartão sai da grade.
  const removed = await action(`${home}?/deleteService`, cookie, { id });
  assert.equal(removed.result.type, 'success', 'remoção de serviço');
  const afterRemove = parseCards(await (await fetch(origin)).text());
  assert.ok(!afterRemove.some((item) => item.name === editedName), 'cartão removido sai da grade');

  // Vários painéis: cada um com seus serviços e layout, na própria rota.
  const anonymousDashboard = await action(`${home}?/createDashboard`, undefined, { name: 'x' });
  assert.equal(anonymousDashboard.status, 401, 'criar painel sem sessão é recusado');
  const dashboardName = `Smoke painel ${Date.now()}`;
  const newDashboard = await action(`${home}?/createDashboard`, cookie, { name: dashboardName });
  assert.equal(newDashboard.result.type, 'success', 'criar painel');
  const newDashboardFlat = JSON.parse(newDashboard.result.data);
  const otherPath = `/painel/${newDashboardFlat[newDashboardFlat[0].created]}`;
  const otherService = `${serviceName} outro painel`;
  assert.equal(
    (await action(`${otherPath}?/addService`, cookie, { name: otherService, url: 'http://smoke.invalid/' })).result.type,
    'success',
    'cadastro no painel novo'
  );
  assert.equal(
    (await action(`${otherPath}?/saveLayout`, cookie, { columns: '1', density: 'compact' })).result.type,
    'success',
    'layout do painel novo'
  );
  const otherPage = await (await fetch(new URL(otherPath, origin))).text();
  assert.match(otherPage, new RegExp(`<h1[^>]*>${dashboardName}</h1>`), 'a rota do painel novo abre direto nele');
  assert.deepEqual(parseCards(otherPage).map((item) => item.name), [otherService], 'painel novo só tem os próprios serviços');
  assert.equal(gridLayout(otherPage).columns, '1', 'painel novo usa o próprio layout');
  const homePage = await (await fetch(new URL(home, origin))).text();
  assert.ok(!parseCards(homePage).some((item) => item.name === otherService), 'serviço do painel novo não aparece no primeiro');
  if (parseCards(homePage).length > 0) {
    assert.deepEqual(gridLayout(homePage).columns, originalLayout.columns, 'layout do primeiro painel não muda');
  }
  assert.ok(homePage.includes(`>${dashboardName}</span>`), 'seletor lista o painel novo');
  // Tema da aplicação (o mesmo em todos os painéis e no login) e formato dos
  // cartões (por painel), aplicados no HTML.
  const cardShapeOf = (page) => page.match(/<ul[^>]*class="services[^"]*"[^>]*data-card-shape="(\w+)"/)?.[1];
  const appTheme = themeOf(homePage);
  assert.equal(themeOf(otherPage), appTheme, 'painel novo usa o tema da aplicação');
  assert.equal(cardShapeOf(otherPage), 'rectangular', 'painel novo começa com cartões retangulares');
  assert.match(adminPage, /<dialog[^>]*>[\s\S]*Configurações[\s\S]*Obsidiana[\s\S]*Maré[\s\S]*Âmbar[\s\S]*Quadrados/, 'modal Configurações presente');
  const settingsButton = adminPage.match(/<button[^>]*aria-label="Configurações"[^>]*>/)?.[0];
  assert.ok(settingsButton && !/\sdisabled/.test(settingsButton), 'botão Configurações habilitado');
  assert.equal((await action(`${otherPath}?/saveAppearance`, undefined, { theme: 'mare', cardShape: 'square' })).status, 401, 'configurações sem sessão são recusadas');
  assert.equal((await action(`${otherPath}?/saveAppearance`, cookie, { theme: 'neon', cardShape: 'square' })).result.status, 400, 'tema fora das opções é recusado');
  const homeShape = cardShapeOf(homePage);
  // O tema muda a aplicação toda: o `finally` devolve o tema original mesmo se
  // uma verificação falhar (o smoke pode rodar numa instalação em uso).
  try {
    for (const [theme, cardShape] of [['obsidiana', 'square'], ['mare', 'rectangular'], ['ambar', 'square']]) {
      const savedAppearance = await action(`${otherPath}?/saveAppearance`, cookie, { theme, cardShape });
      assert.equal(savedAppearance.result.type, 'success', `salvar tema ${theme}`);
      const themedPage = await (await fetch(new URL(otherPath, origin))).text();
      assert.equal(themeOf(themedPage), theme, `tema ${theme} persiste ao recarregar`);
      await assertIconsServed(assertBrand(themedPage, theme, `painel no tema ${theme}`), new URL(otherPath, origin));
      assert.equal(cardShapeOf(themedPage), cardShape, `cartões ${cardShape} persistem ao recarregar`);
      const homeThemed = await (await fetch(new URL(home, origin))).text();
      assert.equal(themeOf(homeThemed), theme, `tema ${theme} vale também para o primeiro painel`);
      assert.equal(cardShapeOf(homeThemed), homeShape, 'o formato dos cartões de um painel não muda o outro');
      assertBrand(homeThemed, theme, `primeiro painel no tema ${theme}`);
      const loginThemed = await (await fetch(new URL('/login', origin))).text();
      assert.equal(themeOf(loginThemed), theme, `login usa o tema ${theme}`);
      assertBrand(loginThemed, theme, `login no tema ${theme}`);
      const missingThemed = await (await fetch(new URL('/painel/999999', origin))).text();
      assert.equal(themeOf(missingThemed), theme, `página de erro usa o tema ${theme}`);
      assertBrand(missingThemed, theme, `página de erro no tema ${theme}`, { mark: false });
    }
    // Modal aberto antes de outra aba trocar o tema: sem mexer no tema, salvar
    // só o formato mantém o tema atual.
    const keptTheme = await action(`${otherPath}?/saveAppearance`, cookie, { themeChanged: '0', theme: 'obsidiana', cardShape: 'rectangular' });
    assert.equal(keptTheme.result.type, 'success', 'salvar só o formato');
    assert.equal(themeOf(await (await fetch(new URL(otherPath, origin))).text()), 'ambar', 'tema não mexido no modal não sobrescreve o atual');
  } finally {
    const restored = await action(`${otherPath}?/saveAppearance`, cookie, { theme: appTheme, cardShape: 'rectangular' });
    assert.equal(restored.result.type, 'success', 'tema original restaurado');
  }

  // Relógio e clima: alternar o conteúdo dos widgets persiste, por painel.
  const widgetsOf = (page) => (showsClock(page) ? 'clock-weather' : 'health');
  assert.equal(widgetsOf(otherPage), 'health', 'painel novo começa com Saúde da rede');
  const homeWidgets = widgetsOf(homePage);
  assert.match(adminPage, /Conteúdo dos widgets[\s\S]*Saúde da rede[\s\S]*Relógio e clima/, 'modal oferece o conteúdo dos widgets');
  // Mantém o tema original da aplicação: o modal sempre envia o tema junto.
  const clockFields = { theme: appTheme, cardShape: 'square', widgets: 'clock-weather' };
  assert.equal(
    (await action(`${otherPath}?/saveAppearance`, cookie, { ...clockFields, timeZone: 'Marte/Olympus', weatherCity: 'Recife' })).result.status,
    400,
    'fuso inválido é recusado'
  );
  const savedClock = await action(`${otherPath}?/saveAppearance`, cookie, { ...clockFields, timeZone: 'America/Recife', weatherCity: 'Recife' });
  assert.equal(savedClock.result.type, 'success', 'salvar Relógio e clima');
  const clockPage = await (await fetch(new URL(otherPath, origin))).text();
  assert.equal(widgetsOf(clockPage), 'clock-weather', 'Relógio e clima persiste ao recarregar');
  assert.match(clockPage, /Hora local[\s\S]*<time[^>]*>\d{2}:\d{2}<\/time>[\s\S]*Clima em Recife/, 'relógio vem no HTML, sem depender do clima');
  assert.match(clockPage, /data-time-zone="America\/Recife"/, 'relógio usa o fuso salvo');
  assert.equal(widgetsOf(await (await fetch(new URL(home, origin))).text()), homeWidgets, 'os widgets de um painel não mudam o outro');
  // Posição dos widgets: Topo (padrão), Esquerda ou Direita, persistida por painel.
  const positionOf = (page) => page.match(/data-widgets-position="(top|left|right)"/)?.[1];
  assert.equal(positionOf(clockPage), 'top', 'widgets começam no topo');
  for (const position of ['left', 'right', 'top']) {
    const savedPosition = await action(`${otherPath}?/saveAppearance`, cookie, { ...clockFields, timeZone: 'America/Recife', weatherCity: 'Recife', widgetsPosition: position });
    assert.equal(savedPosition.result.type, 'success', `salvar widgets em ${position}`);
    assert.equal(positionOf(await (await fetch(new URL(otherPath, origin))).text()), position, `posição ${position} persiste ao recarregar`);
  }
  assert.equal(
    (await action(`${otherPath}?/saveAppearance`, cookie, { ...clockFields, timeZone: 'America/Recife', weatherCity: 'Recife', widgetsPosition: 'bottom' })).result.status,
    400,
    'posição inválida é recusada'
  );
  // O clima depende da internet: aqui só se confere que a API responde, com ou sem rede.
  const weatherResponse = await fetch(new URL(`/api/weather?dashboard=${otherPath.split('/').pop()}`, origin));
  assert.equal(weatherResponse.status, 200, 'API de clima responde 200');
  const weather = await weatherResponse.json();
  assert.ok(weather.state === 'ok' || (weather.state === 'error' && ['not-found', 'unavailable'].includes(weather.reason)), 'API de clima devolve previsão ou erro discreto');
  if (weather.state === 'ok') assert.equal(typeof weather.temperature, 'number', 'previsão traz a temperatura');
  assert.equal((await fetch(new URL('/api/weather?dashboard=999999', origin))).status, 404, 'API de clima de painel inexistente');
  const backToHealth = await action(`${otherPath}?/saveAppearance`, cookie, { ...clockFields, widgets: 'health' });
  assert.equal(backToHealth.result.type, 'success', 'voltar para Saúde da rede');
  assert.equal(widgetsOf(await (await fetch(new URL(otherPath, origin))).text()), 'health', 'Saúde da rede persiste ao recarregar');

  const renamed = await action(`${otherPath}?/saveLayout`, cookie, { name: `${dashboardName} 2`, columns: '1', density: 'compact' });
  assert.equal(renamed.result.type, 'success', 'renomear painel');
  assert.match(await (await fetch(new URL(otherPath, origin))).text(), new RegExp(`<h1[^>]*>${dashboardName} 2</h1>`), 'nome novo do painel');
  const removedDashboard = await action(`${otherPath}?/deleteDashboard`, cookie, {});
  assert.equal(removedDashboard.result.type, 'success', 'remover painel');
  assert.equal((await fetch(new URL(otherPath, origin))).status, 404, 'painel removido some');

  const logoutResponse = await post('/logout', { cookie });
  assert.equal(logoutResponse.status, 303, 'logout redireciona');

  const afterLogout = await (await fetch(origin, { headers: { cookie } })).text();
  assert.ok(!hasEditActions(afterLogout), 'após logout as ações de edição somem');
  assert.equal((await post(`${home}?/addService`, { cookie })).status, 401, 'sessão encerrada não escreve');
  assert.equal(
    (await post(`${home}?/deleteService`, { cookie, body: new URLSearchParams({ id: '1' }) })).status,
    401,
    'sessão encerrada não remove'
  );
} else {
  console.log('QG_ADMIN_PASSWORD não definida: login completo não testado.');
}

// Depois do login certo (que zera o limite de tentativas). Sem a senha, execuções
// seguidas podem esbarrar no bloqueio de 15 minutos, que também é uma recusa válida.
const wrongPassword = await post('/login', { body: new URLSearchParams({ password: 'senha-errada-smoke' }) });
assert.ok(
  adminPassword ? wrongPassword.status === 400 : [400, 429].includes(wrongPassword.status),
  `senha errada é recusada (status ${wrongPassword.status})`
);
assert.equal(wrongPassword.headers.getSetCookie().length, 0, 'senha errada não cria sessão');

console.log(`smoke ok: ${origin}`);
