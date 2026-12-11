import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getDefaultDashboard } from './dashboards.js';
import { migrations, openDatabase } from './index.js';
import {
  createService,
  deleteService,
  displayHost,
  getService,
  listGroups,
  listServices,
  MAX_GROUP_NAME_LENGTH,
  MAX_SERVICE_NAME_LENGTH,
  ServiceValidationError,
  updateService,
  validateServiceInput
} from './services.js';

let directory: string;
let path: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'qg-services-'));
  path = join(directory, 'qg.sqlite');
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

/** Cria um banco parado na versão `version`, aplicando só as primeiras migrações. */
function databaseAtVersion(version: number) {
  const database = new DatabaseSync(path);
  for (const migration of migrations.slice(0, version)) {
    database.exec(readFileSync(new URL(`../migrations/${migration}`, import.meta.url), 'utf8'));
  }
  database.exec(`PRAGMA user_version = ${version}`);
  return database;
}

describe('migração 003', () => {
  it('cria o painel padrão Homelab', () => {
    const database = openDatabase(path);
    try {
      expect(getDefaultDashboard(database)).toEqual({ id: 1, name: 'Homelab', layout: { columns: 3, density: 'comfortable' }, appearance: { theme: 'estacao', cardShape: 'rectangular' }, widgets: { content: 'health', timeZone: 'America/Sao_Paulo', weatherCity: 'São Paulo' } });
    } finally {
      database.close();
    }
  });

  it('move os serviços existentes para o painel padrão, na ordem de criação', () => {
    const old = databaseAtVersion(2);
    const insert = old.prepare(
      'INSERT INTO services (id, name, url, monitoring, online, latency_ms, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    insert.run(7, 'Grafana', 'http://grafana.lan:3000/', 1, 1, 12, 1_000);
    insert.run(3, 'Jellyfin', 'http://jellyfin.lan:8096/', 0, null, null, null);
    old.close();

    const database = openDatabase(path);
    try {
      expect(listServices(database, 1)).toEqual([
        {
          id: 3,
          dashboardId: 1,
          position: 0,
          name: 'Jellyfin',
          url: 'http://jellyfin.lan:8096/',
          monitoring: false,
          ignoreTlsErrors: false,
          checkGeneration: 0,
          online: null,
          latencyMs: null,
          checkedAt: null,
          group: null,
          icon: null
        },
        {
          id: 7,
          dashboardId: 1,
          position: 1,
          name: 'Grafana',
          url: 'http://grafana.lan:3000/',
          monitoring: true,
          ignoreTlsErrors: false,
          checkGeneration: 0,
          online: true,
          latencyMs: 12,
          checkedAt: 1_000,
          group: null,
          icon: null
        }
      ]);
      // Novos ids continuam depois dos existentes.
      expect(createService(database, 1, { name: 'Immich', url: 'http://immich.lan' }).id).toBe(8);
    } finally {
      database.close();
    }
  });

  it('não reutiliza ids de serviços removidos antes da migração', () => {
    const old = databaseAtVersion(2);
    const insert = old.prepare('INSERT INTO services (id, name, url) VALUES (?, ?, ?)');
    insert.run(3, 'Jellyfin', 'http://jellyfin.lan/');
    insert.run(7, 'Grafana', 'http://grafana.lan/');
    old.prepare('DELETE FROM services WHERE id = 7').run();
    old.close();

    const database = openDatabase(path);
    try {
      expect(createService(database, 1, { name: 'Immich', url: 'http://immich.lan' }).id).toBe(8);
    } finally {
      database.close();
    }
  });

  it('mantém a sequência quando todos os serviços foram removidos', () => {
    const old = databaseAtVersion(2);
    old.prepare('INSERT INTO services (id, name, url) VALUES (5, ?, ?)').run('NAS', 'http://nas.lan/');
    old.prepare('DELETE FROM services').run();
    old.close();

    const database = openDatabase(path);
    try {
      expect(createService(database, 1, { name: 'Immich', url: 'http://immich.lan' }).id).toBe(6);
    } finally {
      database.close();
    }
  });

  it('começa os ids em 1 em um banco novo', () => {
    const database = openDatabase(path);
    try {
      expect(createService(database, 1, { name: 'Immich', url: 'http://immich.lan' }).id).toBe(1);
    } finally {
      database.close();
    }
  });

  it('exige um painel existente para o serviço', () => {
    const database = openDatabase(path);
    try {
      expect(() => createService(database, 99, { name: 'Órfão', url: 'http://orfao.lan' })).toThrow(
        /FOREIGN KEY/
      );
      expect(listServices(database, 99)).toEqual([]);
    } finally {
      database.close();
    }
  });
});

describe('validateServiceInput', () => {
  it('aceita nome e URL http/https, normalizando os dois', () => {
    expect(validateServiceInput({ name: '  Jellyfin ', url: ' HTTP://Jellyfin.LAN:8096 ' })).toEqual({
      ok: true,
      value: { name: 'Jellyfin', url: 'http://jellyfin.lan:8096/' }
    });
    expect(validateServiceInput({ name: 'Proxmox', url: 'https://192.168.1.10:8006/#v1' })).toEqual({
      ok: true,
      value: { name: 'Proxmox', url: 'https://192.168.1.10:8006/#v1' }
    });
  });

  it.each([
    ['', 'Informe a URL do serviço.'],
    ['   ', 'Informe a URL do serviço.'],
    ['jellyfin.lan:8096', 'Comece a URL com http:// ou https://'],
    ['192.168.1.50:8096', 'Comece a URL com http:// ou https://'],
    ['http:jellyfin.lan', 'Comece a URL com http:// ou https://'],
    ['ftp://nas.lan', 'Use uma URL http:// ou https://.'],
    ['javascript://alert(1)', 'Use uma URL http:// ou https://.'],
    ['http://exa mple.lan', 'URL inválida'],
    ['http://', 'URL inválida'],
    ['https:///jellyfin.lan', 'barras a mais'],
    ['http://\\jellyfin.lan', 'use / em vez de \\'],
    ['https://jellyfin.lan\\painel', 'use / em vez de \\'],
    ['http://jelly\tfin.lan/painel', 'tabulações'],
    ['http://jellyfin.lan/\npainel', 'quebras de linha'],
    ['http://admin:segredo@nas.lan', 'Não coloque usuário e senha na URL.'],
    [`http://nas.lan/${'a'.repeat(2048)}`, 'no máximo 2048 caracteres']
  ])('recusa a URL %j com mensagem clara', (url, message) => {
    const result = validateServiceInput({ name: 'NAS', url });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.url).toContain(message);
    expect(!result.ok && result.errors.name).toBeUndefined();
  });

  it('recusa nome vazio, longo demais ou com quebra de linha', () => {
    const errors = (name: unknown) => {
      const result = validateServiceInput({ name, url: 'http://nas.lan' });
      return result.ok ? undefined : result.errors;
    };
    expect(errors('  ')).toEqual({ name: 'Informe o nome do serviço.' });
    expect(errors(undefined)).toEqual({ name: 'Informe o nome do serviço.' });
    expect(errors('a'.repeat(MAX_SERVICE_NAME_LENGTH))).toBeUndefined();
    expect(errors('a'.repeat(MAX_SERVICE_NAME_LENGTH + 1))).toEqual({
      name: `O nome pode ter no máximo ${MAX_SERVICE_NAME_LENGTH} caracteres.`
    });
    expect(errors('linha\nquebrada')?.name).toContain('quebras de linha');
  });

  it('informa os erros dos dois campos de uma vez', () => {
    expect(validateServiceInput({ name: '', url: 'nas.lan' })).toMatchObject({
      ok: false,
      errors: { name: expect.any(String), url: expect.any(String) }
    });
  });
});

