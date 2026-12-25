import { iconLabel } from '$lib/icons';
import type { ServiceFormValues } from '$lib/service-view';

/** Campo em que o formulário e o serviço gravado diferem, com o valor gravado. */
export interface ConflictDifference {
  label: string;
  saved: string;
}

/** A URL como o servidor a grava, para `http://nas.lan` e `http://nas.lan/` não contarem como diferentes. */
function normalizeUrl(url: string) {
  try {
    return new URL(url.trim()).href;
  } catch {
    return url.trim();
  }
}

const onOff = (value: boolean) => (value ? 'ligado' : 'desligado');

/** O que está gravado e seria substituído se o formulário fosse salvo assim mesmo. */
export function conflictDifferences(form: ServiceFormValues, saved: ServiceFormValues): ConflictDifference[] {
  const differences: ConflictDifference[] = [];
  if (form.name.trim() !== saved.name) differences.push({ label: 'Nome do serviço', saved: saved.name });
  if (normalizeUrl(form.url) !== normalizeUrl(saved.url)) differences.push({ label: 'URL local', saved: saved.url });
  if (form.icon !== saved.icon) differences.push({ label: 'Ícone', saved: iconLabel(saved.icon) });
  if (form.monitoring !== saved.monitoring) {
    differences.push({ label: 'Verificar disponibilidade', saved: onOff(saved.monitoring) });
  }
  if (form.ignoreTlsErrors !== saved.ignoreTlsErrors) {
    differences.push({ label: 'Ignorar erros de certificado', saved: onOff(saved.ignoreTlsErrors) });
  }
  return differences;
}
