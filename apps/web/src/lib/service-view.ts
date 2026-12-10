/** Status exibido no cartão. O texto do status sempre acompanha a cor. */
export type ServiceStatus = 'online' | 'offline' | 'pending';

export const STATUS_LABELS: Record<ServiceStatus, string> = {
  online: 'Online',
  offline: 'Offline',
  pending: 'Pendente'
};

/** Dados de um serviço prontos para o cartão da grade. */
export interface ServiceView {
  id: number;
  name: string;
  /** Endereço aberto pelo link do cartão. */
  url: string;
  /** Endereço curto exibido no cartão. */
  host: string;
  status: ServiceStatus;
}

/** Campos do formulário de serviço, como o admin digitou. */
export interface ServiceFormValues {
  name: string;
  url: string;
}

/** Mensagens de erro do formulário, por campo, e uma geral (`form`). */
export interface ServiceFormErrors {
  name?: string;
  url?: string;
  form?: string;
}

/** Serviço escolhido para editar ou remover. */
export interface EditedService {
  id: number;
  name: string;
}
