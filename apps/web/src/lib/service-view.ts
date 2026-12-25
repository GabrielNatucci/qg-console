import type { ServiceStatus } from '@qg/core';

export type { ServiceStatus };

/** Texto de cada status. O texto sempre acompanha a cor. */
export const STATUS_LABELS: Record<ServiceStatus, string> = {
  online: 'Online',
  offline: 'Offline',
  pending: 'Pendente',
  disabled: 'Desativado',
  stale: 'Desatualizado'
};

/** Explicação de cada status, exibida como dica no cartão. */
export const STATUS_HINTS: Record<ServiceStatus, string> = {
  online: 'Respondeu na última verificação.',
  // Offline cobre falta de resposta e resposta com erro (HTTP 5xx): o texto não
  // afirma qual dos dois, porque o resultado salvo não guarda o motivo.
  offline: 'Falhou na última verificação.',
  pending: 'Ainda não foi verificado.',
  disabled: 'A verificação de disponibilidade está desligada.',
  stale: 'A última verificação é antiga. O worker pode estar parado.'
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
  /** Latência da última checagem com resposta HTTP, em milissegundos. */
  latencyMs: number | null;
  /** Horário da última checagem, em milissegundos desde a época Unix. */
  checkedAt: number | null;
  monitoring: boolean;
  ignoreTlsErrors: boolean;
  /** Versão da configuração, enviada na edição para detectar conflitos. */
  version: number;
  /** Chave do ícone no catálogo; `null` usa o ícone padrão. */
  icon: string | null;
}

/** Campos do formulário de serviço, como o admin digitou. */
export interface ServiceFormValues {
  name: string;
  url: string;
  /** Verificar disponibilidade. */
  monitoring: boolean;
  /** Ignorar erros de certificado. */
  ignoreTlsErrors: boolean;
  /** Chave do ícone; vazio = ícone padrão. */
  icon: string;
}

/** Mensagens de erro do formulário, por campo, e uma geral (`form`). */
export interface ServiceFormErrors {
  name?: string;
  url?: string;
  icon?: string;
  form?: string;
}

/** Serviço escolhido para editar ou remover. */
export interface EditedService {
  id: number;
  name: string;
  /** Versão em que a edição se baseia. */
  version: number;
}

/** Serviço como está gravado, devolvido quando uma edição desatualizada é recusada. */
export interface CurrentService extends ServiceFormValues {
  version: number;
}
