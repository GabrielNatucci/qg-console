import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearServiceDraft, saveServiceDraft, takeServiceDraft } from './service-draft';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key)
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('rascunho de serviço', () => {
  it('guarda e devolve uma vez o rascunho de cadastro', () => {
    saveServiceDraft({ values: { name: 'NAS', url: 'http://nas.lan', monitoring: true, ignoreTlsErrors: false, icon: '' } });
    expect(takeServiceDraft()).toEqual({ values: { name: 'NAS', url: 'http://nas.lan', monitoring: true, ignoreTlsErrors: false, icon: '' } });
    expect(takeServiceDraft()).toBeUndefined();
  });

  it('o rascunho mais recente substitui o anterior, de cadastro ou de edição', () => {
    saveServiceDraft({ values: { name: 'Novo', url: 'http://novo.lan', monitoring: true, ignoreTlsErrors: false, icon: '' } });
    saveServiceDraft({ values: { name: 'Editado', url: 'http://x.lan', monitoring: true, ignoreTlsErrors: false, icon: '' }, service: { id: 3, name: 'X', version: 4 } });
    expect(takeServiceDraft()).toEqual({
      values: { name: 'Editado', url: 'http://x.lan', monitoring: true, ignoreTlsErrors: false, icon: '' },
      service: { id: 3, name: 'X', version: 4 }
    });
    expect(takeServiceDraft()).toBeUndefined();
  });

  it('rascunho antigo, sem as opções, usa os padrões', () => {
    sessionStorage.setItem('qg:draft:service', JSON.stringify({ values: { name: 'NAS', url: 'http://nas.lan' } }));
    expect(takeServiceDraft()).toEqual({
      values: { name: 'NAS', url: 'http://nas.lan', monitoring: true, ignoreTlsErrors: false, icon: '' }
    });
  });

  it('rascunho de edição antigo, sem a versão, usa uma que sempre dá conflito', () => {
    sessionStorage.setItem(
      'qg:draft:service',
      JSON.stringify({ values: { name: 'NAS', url: 'http://nas.lan' }, service: { id: 3, name: 'NAS' } })
    );
    expect(takeServiceDraft()?.service).toEqual({ id: 3, name: 'NAS', version: 0 });
  });

  it('guarda o ícone', () => {
    saveServiceDraft({
      values: { name: 'NAS', url: 'http://nas.lan', monitoring: true, ignoreTlsErrors: false, icon: 'storage' }
    });
    expect(takeServiceDraft()?.values).toMatchObject({ icon: 'storage' });
  });

  it('guarda as opções de monitoramento', () => {
    saveServiceDraft({ values: { name: 'NAS', url: 'https://nas.lan', monitoring: false, ignoreTlsErrors: true, icon: '' } });
    expect(takeServiceDraft()?.values).toMatchObject({ monitoring: false, ignoreTlsErrors: true, icon: '' });
  });

  it('apaga o rascunho', () => {
    saveServiceDraft({ values: { name: 'NAS', url: 'http://nas.lan', monitoring: true, ignoreTlsErrors: false, icon: '' } });
    clearServiceDraft();
    expect(takeServiceDraft()).toBeUndefined();
  });

  it('ignora conteúdo inválido e armazenamento indisponível', () => {
    sessionStorage.setItem('qg:draft:service', '{"values":{"name":1}}');
    expect(takeServiceDraft()).toBeUndefined();
    sessionStorage.setItem('qg:draft:service', 'não é json');
    expect(takeServiceDraft()).toBeUndefined();
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('bloqueado');
      },
      removeItem: () => {}
    });
    expect(() => saveServiceDraft({ values: { name: 'NAS', url: 'http://nas.lan', monitoring: true, ignoreTlsErrors: false, icon: '' } })).not.toThrow();
    expect(takeServiceDraft()).toBeUndefined();
  });
});
