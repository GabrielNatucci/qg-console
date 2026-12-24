import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  closeDatabase,
  createService,
  createSession,
  getDatabase,
  getService,
  listServices,
  recordCheck,
  setWorkerStatus
} from '@qg/core';
import { isActionFailure } from '@sveltejs/kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handle } from '../../hooks.server';
import { GET as getServices } from '../../routes/api/services/+server';
import { GET as getWeather } from '../../routes/api/weather/+server';
import { load as loadRoot } from '../../routes/+page.server';
import { load as loadLayout } from '../../routes/+layout.server';
import { actions, load } from '../../routes/painel/[id=integer]/+page.server';
import type { Availability } from '$lib/availability';
import type { ServiceView } from '$lib/service-view';
import { SESSION_COOKIE } from './security';
import { fakeCookies, formRequest } from './test-helpers';

let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'qg-web-services-'));
  process.env.DATABASE_PATH = join(directory, 'qg.sqlite');
});

afterEach(() => {
  closeDatabase();
  delete process.env.DATABASE_PATH;
  rmSync(directory, { recursive: true, force: true });
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEvent = any;

const unchecked = { latencyMs: null, checkedAt: null, monitoring: true, ignoreTlsErrors: false, version: 1, icon: null };

function addService(fields: Record<string, string>, admin = true, dashboard = 1) {
  const request = formRequest(`/painel/${dashboard}?/addService`, fields);
  return actions.addService({ request, url: new URL(request.url), locals: { admin }, params: { id: String(dashboard) } } as AnyEvent);
}

type ActionName = 'updateService' | 'deleteService' | 'saveLayout' | 'saveAppearance' | 'createDashboard' | 'deleteDashboard';

function runAction(name: ActionName, fields: Record<string, string>, admin = true, dashboard = 1) {
  const request = formRequest(`/painel/${dashboard}?/${name}`, fields);
  return actions[name]({ request, url: new URL(request.url), locals: { admin }, params: { id: String(dashboard) } } as AnyEvent);
}

/** Edita como o modal: envia a versão atual do serviço, salvo se `fields` trouxer outra. */
function editService(fields: Record<string, string>, admin = true, dashboard = 1) {
  const version = String(getService(getDatabase(), Number(fields.id))?.version ?? 1);
  return runAction('updateService', { version, ...fields }, admin, dashboard);
}

function loadPage(dashboard = 1, locals: Record<string, unknown> = { admin: false }) {
  return load({ locals, params: { id: String(dashboard) } } as AnyEvent) as {
    dashboard: {
      id: number;
      name: string;
      layout: { columns: number; density: string };
      appearance: { theme: string; cardShape: string };
      widgets: { content: string; timeZone: string; weatherCity: string; position: string };
    };
    dashboards: { id: number; name: string }[];
    services: ServiceView[];
    availability: Availability;
  };
}

function poll(query = '') {
  return getServices({ url: new URL(`http://qg.test/api/services${query}`) } as AnyEvent);
}

describe('load', () => {
  it('sem serviços devolve o painel padrão e a lista vazia', () => {
    const page = loadPage();
    expect(page).toMatchObject({ dashboard: { id: 1, name: 'Homelab' }, services: [] });
    expect(page.availability.end - page.availability.start).toBe(24 * 60 * 60_000);
    expect(page.availability.buckets.every((bucket) => bucket.total === 0)).toBe(true);
  });
});

describe('addService', () => {
  it('cadastra o serviço e ele aparece na grade, em ordem', async () => {
    expect(await addService({ name: 'Jellyfin', url: 'http://jellyfin.lan:8096' })).toEqual({ saved: 1 });
    await addService({ name: 'Pi-hole', url: 'http://pihole.lan/admin/' });
    expect(loadPage().services).toEqual([
      { id: 1, name: 'Jellyfin', url: 'http://jellyfin.lan:8096/', host: 'jellyfin.lan:8096', status: 'pending', ...unchecked },
      { id: 2, name: 'Pi-hole', url: 'http://pihole.lan/admin/', host: 'pihole.lan/admin', status: 'pending', ...unchecked }
    ]);
  });

  it('recusa URL sem http/https com mensagem e devolve o que foi digitado', async () => {
    const result = await addService({ name: 'NAS', url: 'nas.lan:5000' });
    expect(isActionFailure(result)).toBe(true);
    expect(result).toMatchObject({
      status: 400,
      data: {
        values: { name: 'NAS', url: 'nas.lan:5000' },
        errors: { url: expect.stringContaining('http:// ou https://') }
      }
    });
    expect(listServices(getDatabase(), 1)).toEqual([]);
  });

  it('recusa campos ausentes', async () => {
    const result = await addService({});
    expect(result).toMatchObject({ status: 400, data: { errors: { name: expect.any(String), url: expect.any(String) } } });
  });

  it('confere a sessão mesmo se a requisição passar do hook', async () => {
    const result = await addService({ name: 'NAS', url: 'http://nas.lan' }, false);
    expect(result).toMatchObject({ status: 401 });
    expect(listServices(getDatabase(), 1)).toEqual([]);
  });
});

describe('status ao vivo', () => {
  it('calcula online, offline, pendente, desativado e desatualizado', () => {
    const database = getDatabase();
    const now = Date.now();
    setWorkerStatus(database, { intervalMs: 5_000, timeoutMs: 1_000, startedAt: now });
    const ids = ['Online', 'Offline', 'Antigo', 'Novo'].map(
      (name) => createService(database, 1, { name, url: `http://${name.toLowerCase()}.lan` }).id
    );
    createService(database, 1, { name: 'Desligado', url: 'http://desligado.lan', monitoring: false });
    recordCheck(database, { id: ids[0], generation: 0, online: true, latencyMs: 9, checkedAt: now - 1_000 });
    recordCheck(database, { id: ids[1], generation: 0, online: false, latencyMs: 85, checkedAt: now - 1_000 });
    // Mais velho que 3 intervalos + timeout (16 s).
    recordCheck(database, { id: ids[2], generation: 0, online: true, latencyMs: 9, checkedAt: now - 17_000 });

    expect(loadPage().services.map(({ name, status, latencyMs }) => [name, status, latencyMs])).toEqual([
      ['Online', 'online', 9],
      ['Offline', 'offline', 85],
      ['Antigo', 'stale', null],
      ['Novo', 'pending', null],
      ['Desligado', 'disabled', null]
    ]);
  });

  it('o endpoint de polling devolve os mesmos serviços, sem cache', async () => {
    createService(getDatabase(), 1, { name: 'NAS', url: 'http://nas.lan' });
    const response = await poll();
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = await response.json();
    const page = loadPage();
    expect(body.services).toEqual(page.services);
    expect(body.dashboards).toEqual(page.dashboards);
    expect(body.dashboard).toEqual(page.dashboard);
    expect(body.availability.end - body.availability.start).toBe(24 * 60 * 60_000);
    expect(body.availability.buckets).toHaveLength(page.availability.buckets.length);
  });

  it('o endpoint de polling devolve a disponibilidade agregada do painel', async () => {
    const database = getDatabase();
    const service = createService(database, 1, { name: 'NAS', url: 'http://nas.lan' });
    const now = Date.now();
    recordCheck(database, { id: service.id, generation: 0, online: true, latencyMs: 4, checkedAt: now });
    recordCheck(database, { id: service.id, generation: 0, online: false, latencyMs: null, checkedAt: now });
    const { availability } = await (await poll()).json();
    expect(availability.buckets.at(-1)).toMatchObject({ total: 2, online: 1 });
  });

  it('cadastra com as opções do formulário', async () => {
    await addService({ name: 'NAS', url: 'https://nas.lan', options: '1', ignoreTlsErrors: 'on' });
    expect(getService(getDatabase(), 1)).toMatchObject({ monitoring: false, ignoreTlsErrors: true });
  });

  it('sem o campo options, cadastra com os padrões', async () => {
    await addService({ name: 'NAS', url: 'https://nas.lan' });
    expect(getService(getDatabase(), 1)).toMatchObject({ monitoring: true, ignoreTlsErrors: false });
  });

  it('editar com o monitoramento desmarcado desliga e apaga o resultado', async () => {
    const database = getDatabase();
    const service = createService(database, 1, { name: 'NAS', url: 'http://nas.lan' });
    recordCheck(database, { id: service.id, generation: 0, online: true, latencyMs: 3, checkedAt: Date.now() });
    await editService({ id: String(service.id), name: 'NAS', url: 'http://nas.lan', options: '1' });
    expect(getService(database, service.id)).toMatchObject({ monitoring: false, online: null, checkGeneration: 1 });
    expect(loadPage().services[0].status).toBe('disabled');
  });
});

describe('ícones', () => {
  it('cadastra e edita o ícone pelo formulário', async () => {
    expect(await addService({ name: 'Jellyfin', url: 'http://jellyfin.lan', icon: 'media' })).toEqual({ saved: 1 });
    expect(loadPage().services[0]).toMatchObject({ icon: 'media' });
    expect(loadPage().services[0]).not.toHaveProperty('group');
    await editService({ id: '1', name: 'Jellyfin', url: 'http://jellyfin.lan', icon: '' });
    expect(loadPage().services[0]).toMatchObject({ icon: null });
  });

  it('editar sem o campo mantém o ícone', async () => {
    await addService({ name: 'Jellyfin', url: 'http://jellyfin.lan', icon: 'media' });
    await editService({ id: '1', name: 'Jellyfin 2', url: 'http://jellyfin.lan' });
    expect(loadPage().services[0]).toMatchObject({ name: 'Jellyfin 2', icon: 'media' });
  });

  it('ignora um campo de grupo enviado por um formulário antigo', async () => {
    expect(await addService({ name: 'Jellyfin', url: 'http://jellyfin.lan', group: 'Mídia' })).toEqual({ saved: 1 });
    expect(loadPage().services[0]).not.toHaveProperty('group');
  });

  it('recusa ícone fora do catálogo, devolvendo o que foi digitado', async () => {
    const result = await addService({ name: 'Jellyfin', url: 'http://jellyfin.lan', icon: 'x' });
    expect(isActionFailure(result)).toBe(true);
    const data = (result as { data: { values: { icon: string }; errors: Record<string, string> } }).data;
    expect(Object.keys(data.errors)).toEqual(['icon']);
    expect(data.values.icon).toBe('x');
    expect(loadPage().services).toEqual([]);
  });
});

describe('updateService', () => {
  it('altera nome e URL e o cartão reflete a mudança', async () => {
    const service = createService(getDatabase(), 1, { name: 'Jellyfin', url: 'http://jellyfin.lan' });
    const result = await editService({
      id: String(service.id),
      name: 'Jellyfin 4K',
      url: 'https://jellyfin.lan:8920'
    });
    expect(result).toEqual({ saved: service.id });
    expect(loadPage().services).toEqual([
      { id: service.id, name: 'Jellyfin 4K', url: 'https://jellyfin.lan:8920/', host: 'jellyfin.lan:8920', status: 'pending', ...unchecked, version: 2 }
    ]);
  });

  it('recusa a edição desatualizada, com aviso e os dados atuais, sem gravar', async () => {
    const database = getDatabase();
    const { id, version } = createService(database, 1, { name: 'NAS', url: 'https://nas.lan' });
    const opened = { id: String(id), version: String(version), url: 'https://nas.lan', options: '1' };
    // A outra aba desliga o monitoramento e aceita o certificado.
    expect(await editService({ ...opened, name: 'NAS', ignoreTlsErrors: 'on' })).toEqual({ saved: id });

    // Esta aba, aberta antes, muda só o nome.
    const stale = { ...opened, name: 'NAS da sala', monitoring: 'on' };
    const result = await editService(stale);
    expect(isActionFailure(result)).toBe(true);
    expect(result).toMatchObject({
      status: 409,
      data: {
        values: { name: 'NAS da sala', monitoring: true, ignoreTlsErrors: false },
        errors: { form: expect.stringContaining('Este serviço foi alterado em outra aba') },
        current: { name: 'NAS', url: 'https://nas.lan/', monitoring: false, ignoreTlsErrors: true, icon: '', version: 2 }
      }
    });
    expect(getService(database, id)).toMatchObject({ name: 'NAS', monitoring: false, ignoreTlsErrors: true, version: 2 });

    // Depois do aviso, o admin reaplica a mudança sobre a versão atual.
    expect(await editService({ ...stale, version: '2' })).toEqual({ saved: id });
    expect(loadPage().services[0]).toMatchObject({ name: 'NAS da sala', monitoring: true, version: 3 });
  });

  it('a versão 0, de um rascunho antigo, dá conflito até num serviço nunca editado', async () => {
    const service = createService(getDatabase(), 1, { name: 'NAS', url: 'http://nas.lan', monitoring: false });
    const result = await editService({ id: String(service.id), version: '0', name: 'X', url: 'http://nas.lan', options: '1', monitoring: 'on' });
    expect(result).toMatchObject({ status: 409, data: { current: { name: 'NAS', monitoring: false, version: 1 } } });
    expect(getService(getDatabase(), service.id)).toEqual(service);
  });

  it.each(['', 'abc', '-1'])('recusa versão ausente ou inválida %j sem gravar', async (version) => {
    const service = createService(getDatabase(), 1, { name: 'NAS', url: 'http://nas.lan' });
    const result = await editService({ id: String(service.id), version, name: 'X', url: 'http://x.lan' });
    expect(result).toMatchObject({ status: 400, data: { errors: { form: expect.stringContaining('Recarregue') } } });
    expect(getService(getDatabase(), service.id)).toEqual(service);
  });

  it('valida como o cadastro e não altera nada', async () => {
    const service = createService(getDatabase(), 1, { name: 'NAS', url: 'http://nas.lan' });
    const result = await editService({ id: String(service.id), name: '', url: 'nas.lan' });
    expect(result).toMatchObject({
      status: 400,
      data: { values: { name: '', url: 'nas.lan' }, errors: { name: expect.any(String), url: expect.any(String) } }
    });
    expect(getService(getDatabase(), service.id)).toEqual(service);
  });

  it.each(['', 'abc', '0', '-1', '1.5', '99999999999999999'])('recusa id inválido %j', async (id) => {
    const result = await editService({ id, name: 'NAS', url: 'http://nas.lan' });
    expect(result).toMatchObject({ status: 400, data: { errors: { form: 'Serviço inválido.' } } });
  });

  it('responde 404 para serviço que não existe mais', async () => {
    const result = await editService({ id: '42', name: 'NAS', url: 'http://nas.lan' });
    expect(result).toMatchObject({ status: 404, data: { errors: { form: expect.stringContaining('não existe mais') } } });
  });

  it('confere a sessão mesmo se a requisição passar do hook', async () => {
    const service = createService(getDatabase(), 1, { name: 'NAS', url: 'http://nas.lan' });
    const result = await editService({ id: String(service.id), name: 'X', url: 'http://x.lan' }, false);
    expect(result).toMatchObject({ status: 401 });
    expect(getService(getDatabase(), service.id)).toEqual(service);
  });
});

describe('deleteService', () => {
  it('tira o cartão da grade e persiste', async () => {
    const database = getDatabase();
    const jellyfin = createService(database, 1, { name: 'Jellyfin', url: 'http://jellyfin.lan' });
    createService(database, 1, { name: 'Grafana', url: 'http://grafana.lan' });
    expect(await runAction('deleteService', { id: String(jellyfin.id) })).toEqual({ removed: jellyfin.id });
    closeDatabase();
    expect(loadPage().services.map((service) => service.name)).toEqual(['Grafana']);
  });

  it('remover de novo não é erro', async () => {
    expect(await runAction('deleteService', { id: '42' })).toEqual({ removed: 42 });
  });

  it('recusa id inválido e sessão ausente', async () => {
    const service = createService(getDatabase(), 1, { name: 'NAS', url: 'http://nas.lan' });
    expect(await runAction('deleteService', { id: 'x' })).toMatchObject({ status: 400 });
    expect(await runAction('deleteService', { id: String(service.id) }, false)).toMatchObject({ status: 401 });
    expect(listServices(getDatabase(), 1)).toHaveLength(1);
  });
});

describe('handle em actions de serviço', () => {
  async function runHandle(request: Request, cookies = fakeCookies()) {
    const event = { request, url: new URL(request.url), cookies, locals: {} } as AnyEvent;
    const resolve = vi.fn(async () => new Response('resolved'));
    return { response: await handle({ event, resolve }), resolve };
  }

  it('recusa sem sessão com resultado de action para formulários com use:enhance', async () => {
    const request = formRequest('/?/addService', { name: 'x' }, { 'x-sveltekit-action': 'true' });
    const { response, resolve } = await runHandle(request);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ type: 'error', error: { message: 'Login necessário' } });
    expect(resolve).not.toHaveBeenCalled();
  });

  it.each(['/?/updateService', '/?/deleteService'])('recusa %s sem sessão', async (path) => {
    const { response, resolve } = await runHandle(formRequest(path, { id: '1' }));
    expect(response.status).toBe(401);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('deixa passar com sessão válida', async () => {
    const { token } = createSession(getDatabase());
    const request = formRequest('/?/addService', {}, { 'x-sveltekit-action': 'true' });
    const { response } = await runHandle(request, fakeCookies({ [SESSION_COOKIE]: token }));
    expect(response.status).toBe(200);
  });
});

describe('saveLayout', () => {
  it('salva colunas e densidade do painel e elas persistem ao recarregar', async () => {
    expect(loadPage().dashboard).toMatchObject({ layout: { columns: 3, density: 'comfortable' } });
    expect(await runAction('saveLayout', { columns: '2', density: 'compact' })).toEqual({
      layout: { columns: 2, density: 'compact' }
    });
    closeDatabase();
    expect(loadPage().dashboard).toMatchObject({ layout: { columns: 2, density: 'compact' } });
  });

  it('recusa valores fora das opções sem alterar nada', async () => {
    const result = await runAction('saveLayout', { columns: '9', density: 'apertada' });
    expect(isActionFailure(result)).toBe(true);
    expect(result).toMatchObject({ status: 400, data: { errors: { columns: expect.any(String), density: expect.any(String) } } });
    expect(loadPage().dashboard.layout).toEqual({ columns: 3, density: 'comfortable' });
  });

  it('exige login, mesmo se a requisição passar do hook', async () => {
    const result = await runAction('saveLayout', { columns: '1', density: 'compact' }, false);
    expect(result).toMatchObject({ status: 401 });
    expect(loadPage().dashboard.layout).toEqual({ columns: 3, density: 'comfortable' });
  });

  it('o hook recusa a action sem sessão', async () => {
    const request = formRequest('/?/saveLayout', { columns: '1', density: 'compact' });
    const resolve = vi.fn();
    const response = await handle({
      event: { request, url: new URL(request.url), cookies: fakeCookies(), locals: {} } as AnyEvent,
      resolve
    });
    expect(response.status).toBe(401);
    expect(resolve).not.toHaveBeenCalled();
  });
});

describe('vários painéis', () => {
  async function createDashboard(name: string) {
    const result = (await runAction('createDashboard', { name })) as { created: number };
    return result.created;
  }

  it('/ redireciona para o primeiro painel', () => {
    expect(() => loadRoot({} as AnyEvent)).toThrow(expect.objectContaining({ status: 307, location: '/painel/1' }));
  });

  it('cria um painel com nome, listado no seletor de todos os painéis', async () => {
    const id = await createDashboard('  Escritório ');
    expect(id).toBe(2);
    expect(loadPage(2)).toMatchObject({ dashboard: { id: 2, name: 'Escritório' }, services: [] });
    expect(loadPage(1).dashboards).toEqual([
      { id: 1, name: 'Homelab' },
      { id: 2, name: 'Escritório' }
    ]);
    const invalid = await runAction('createDashboard', { name: '   ' });
    expect(isActionFailure(invalid) && invalid.status).toBe(400);
  });

  it('serviços e layout de um painel não aparecem no outro', async () => {
    const office = await createDashboard('Escritório');
    await addService({ name: 'Jellyfin', url: 'http://jellyfin.lan' });
    await addService({ name: 'Impressora', url: 'http://printer.lan' }, true, office);
    await runAction('saveLayout', { columns: '1', density: 'compact' }, true, office);

    expect(loadPage(1).services.map((service) => service.name)).toEqual(['Jellyfin']);
    expect(loadPage(office).services.map((service) => service.name)).toEqual(['Impressora']);
    expect(loadPage(1).dashboard.layout).toEqual({ columns: 3, density: 'comfortable' });
    expect(loadPage(office).dashboard.layout).toEqual({ columns: 1, density: 'compact' });
    const body = await (await poll(`?dashboard=${office}`)).json();
    expect(body.services.map((service: ServiceView) => service.name)).toEqual(['Impressora']);
    expect((await poll('?dashboard=x')).status).toBe(400);
    expect(() => poll('?dashboard=99')).toThrow(expect.objectContaining({ status: 404 }));
  });

  it('a rota de outro painel não edita nem remove o serviço', async () => {
    const office = await createDashboard('Escritório');
    await addService({ name: 'Jellyfin', url: 'http://jellyfin.lan' });
    const edit = await editService({ id: '1', name: 'Outro', url: 'http://x.lan' }, true, office);
    expect(isActionFailure(edit) && edit.status).toBe(404);
    await runAction('deleteService', { id: '1' }, true, office);
    expect(loadPage(1).services.map((service) => service.name)).toEqual(['Jellyfin']);
  });

  it('painel inexistente responde 404', async () => {
    expect(() => loadPage(99)).toThrow(expect.objectContaining({ status: 404 }));
    const result = await addService({ name: 'X', url: 'http://x.lan' }, true, 99);
    expect(isActionFailure(result) && result.status).toBe(404);
  });

  it('renomeia junto com o layout, validando o nome', async () => {
    await runAction('saveLayout', { name: ' Casa ', columns: '2', density: 'compact' });
    expect(loadPage().dashboard).toMatchObject({ name: 'Casa', layout: { columns: 2, density: 'compact' } });
    const invalid = await runAction('saveLayout', { name: '', columns: '4', density: 'compact' });
    expect(isActionFailure(invalid) && invalid.data).toMatchObject({ errors: { name: 'Informe o nome do painel.' } });
    // Nada muda quando o nome é inválido.
    expect(loadPage().dashboard).toMatchObject({ name: 'Casa', layout: { columns: 2 } });
    // Sem o campo nome (o modal só envia o nome alterado), uma renomeação feita em outra aba fica.
    await runAction('saveLayout', { columns: '1', density: 'compact' });
    expect(loadPage().dashboard).toMatchObject({ name: 'Casa', layout: { columns: 1 } });
  });

  it('remove o painel com os serviços, mas nunca o último', async () => {
    const office = await createDashboard('Escritório');
    await addService({ name: 'Impressora', url: 'http://printer.lan' }, true, office);
    expect(await runAction('deleteDashboard', {}, true, office)).toEqual({ removed: true });
    expect(loadPage(1).dashboards).toEqual([{ id: 1, name: 'Homelab' }]);
    expect(getService(getDatabase(), 1)).toBeUndefined();
    const last = await runAction('deleteDashboard', {}, true, 1);
    expect(isActionFailure(last) && last.status).toBe(400);
    expect(loadPage(1).dashboard.name).toBe('Homelab');
  });

  it('as actions de painel exigem login', async () => {
    for (const name of ['createDashboard', 'deleteDashboard', 'saveLayout'] as const) {
      const result = await runAction(name, { name: 'X', columns: '2', density: 'compact' }, false);
      expect(isActionFailure(result) && result.status, name).toBe(401);
    }
    expect(loadPage(1).dashboards).toEqual([{ id: 1, name: 'Homelab' }]);
  });
});

describe('temas e formato dos cartões', () => {
  it('salva o formato por painel e o tema da aplicação toda, persiste e define o tema da página', async () => {
    const office = ((await runAction('createDashboard', { name: 'Escritório' })) as { created: number }).created;
    expect(await runAction('saveAppearance', { theme: 'mare', cardShape: 'square' }, true, office)).toEqual({
      appearance: { theme: 'mare', cardShape: 'square' },
      widgets: { content: 'health', timeZone: 'America/Sao_Paulo', weatherCity: 'São Paulo', position: 'top' }
    });
    closeDatabase();
    const locals: Record<string, unknown> = { admin: false };
    expect(loadPage(office, locals).dashboard.appearance).toEqual({ theme: 'mare', cardShape: 'square' });
    expect(locals.theme).toBe('mare');
    // O outro painel muda de tema junto e mantém o próprio formato.
    const otherLocals: Record<string, unknown> = { admin: false };
    expect(loadPage(1, otherLocals).dashboard.appearance).toEqual({ theme: 'mare', cardShape: 'rectangular' });
    expect(otherLocals.theme).toBe('mare');
  });

  it('o polling de outro painel recebe o tema novo', async () => {
    const office = ((await runAction('createDashboard', { name: 'Escritório' })) as { created: number }).created;
    await runAction('saveAppearance', { theme: 'obsidiana', cardShape: 'square' }, true, office);
    const body = await (await poll('?dashboard=1')).json();
    expect(body.dashboard.appearance).toEqual({ theme: 'obsidiana', cardShape: 'rectangular' });
  });

  it('recusa valores fora das opções e exige login', async () => {
    const invalid = await runAction('saveAppearance', { theme: 'neon', cardShape: 'square' });
    expect(isActionFailure(invalid) && invalid.status).toBe(400);
    const anonymous = await runAction('saveAppearance', { theme: 'mare', cardShape: 'square' }, false);
    expect(isActionFailure(anonymous) && anonymous.status).toBe(401);
    expect(loadPage().dashboard.appearance).toEqual({ theme: 'estacao', cardShape: 'rectangular' });
  });

  it('mantém o tema atual quando o admin não mexeu nele (modal aberto antes de outra aba trocar)', async () => {
    const office = ((await runAction('createDashboard', { name: 'Escritório' })) as { created: number }).created;
    // Outra aba troca o tema para Âmbar depois que este modal abriu em Estação.
    await runAction('saveAppearance', { theme: 'ambar', cardShape: 'rectangular' }, true, office);
    const saved = await runAction('saveAppearance', { themeChanged: '0', theme: 'estacao', cardShape: 'square' });
    expect(saved).toMatchObject({ appearance: { theme: 'ambar', cardShape: 'square' } });
    expect(loadPage().dashboard.appearance).toEqual({ theme: 'ambar', cardShape: 'square' });
    // Escolher um tema no modal grava a escolha, mesmo que seja o de quando ele abriu.
    await runAction('saveAppearance', { themeChanged: '1', theme: 'estacao', cardShape: 'square' });
    expect(loadPage(office).dashboard.appearance.theme).toBe('estacao');
    // Sem o campo (formulário antigo), grava o tema enviado.
    await runAction('saveAppearance', { theme: 'mare', cardShape: 'square' });
    expect(loadPage(office).dashboard.appearance.theme).toBe('mare');
  });

  it('o layout entrega o tema atual a cada navegação', async () => {
    const layoutTheme = () => {
      const locals: Record<string, unknown> = { admin: false };
      const url = new URL('http://qg.test/login');
      return (loadLayout({ locals, url } as AnyEvent) as { theme: string }).theme;
    };
    expect(layoutTheme()).toBe('estacao');
    await runAction('saveAppearance', { theme: 'obsidiana', cardShape: 'rectangular' });
    expect(layoutTheme()).toBe('obsidiana');
  });

  it('o hook escreve no HTML o tema lido pela página', async () => {
    const request = new Request('http://qg.test/painel/1');
    const event = { request, url: new URL(request.url), cookies: { get: () => undefined }, locals: {} } as AnyEvent;
    let transformed = '';
    await handle({
      event,
      resolve: async (_event, options) => {
        event.locals.theme = 'obsidiana';
        transformed = await options!.transformPageChunk!({ html: '<html data-theme="%qg.theme%">', done: true }) as string;
        return new Response(transformed);
      }
    });
    expect(transformed).toBe('<html data-theme="obsidiana">');
  });

  it('login, erros e demais páginas usam o tema da aplicação', async () => {
    const office = ((await runAction('createDashboard', { name: 'Escritório' })) as { created: number }).created;
    await runAction('saveAppearance', { theme: 'mare', cardShape: 'square' }, true, 1);
    // O último tema salvo, em qualquer painel, vale para tudo.
    await runAction('saveAppearance', { theme: 'ambar', cardShape: 'square' }, true, office);
    async function themeOf(path: string) {
      const request = new Request(`http://qg.test${path}`);
      const event = { request, url: new URL(request.url), cookies: { get: () => undefined }, locals: {} } as AnyEvent;
      let transformed = '';
      await handle({
        event,
        resolve: async (_event, options) => {
          transformed = (await options!.transformPageChunk!({ html: '%qg.theme%', done: true })) as string;
          return new Response(transformed);
        }
      });
      return transformed;
    }
    expect(await themeOf(`/login?next=%2Fpainel%2F${office}`)).toBe('ambar');
    expect(await themeOf('/login?next=%2Fpainel%2F1')).toBe('ambar');
    expect(await themeOf('/login?next=%2Fpainel%2F999')).toBe('ambar');
    expect(await themeOf('/login')).toBe('ambar');
    expect(await themeOf('/inexistente')).toBe('ambar');
  });
});

describe('relógio e clima', () => {
  const clock = { theme: 'estacao', cardShape: 'rectangular', widgets: 'clock-weather' };

  it('salva o conteúdo, o fuso e a cidade por painel e persiste', async () => {
    const office = ((await runAction('createDashboard', { name: 'Escritório' })) as { created: number }).created;
    const saved = await runAction('saveAppearance', { ...clock, timeZone: 'Europe/Lisbon', weatherCity: ' Lisboa ' }, true, office);
    expect(saved).toMatchObject({ widgets: { content: 'clock-weather', timeZone: 'Europe/Lisbon', weatherCity: 'Lisboa' } });
    closeDatabase();
    expect(loadPage(office).dashboard.widgets).toEqual({ content: 'clock-weather', timeZone: 'Europe/Lisbon', weatherCity: 'Lisboa', position: 'top' });
    expect(loadPage(1).dashboard.widgets.content).toBe('health');
  });

  it('voltar para Saúde da rede mantém o fuso e a cidade salvos', async () => {
    await runAction('saveAppearance', { ...clock, timeZone: 'Asia/Tokyo', weatherCity: 'Tóquio' });
    const back = await runAction('saveAppearance', { ...clock, widgets: 'health', timeZone: 'x', weatherCity: '' });
    expect(back).toMatchObject({ widgets: { content: 'health', timeZone: 'Asia/Tokyo', weatherCity: 'Tóquio' } });
    expect(loadPage().dashboard.widgets).toEqual({ content: 'health', timeZone: 'Asia/Tokyo', weatherCity: 'Tóquio', position: 'top' });
  });

  it('salva a posição dos widgets por painel e a mantém ao voltar para Saúde da rede', async () => {
    const office = ((await runAction('createDashboard', { name: 'Escritório' })) as { created: number }).created;
    for (const position of ['left', 'right', 'top', 'right']) {
      const saved = await runAction('saveAppearance', { ...clock, timeZone: 'UTC', weatherCity: 'Recife', widgetsPosition: position }, true, office);
      expect(saved).toMatchObject({ widgets: { position } });
      expect(loadPage(office).dashboard.widgets.position).toBe(position);
    }
    expect(loadPage(1).dashboard.widgets.position).toBe('top');
    // Com Saúde da rede o campo não vai no envio: a posição salva fica guardada.
    await runAction('saveAppearance', { ...clock, widgets: 'health', widgetsPosition: 'left' }, true, office);
    expect(loadPage(office).dashboard.widgets).toMatchObject({ content: 'health', position: 'right' });
    // Sem o campo (cliente antigo), também.
    await runAction('saveAppearance', { ...clock, timeZone: 'UTC', weatherCity: 'Recife' }, true, office);
    expect(loadPage(office).dashboard.widgets).toMatchObject({ content: 'clock-weather', position: 'right' });

    const invalid = await runAction('saveAppearance', { ...clock, timeZone: 'UTC', weatherCity: 'Recife', widgetsPosition: 'bottom' }, true, office);
    expect(isActionFailure(invalid) && invalid.status).toBe(400);
    expect((invalid as { data?: { errors?: unknown } }).data?.errors).toEqual({ position: 'Escolha Topo, Esquerda ou Direita.' });
    expect(loadPage(office).dashboard.widgets.position).toBe('right');
  });

  it('recusa fuso, cidade e conteúdo inválidos sem salvar nada', async () => {
    const invalid = await runAction('saveAppearance', { ...clock, theme: 'mare', timeZone: 'Lua/Base', weatherCity: '' });
    expect(isActionFailure(invalid) && invalid.status).toBe(400);
    expect((invalid as { data?: { errors?: unknown } }).data?.errors).toEqual({
      timeZone: 'Escolha um fuso horário da lista.',
      weatherCity: 'Informe a cidade do clima.'
    });
    const content = await runAction('saveAppearance', { ...clock, widgets: 'cpu' });
    expect(isActionFailure(content) && content.status).toBe(400);
    expect(loadPage().dashboard.appearance.theme).toBe('estacao');
    expect(loadPage().dashboard.widgets.content).toBe('health');
  });

  it('o envio sem widgets só muda a aparência', async () => {
    await runAction('saveAppearance', { ...clock, timeZone: 'UTC', weatherCity: 'Recife' });
    await runAction('saveAppearance', { theme: 'ambar', cardShape: 'square' });
    expect(loadPage().dashboard.widgets).toEqual({ content: 'clock-weather', timeZone: 'UTC', weatherCity: 'Recife', position: 'top' });
  });

  it('a API de clima valida o painel', async () => {
    const weather = (query: string) => getWeather({ url: new URL(`http://qg.test/api/weather${query}`) } as AnyEvent);
    expect((await weather('')).status).toBe(400);
    expect((await weather('?dashboard=abc')).status).toBe(400);
    expect((await weather('?dashboard=99')).status).toBe(404);
  });
});
