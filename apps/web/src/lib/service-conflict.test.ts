import { describe, expect, it } from 'vitest';
import { conflictDifferences } from './service-conflict';

const saved = { name: 'NAS', url: 'https://nas.lan/', monitoring: false, ignoreTlsErrors: true, icon: 'storage' };

describe('conflictDifferences', () => {
  it('lista só os campos diferentes, com o valor gravado', () => {
    expect(conflictDifferences({ ...saved, name: 'NAS da sala', monitoring: true }, saved)).toEqual([
      { label: 'Nome do serviço', saved: 'NAS' },
      { label: 'Verificar disponibilidade', saved: 'desligado' }
    ]);
    expect(conflictDifferences({ ...saved, url: 'https://x.lan', ignoreTlsErrors: false, icon: '' }, saved)).toEqual([
      { label: 'URL local', saved: 'https://nas.lan/' },
      { label: 'Ícone', saved: 'Armazenamento' },
      { label: 'Ignorar erros de certificado', saved: 'ligado' }
    ]);
    expect(conflictDifferences(saved, { ...saved, icon: '' })).toEqual([{ label: 'Ícone', saved: 'Padrão' }]);
  });

  it('ignora diferenças que o servidor normaliza', () => {
    expect(conflictDifferences({ ...saved, name: ' NAS ', url: ' HTTPS://nas.lan ' }, saved)).toEqual([]);
  });

  it('aceita uma URL ainda inválida no formulário', () => {
    expect(conflictDifferences({ ...saved, url: 'nas' }, saved)).toEqual([{ label: 'URL local', saved: 'https://nas.lan/' }]);
  });
});
