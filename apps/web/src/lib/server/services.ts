import { displayHost, type Service } from '@qg/core';
import type { ServiceStatus, ServiceView } from '$lib/service-view';

export function serviceStatus(service: Service): ServiceStatus {
  if (service.online === null) return 'pending';
  return service.online ? 'online' : 'offline';
}

export function toServiceView(service: Service): ServiceView {
  return {
    id: service.id,
    name: service.name,
    url: service.url,
    host: displayHost(service.url),
    status: serviceStatus(service)
  };
}

/** Lê um campo de texto do formulário; ausente ou arquivo vira texto vazio. */
export function formText(data: FormData, field: string) {
  const value = data.get(field);
  return typeof value === 'string' ? value : '';
}

/** Lê o campo `id` do formulário: um inteiro positivo, ou `undefined`. */
export function formId(data: FormData) {
  const raw = formText(data, 'id');
  if (!/^[1-9]\d{0,15}$/.test(raw)) return undefined;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : undefined;
}
