import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getDefaultDashboard } from './dashboards.js';
import { migrations, openDatabase } from './index.js';
import { recordCheck } from './monitoring.js';
import {
  createService,
  deleteService,
  displayHost,
  getService,
  listServices,
  MAX_SERVICE_NAME_LENGTH,
  ServiceConflictError,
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
      expect(getDefaultDashboard(database)).toEqual({ id: 1, name: 'Homelab', layout: { columns: 3, density: 'comfortable' }, appearance: { theme: 'estacao', cardShape: 'rectangular' }, widgets: { content: 'health', timeZone: 'America/Sao_Paulo', weatherCity: 'São Paulo', position: 'top' } });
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
          version: 1,
          online: null,
          latencyMs: null,
          checkedAt: null,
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
          version: 1,
          online: true,
          latencyMs: 12,
          checkedAt: 1_000,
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
    const updated = updateService(database, grafana.id, grafana.version, { name: ' Grafana 2 ', url: 'HTTPS://grafana.lan' });
    // A URL mudou: a geração avança (veja os testes de monitoramento).
    expect(updated).toEqual({ ...grafana, name: 'Grafana 2', url: 'https://grafana.lan/', checkGeneration: 1, version: 2 });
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
      expect(updateService(database, 42, 1, { name: 'Fantasma', url: 'http://fantasma.lan' })).toBeUndefined();
      expect(listServices(database, 1)).toEqual([]);
    } finally {
      database.close();
    }
  });

  it('recusa dados inválidos sem alterar o serviço', () => {
    const database = openDatabase(path);
    try {
      const service = createService(database, 1, { name: 'NAS', url: 'http://nas.lan' });
      expect(() => updateService(database, service.id, service.version, { name: 'NAS', url: 'ftp://nas.lan' })).toThrow(
        ServiceValidationError
      );
      expect(getService(database, service.id)).toEqual(service);
    } finally {
      database.close();
    }
  });
});

describe('conflito de edição', () => {
  function withDatabase(run: (database: DatabaseSync) => void) {
    const database = openDatabase(path);
    try {
      run(database);
    } finally {
      database.close();
    }
  }

  /** Executa e devolve o conflito lançado; falha se não houver um. */
  function conflictOf(run: () => unknown) {
    try {
      run();
    } catch (error) {
      if (error instanceof ServiceConflictError) return error;
      throw error;
    }
    throw new Error('esperava um conflito');
  }

  it('começa na versão 1 e avança a cada edição', () => {
    withDatabase((database) => {
      const service = createService(database, 1, { name: 'NAS', url: 'http://nas.lan' });
      expect(service.version).toBe(1);
      expect(updateService(database, service.id, 1, { name: 'NAS 2', url: 'http://nas.lan' })?.version).toBe(2);
      expect(updateService(database, service.id, 2, { name: 'NAS 3', url: 'http://nas.lan' })?.version).toBe(3);
    });
  });

  it('recusa a edição desatualizada sem religar o monitoramento desligado em outra aba', () => {
    withDatabase((database) => {
      const opened = createService(database, 1, { name: 'NAS', url: 'https://nas.lan' });
      const other = updateService(database, opened.id, opened.version, {
        name: 'NAS',
        url: 'https://nas.lan',
        monitoring: false,
        ignoreTlsErrors: true
      });
      const conflict = conflictOf(() =>
        updateService(database, opened.id, opened.version, {
          name: 'NAS da sala',
          url: 'https://nas.lan',
          monitoring: true,
          ignoreTlsErrors: false
        })
      );
      expect(conflict.current).toEqual(other);
      expect(getService(database, opened.id)).toEqual(other);
      // Com a versão atual, a mesma edição é aceita.
      expect(
        updateService(database, opened.id, conflict.current.version, { name: 'NAS da sala', url: 'https://nas.lan' })
      ).toMatchObject({ name: 'NAS da sala', monitoring: false, version: 3 });
    });
  });

  it('checagens do worker não causam conflito', () => {
    withDatabase((database) => {
      const service = createService(database, 1, { name: 'NAS', url: 'http://nas.lan' });
      recordCheck(database, { id: service.id, generation: 0, online: true, latencyMs: 3, checkedAt: 1_000 });
      expect(getService(database, service.id)?.version).toBe(1);
      expect(updateService(database, service.id, service.version, { name: 'NAS 2', url: 'http://nas.lan' })).toMatchObject({
        name: 'NAS 2',
        online: true
      });
    });
  });
});

