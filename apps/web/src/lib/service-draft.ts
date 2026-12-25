import type { EditedService, ServiceFormValues } from '$lib/service-view';

/** Formulário de serviço interrompido por uma sessão expirada. */
export interface ServiceDraft {
  values: ServiceFormValues;
  /** Serviço em edição; ausente no cadastro. */
  service?: EditedService;
  /** Painel em que o formulário foi aberto. */
  dashboardId?: number;
}

// Uma chave só: o rascunho mais recente (cadastro ou edição) substitui o anterior.
const KEY = 'qg:draft:service';

export function saveServiceDraft(draft: ServiceDraft) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    // Sem armazenamento disponível (modo privado, bloqueio): o rascunho se perde.
  }
}

/** Lê e apaga o rascunho guardado, se houver um válido. */
export function takeServiceDraft(): ServiceDraft | undefined {
  let draft: {
    values?: Partial<Record<keyof ServiceFormValues, unknown>>;
    service?: Partial<EditedService>;
    dashboardId?: unknown;
  } | null;
  try {
    const raw = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    draft = raw ? JSON.parse(raw) : null;
  } catch {
    return undefined;
  }
  const name = draft?.values?.name;
  const url = draft?.values?.url;
  if (typeof name !== 'string' || typeof url !== 'string') return undefined;
  const monitoring = draft?.values?.monitoring;
  const ignoreTlsErrors = draft?.values?.ignoreTlsErrors;
  const icon = draft?.values?.icon;
  const values: ServiceFormValues = {
    name,
    url,
    monitoring: typeof monitoring === 'boolean' ? monitoring : true,
    ignoreTlsErrors: typeof ignoreTlsErrors === 'boolean' ? ignoreTlsErrors : false,
    icon: typeof icon === 'string' ? icon : ''
  };
  const service = draft?.service;
  const dashboardId = typeof draft?.dashboardId === 'number' ? { dashboardId: draft.dashboardId } : {};
  if (service && typeof service.id === 'number' && typeof service.name === 'string') {
    // Rascunho guardado antes de existir a versão: não dá para saber em que estado ele se
    // baseou. A versão 0 nunca está gravada, então salvar mostra o aviso de conflito.
    const version = typeof service.version === 'number' ? service.version : 0;
    return { values, service: { id: service.id, name: service.name, version }, ...dashboardId };
  }
  return { values, ...dashboardId };
}

/** Apaga o rascunho guardado, se houver. */
export function clearServiceDraft() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Sem armazenamento disponível: não há rascunho.
  }
}
