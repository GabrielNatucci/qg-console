<script lang="ts">
  interface Props {
    dashboardName: string;
    /** Há uma sessão de admin: mostra as ações de edição e o botão Sair. */
    admin: boolean;
    /** Abre o modal de cadastro. Sem ele, o botão fica desabilitado. */
    onAddService?: () => void;
    /** Abre o modal Editar painel. Sem ele, o botão fica desabilitado. */
    onEditDashboard?: () => void;
  }

  let { dashboardName, admin, onAddService, onEditDashboard }: Props = $props();

  const comingSoon = 'Disponível em breve';
</script>

<header class="topbar">
  <div class="topbar__inner">
    <div class="brand">
      <span class="brand__mark" aria-hidden="true">Q</span>
      <span class="brand__name">QGos</span>
    </div>

    <span class="divider" aria-hidden="true"></span>

    <nav class="dashboards" aria-label="Painéis">
      <!-- Seletor estático até a issue "Vários painéis". -->
      <span class="dashboard-current" aria-current="page">
        {dashboardName}
        <span class="dashboard-current__caret" aria-hidden="true">▾</span>
      </span>
      {#if admin}
        <button type="button" class="new-dashboard" disabled title={comingSoon}>
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M5 0v10M0 5h10" />
          </svg>
          Novo painel
        </button>
      {/if}
    </nav>

    <div class="actions">
      {#if admin}
        <button
          id="edit-dashboard-button"
          type="button"
          class="icon-button icon-button--active"
          disabled={!onEditDashboard}
          title={onEditDashboard ? 'Editar painel' : comingSoon}
          aria-label="Editar painel"
          aria-haspopup="dialog"
          onclick={onEditDashboard}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M0 16 1.1 11.6 12.7 0 16 3.3 4.4 14.9Z M10.8 1.3 14.7 5.2" />
          </svg>
        </button>
        <button
          id="add-service-button"
          type="button"
          class="icon-button icon-button--primary icon-button--active"
          disabled={!onAddService}
          title={onAddService ? 'Adicionar serviço' : comingSoon}
          aria-label="Adicionar serviço"
          aria-haspopup="dialog"
          onclick={onAddService}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M7 1v12M1 7h12" />
          </svg>
        </button>
        <button type="button" class="icon-button" disabled title={comingSoon} aria-label="Configurações">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path
              d="M7 0h4l.8 2.8 1.3.8 2.9-.7 2 3.2-2.1 2.2v1.4l2.1 2.2-2 3.2-2.9-.7-1.3.8L11 18H7l-.8-2.8-1.3-.8-2.9.7-2-3.2 2.1-2.2V8.3L0 6.1l2-3.2 2.9.7 1.3-.8Z"
            />
            <circle cx="9" cy="9" r="3" />
          </svg>
        </button>
        <form method="POST" action="/logout">
          <button type="submit" class="icon-button icon-button--active" title="Sair" aria-label="Sair">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M7 1H2v16h5M12 5l4 4-4 4M16 9H6" />
            </svg>
          </button>
        </form>
      {:else}
        <a class="login-link" href="/login">Entrar</a>
      {/if}
    </div>
  </div>
</header>

<style>
  .topbar {
    background: var(--qg-color-surface);
    border-bottom: 1px solid var(--qg-color-border);
  }

  .topbar__inner {
    display: flex;
    align-items: center;
    gap: var(--qg-space-4);
    max-width: var(--qg-page-max-width);
    min-height: var(--qg-topbar-height);
    margin: 0 auto;
    padding: var(--qg-space-3) var(--qg-page-gutter);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 0.6875rem;
    flex-shrink: 0;
  }

  .brand__mark {
    display: grid;
    place-items: center;
    width: 2.25rem;
    height: 2.25rem;
    border-radius: var(--qg-radius-lg);
    background: var(--qg-color-accent);
    color: var(--qg-color-on-accent);
    font-size: 1.3125rem;
    font-weight: var(--qg-weight-heavy);
    line-height: 1;
  }

  .brand__name {
    font-size: var(--qg-text-brand);
    font-weight: var(--qg-weight-heavy);
    line-height: 1;
  }

  .divider {
    width: 1px;
    height: 1.75rem;
    background: var(--qg-color-border);
    flex-shrink: 0;
  }

  .dashboards {
    display: flex;
    align-items: center;
    gap: var(--qg-space-4);
    min-width: 0;
  }

  .dashboard-current {
    display: inline-flex;
    align-items: center;
    gap: var(--qg-space-2);
    min-height: 2.5rem;
    padding: 0 0.8125rem;
    border-radius: var(--qg-radius-sm);
    background: var(--qg-color-surface-selected);
    font-size: var(--qg-text-md);
    font-weight: var(--qg-weight-bold);
    white-space: nowrap;
  }

  .new-dashboard {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    padding: var(--qg-space-2) 0;
    border: 0;
    background: none;
    color: var(--qg-color-text-muted);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-semibold);
    white-space: nowrap;
  }

  .actions {
    display: flex;
    gap: var(--qg-space-3);
    margin-left: auto;
    flex-shrink: 0;
  }

  .icon-button {
    display: grid;
    place-items: center;
    width: 2.5rem;
    height: 2.5rem;
    padding: 0;
    border: 1px solid var(--qg-color-border);
    border-radius: var(--qg-radius-md);
    background: var(--qg-color-surface);
    color: var(--qg-color-text);
  }

  .icon-button--primary {
    border-color: var(--qg-color-accent);
    background: var(--qg-color-accent);
    color: var(--qg-color-on-accent);
  }

  .new-dashboard svg,
  .icon-button svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
    overflow: visible;
  }

  .icon-button--active {
    cursor: pointer;
  }

  .icon-button--active:hover:not(:disabled) {
    border-color: var(--qg-color-accent);
    color: var(--qg-color-accent);
  }

  .icon-button--primary.icon-button--active:hover:not(:disabled) {
    background: var(--qg-color-on-accent);
  }

  .login-link {
    display: inline-flex;
    align-items: center;
    min-height: 2.5rem;
    padding: 0 var(--qg-space-4);
    border: 1px solid var(--qg-color-border);
    border-radius: var(--qg-radius-md);
    background: var(--qg-color-surface);
    color: var(--qg-color-text);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-bold);
    text-decoration: none;
  }

  .login-link:hover {
    border-color: var(--qg-color-accent);
    color: var(--qg-color-accent);
  }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  /* Em telas estreitas, a marca e as ações ficam na primeira linha e o seletor de painéis na segunda. */
  @media (max-width: 40rem) {
    .topbar__inner {
      flex-wrap: wrap;
      row-gap: var(--qg-space-3);
    }

    .divider {
      display: none;
    }

    .dashboards {
      order: 1;
      flex-basis: 100%;
      flex-wrap: wrap;
    }

    .actions {
      gap: var(--qg-space-2);
    }
  }

  /* Em telas muito estreitas, só o símbolo da marca cabe ao lado das ações. */
  @media (max-width: 22.5rem) {
    .brand__name {
      display: none;
    }
  }
</style>
