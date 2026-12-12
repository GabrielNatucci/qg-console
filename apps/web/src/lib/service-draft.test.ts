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
    saveServiceDraft({ values: { name: 'NAS', url: 'http://nas.lan', monitoring: true, ignoreTlsErrors: false, group: '', icon: '' } });
    expect(takeServiceDraft()).toEqual({ values: { name: 'NAS', url: 'http://nas.lan', monitoring: true, ignoreTlsErrors: false, group: '', icon: '' } });
    expect(takeServiceDraft()).toBeUndefined();
  });

  it('o rascunho mais recente substitui o anterior, de cadastro ou de edição', () => {
    saveServiceDraft({ values: { name: 'Novo', url: 'http://novo.lan', monitoring: true, ignoreTlsErrors: false, group: '', icon: '' } });
    saveServiceDraft({ values: { name: 'Editado', url: 'http://x.lan', monitoring: true, ignoreTlsErrors: false, group: '', icon: '' }, service: { id: 3, name: 'X' } });
    expect(takeServiceDraft()).toEqual({
      values: { name: 'Editado', url: 'http://x.lan', monitoring: true, ignoreTlsErrors: false, group: '', icon: '' },
      service: { id: 3, name: 'X' }
    });
    expect(takeServiceDraft()).toBeUndefined();
  });

  it('rascunho antigo, sem as opções, usa os padrões', () => {
    sessionStorage.setItem('qg:draft:service', JSON.stringify({ values: { name: 'NAS', url: 'http://nas.lan' } }));
    expect(takeServiceDraft()).toEqual({
      values: { name: 'NAS', url: 'http://nas.lan', monitoring: true, ignoreTlsErrors: false, group: '', icon: '' }
    });
  });

  it('guarda grupo e ícone', () => {
    saveServiceDraft({
      values: { name: 'NAS', url: 'http://nas.lan', monitoring: true, ignoreTlsErrors: false, group: 'Arquivos', icon: 'storage' }
    });
    expect(takeServiceDraft()?.values).toMatchObject({ group: 'Arquivos', icon: 'storage' });
  });

  it('guarda as opções de monitoramento', () => {
    saveServiceDraft({ values: { name: 'NAS', url: 'https://nas.lan', monitoring: false, ignoreTlsErrors: true, group: '', icon: '' } });
    expect(takeServiceDraft()?.values).toMatchObject({ monitoring: false, ignoreTlsErrors: true, group: '', icon: '' });
  });

  it('apaga o rascunho', () => {
    saveServiceDraft({ values: { name: 'NAS', url: 'http://nas.lan', monitoring: true, ignoreTlsErrors: false, group: '', icon: '' } });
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
    expect(() => saveServiceDraft({ values: { name: 'NAS', url: 'http://nas.lan', monitoring: true, ignoreTlsErrors: false, group: '', icon: '' } })).not.toThrow();
    expect(takeServiceDraft()).toBeUndefined();
  });
});