describe('migração 013', () => {
  it('os serviços existentes começam na versão 1', () => {
    const old = databaseAtVersion(12);
    old.prepare("INSERT INTO services (dashboard_id, position, name, url) VALUES (1, 0, 'NAS', 'http://nas.lan/')").run();
    old.close();
    const database = openDatabase(path);
    try {
      expect(listServices(database, 1)).toMatchObject([{ name: 'NAS', version: 1 }]);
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

describe('ícones', () => {
  it('valida e normaliza o ícone', () => {
    const base = { name: 'Jellyfin', url: 'http://jellyfin.lan' };
    expect(validateServiceInput({ ...base, icon: 'media' })).toMatchObject({ ok: true, value: { icon: 'media' } });
    // Vazio vira o ícone padrão; ausente não aparece (mantém o atual na edição).
    expect(validateServiceInput({ ...base, icon: '' })).toEqual({
      ok: true,
      value: { ...base, url: 'http://jellyfin.lan/', icon: null }
    });
    expect(validateServiceInput(base)).toEqual({ ok: true, value: { ...base, url: 'http://jellyfin.lan/' } });
    expect(validateServiceInput({ ...base, icon: 'toString' })).toEqual({
      ok: false,
      errors: { icon: 'Escolha um ícone do catálogo.' }
    });
  });

  it('ignora o campo de grupo, que não existe mais', () => {
    const base = { name: 'Jellyfin', url: 'http://jellyfin.lan' };
    expect(validateServiceInput({ ...base, group: 'Mídia' } as Parameters<typeof validateServiceInput>[0])).toEqual({
      ok: true,
      value: { ...base, url: 'http://jellyfin.lan/' }
    });
  });

  it('grava o ícone no cadastro e altera, mantém ou limpa na edição', () => {
    const database = openDatabase(path);
    try {
      const service = createService(database, 1, { name: 'Jellyfin', url: 'http://jellyfin.lan', icon: 'media' });
      expect(service.icon).toBe('media');
      expect(createService(database, 1, { name: 'Sem', url: 'http://sem.lan' }).icon).toBeNull();
      const base = { name: 'Jellyfin', url: 'http://jellyfin.lan' };
      expect(updateService(database, service.id, service.version, base)?.icon).toBe('media');
      expect(updateService(database, service.id, 2, { ...base, icon: 'photos' })?.icon).toBe('photos');
      expect(updateService(database, service.id, 3, { ...base, icon: null })?.icon).toBeNull();
      expect(updateService(database, 999, 1, base)).toBeUndefined();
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

describe('migração 010', () => {
  it('remove os grupos e mantém serviços, ícones e histórico', () => {
    const old = databaseAtVersion(9);
    old
      .prepare(
        "INSERT INTO services (id, dashboard_id, position, name, url, group_name, icon) VALUES (4, 1, 0, 'Jellyfin', 'http://jellyfin.lan/', 'Mídia', 'media')"
      )
      .run();
    old.prepare("INSERT INTO services (id, dashboard_id, position, name, url) VALUES (5, 1, 1, 'Grafana', 'http://grafana.lan/')").run();
    old.prepare('INSERT INTO check_samples (service_id, checked_at, online) VALUES (4, 1000, 1)').run();
    old.close();

    const database = openDatabase(path);
    try {
      const columns = (database.prepare('PRAGMA table_info(services)').all() as { name: string }[]).map((column) => column.name);
      expect(columns).not.toContain('group_name');
      expect(listServices(database, 1).map(({ id, name, icon }) => ({ id, name, icon }))).toEqual([
        { id: 4, name: 'Jellyfin', icon: 'media' },
        { id: 5, name: 'Grafana', icon: null }
      ]);
      expect(listServices(database, 1)[0]).not.toHaveProperty('group');
      expect(database.prepare('SELECT count(*) AS count FROM check_samples').get()).toEqual({ count: 1 });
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