describe('createService', () => {
  it('grava no fim da grade do painel e persiste ao reabrir', () => {
    const database = openDatabase(path);
    const first = createService(database, 1, { name: 'Jellyfin', url: 'http://jellyfin.lan:8096' });
    const second = createService(database, 1, { name: ' Grafana ', url: 'http://grafana.lan:3000' });
    expect(first).toMatchObject({ position: 0, name: 'Jellyfin', url: 'http://jellyfin.lan:8096/' });
    expect(second).toMatchObject({ position: 1, name: 'Grafana', monitoring: true, online: null });
    database.close();

    const reopened = openDatabase(path);
    try {
      expect(listServices(reopened, 1).map((service) => service.name)).toEqual(['Jellyfin', 'Grafana']);
      expect(getService(reopened, second.id)).toEqual(second);
    } finally {
      reopened.close();
    }
  });

  it('numera as posições separadamente em cada painel', () => {
    const database = openDatabase(path);
    try {
      database.exec("INSERT INTO dashboards (id, name, position) VALUES (2, 'Escritório', 1)");
      createService(database, 1, { name: 'A', url: 'http://a.lan' });
      createService(database, 1, { name: 'B', url: 'http://b.lan' });
      expect(createService(database, 2, { name: 'C', url: 'http://c.lan' }).position).toBe(0);
      expect(listServices(database, 2).map((service) => service.name)).toEqual(['C']);
    } finally {
      database.close();
    }
  });

  it('recusa dados inválidos sem gravar nada', () => {
    const database = openDatabase(path);
    try {
      let thrown: unknown;
      try {
        createService(database, 1, { name: '', url: 'nas.lan' });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(ServiceValidationError);
      expect((thrown as ServiceValidationError).errors).toHaveProperty('url');
      expect(listServices(database, 1)).toEqual([]);
    } finally {
      database.close();
    }
  });
});

describe('updateService', () => {
  it('altera nome e URL, mantém a posição e persiste ao reabrir', () => {
    const database = openDatabase(path);
    createService(database, 1, { name: 'Jellyfin', url: 'http://jellyfin.lan:8096' });
    const grafana = createService(database, 1, { name: 'Grafana', url: 'http://grafana.lan:3000' });
    const updated = updateService(database, grafana.id, { name: ' Grafana 2 ', url: 'HTTPS://grafana.lan' });
    // A URL mudou: a geração avança (veja os testes de monitoramento).
    expect(updated).toEqual({ ...grafana, name: 'Grafana 2', url: 'https://grafana.lan/', checkGeneration: 1 });
    database.close();

    const reopened = openDatabase(path);
    try {
      expect(listServices(reopened, 1).map(({ name, position }) => [name, position])).toEqual([
        ['Jellyfin', 0],
        ['Grafana 2', 1]
      ]);
    } finally {
      reopened.close();
    }
  });

  it('devolve undefined para serviço inexistente', () => {
    const database = openDatabase(path);
    try {
      expect(updateService(database, 42, { name: 'Fantasma', url: 'http://fantasma.lan' })).toBeUndefined();
      expect(listServices(database, 1)).toEqual([]);
    } finally {
      database.close();
    }
  });

  it('recusa dados inválidos sem alterar o serviço', () => {
    const database = openDatabase(path);
    try {
      const service = createService(database, 1, { name: 'NAS', url: 'http://nas.lan' });
      expect(() => updateService(database, service.id, { name: 'NAS', url: 'ftp://nas.lan' })).toThrow(
        ServiceValidationError
      );
      expect(getService(database, service.id)).toEqual(service);
    } finally {
      database.close();
    }
  });
});

describe('deleteService', () => {
  it('remove só o serviço escolhido e persiste ao reabrir', () => {
    const database = openDatabase(path);
    const jellyfin = createService(database, 1, { name: 'Jellyfin', url: 'http://jellyfin.lan' });
    createService(database, 1, { name: 'Grafana', url: 'http://grafana.lan' });
    expect(deleteService(database, jellyfin.id)).toBe(true);
    expect(deleteService(database, jellyfin.id)).toBe(false);
    database.close();

    const reopened = openDatabase(path);
    try {
      expect(listServices(reopened, 1).map((service) => service.name)).toEqual(['Grafana']);
      // Um serviço novo vai para o fim, depois dos que sobraram.
      expect(createService(reopened, 1, { name: 'Immich', url: 'http://immich.lan' }).position).toBe(2);
    } finally {
      reopened.close();
    }
  });
});

describe('grupos e ícones', () => {
  it('valida e normaliza grupo e ícone', () => {
    const base = { name: 'Jellyfin', url: 'http://jellyfin.lan' };
    expect(validateServiceInput({ ...base, group: 'Novo grupo de mídia' })).toMatchObject({ ok: true });
    expect(validateServiceInput({ ...base, group: '  Mídia   em casa ', icon: 'media' })).toMatchObject({
      ok: true,
      value: { group: 'Mídia em casa', icon: 'media' }
    });
    // Vazio vira sem grupo e ícone padrão; ausente não aparece (mantém o atual na edição).
    expect(validateServiceInput({ ...base, group: '  ', icon: '' })).toEqual({
      ok: true,
      value: { ...base, url: 'http://jellyfin.lan/', group: null, icon: null }
    });
    expect(validateServiceInput(base)).toEqual({ ok: true, value: { ...base, url: 'http://jellyfin.lan/' } });
    expect(validateServiceInput({ ...base, group: 'x'.repeat(MAX_GROUP_NAME_LENGTH + 1), icon: 'toString' })).toEqual({
      ok: false,
      errors: {
        group: `O nome do grupo pode ter no máximo ${MAX_GROUP_NAME_LENGTH} caracteres.`,
        icon: 'Escolha um ícone do catálogo.'
      }
    });
    expect(validateServiceInput({ ...base, group: 'a\u0007b' })).toMatchObject({ ok: false, errors: { group: expect.any(String) } });
    // Nomes das opções fixas do filtro ficariam iguais a elas na lista.
    for (const group of ['Sem grupo', ' sem  GRUPO ', 'Todos os grupos', '＋ Novo grupo…', '+ novo grupo...', 'Novo grupo']) {
      expect(validateServiceInput({ ...base, group })).toMatchObject({ ok: false, errors: { group: expect.any(String) } });
    }
  });

  it('grava grupo e ícone no cadastro e lista os grupos do painel', () => {
    const database = openDatabase(path);
    try {
      database.prepare("INSERT INTO dashboards (id, name, position) VALUES (2, 'Outro', 1)").run();
      const jellyfin = createService(database, 1, { name: 'Jellyfin', url: 'http://jellyfin.lan', group: 'Mídia', icon: 'media' });
      expect(jellyfin).toMatchObject({ group: 'Mídia', icon: 'media' });
      expect(createService(database, 1, { name: 'Sem', url: 'http://sem.lan' })).toMatchObject({ group: null, icon: null });
      // Mesmo nome com outra caixa usa a grafia existente.
      expect(createService(database, 1, { name: 'Plex', url: 'http://plex.lan', group: 'MÍDIA' }).group).toBe('Mídia');
      createService(database, 1, { name: 'Pi-hole', url: 'http://pihole.lan', group: 'Rede' });
      createService(database, 1, { name: 'Immich', url: 'http://immich.lan', group: 'Álbuns' });
      createService(database, 2, { name: 'Outro', url: 'http://outro.lan', group: 'mídia' });
      expect(listGroups(database, 1)).toEqual(['Álbuns', 'Mídia', 'Rede']);
      // Cada painel tem seus grupos.
      expect(listGroups(database, 2)).toEqual(['mídia']);
    } finally {
      database.close();
    }
  });

  it('altera, mantém ou limpa grupo e ícone na edição', () => {
    const database = openDatabase(path);
    try {
      const service = createService(database, 1, { name: 'Jellyfin', url: 'http://jellyfin.lan', group: 'Mídia', icon: 'media' });
      const base = { name: 'Jellyfin', url: 'http://jellyfin.lan' };
      expect(updateService(database, service.id, base)).toMatchObject({ group: 'Mídia', icon: 'media' });
      expect(updateService(database, service.id, { ...base, group: 'Filmes', icon: 'photos' })).toMatchObject({
        group: 'Filmes',
        icon: 'photos'
      });
      // O próprio serviço não conta como grafia existente: dá para trocar a caixa.
      expect(updateService(database, service.id, { ...base, group: 'FILMES' })?.group).toBe('FILMES');
      expect(updateService(database, service.id, { ...base, group: null, icon: null })).toMatchObject({ group: null, icon: null });
      expect(updateService(database, 999, { ...base, group: 'X' })).toBeUndefined();
    } finally {
      database.close();
    }
  });

  it('usa o ícone padrão para uma chave fora do catálogo', () => {
    const database = openDatabase(path);
    try {
      const service = createService(database, 1, { name: 'Jellyfin', url: 'http://jellyfin.lan' });
      database.prepare("UPDATE services SET icon = 'antigo' WHERE id = ?").run(service.id);
      expect(getService(database, service.id)?.icon).toBeNull();
    } finally {
      database.close();
    }
  });
});

describe('displayHost', () => {
  it.each([
    ['http://jellyfin.lan:8096/', 'jellyfin.lan:8096'],
    ['http://pihole.lan/admin/', 'pihole.lan/admin'],
    ['https://192.168.1.10:8006/#v1', '192.168.1.10:8006'],
    ['http://[fd00::1]:8080/', '[fd00::1]:8080']
  ])('%s vira %s', (url, host) => {
    expect(displayHost(url)).toBe(host);
  });
});
