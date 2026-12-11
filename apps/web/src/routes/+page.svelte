<script lang="ts">
  import NetworkHealth from '$lib/components/NetworkHealth.svelte';
  import RemoveServiceDialog from '$lib/components/RemoveServiceDialog.svelte';
  import ServiceCard from '$lib/components/ServiceCard.svelte';
  import ServiceDialog from '$lib/components/ServiceDialog.svelte';
  import TopBar from '$lib/components/TopBar.svelte';
  import { takeServiceDraft } from '$lib/service-draft';
  import { onMount } from 'svelte';
  import type { Availability } from '$lib/availability';
  import type { EditedService, ServiceView } from '$lib/service-view';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  /** Intervalo do polling de status. */
  const POLL_MS = 10_000;

  // Começa com os dados da página e é trocado pelo polling; volta aos dados da
  // página sempre que eles mudam (por exemplo, depois de salvar um serviço).
  let services: ServiceView[] = $derived(data.services);
  let availability: Availability = $derived(data.availability);

  let addDialog: ServiceDialog | undefined = $state();
  let editDialog: ServiceDialog | undefined = $state();
  let removeDialog: RemoveServiceDialog | undefined = $state();

  const dashboardName = $derived(data.dashboard.name);

  function openAddDialog() {
    addDialog?.open();
  }

  function openEditDialog(service: ServiceView) {
    editDialog?.open(
      { name: service.name, url: service.url, monitoring: service.monitoring, ignoreTlsErrors: service.ignoreTlsErrors },
      { service: { id: service.id, name: service.name } }
    );
  }

  function confirmRemove(service: EditedService, returnFocusTo: HTMLElement | null) {
    removeDialog?.open(service, {
      focusAfter: returnFocusTo,
      oncancel: () => editDialog?.resume(),
      onlogin: () => editDialog?.keepDraftForLogin()
    });
  }

  const addButton = () => document.getElementById('add-service-button');

  // Atualiza os status sem recarregar a página, só com a aba visível. Se uma
  // requisição falhar, a grade mantém o último estado e tenta de novo no próximo ciclo.
  onMount(() => {
    let inFlight = false;
    async function refresh() {
      if (inFlight || document.visibilityState !== 'visible') return;
      inFlight = true;
      const base = data.services;
      try {
        // Prazo menor que o ciclo: uma requisição presa não congela o polling.
        const response = await fetch('/api/services', {
          cache: 'no-store',
          signal: AbortSignal.timeout(POLL_MS - 1_000)
        });
        if (!response.ok) return;
        const body = (await response.json()) as { services: ServiceView[]; availability: Availability };
        // Descarta a resposta se a página recarregou os dados enquanto ela vinha.
        if (data.services === base) {
          services = body.services;
          availability = body.availability;
        }
      } catch {
        // Sem conexão com o painel: tenta de novo no próximo ciclo.
      } finally {
        inFlight = false;
      }
    }
    const timer = setInterval(refresh, POLL_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  });

  // Depois de entrar de novo, retoma o cadastro ou a edição interrompidos pela sessão expirada.
  onMount(() => {
    if (!data.admin) return;
    const draft = takeServiceDraft();
    if (!draft) return;
    const notice = 'Você entrou de novo. Confira os dados e salve o serviço.';
    if (!draft.service) addDialog?.open(draft.values, { notice });
    // O rascunho de um serviço que foi removido nesse meio-tempo é descartado.
    else if (data.services.some((item) => item.id === draft.service?.id)) {
      editDialog?.open(draft.values, { service: draft.service, notice });
    }
  });
</script>

<svelte:head>
  <title>{dashboardName} · QG Console</title>
</svelte:head>

<TopBar {dashboardName} admin={data.admin} onAddService={openAddDialog} />

<main class="page">
  <header class="page__header">
    <h1 class="page__title">{dashboardName}</h1>
    <p class="page__subtitle">Seus serviços na rede local</p>
  </header>

  {#if services.length > 0}
    <NetworkHealth {services} {availability} />
  {/if}

  <section aria-labelledby="services-heading">
    <h2 id="services-heading" class="visually-hidden">Serviços</h2>
    {#if services.length > 0}
      <ul class="services" role="list">
        {#each services as service (service.id)}
          <li><ServiceCard {service} onedit={data.admin ? openEditDialog : undefined} /></li>
        {/each}
      </ul>
    {:else}
      <div class="empty">
        <p class="empty__title">Nenhum serviço cadastrado</p>
        {#if data.admin}
          <p class="empty__text">Cadastre o primeiro serviço para criar um atalho na grade.</p>
          <button type="button" class="empty__action" onclick={openAddDialog}>
            <span aria-hidden="true">＋</span> Adicionar serviço
          </button>
        {:else}
          <p class="empty__text">
            <a href="/login">Entre como admin</a> para cadastrar o primeiro serviço.
          </p>
        {/if}
      </div>
    {/if}
  </section>
</main>

{#if data.admin}
  <ServiceDialog
    bind:this={addDialog}
    action="?/addService"
    heading="Adicionar serviço"
    description="Crie um atalho para um serviço da sua rede local."
    fallbackFocus={addButton}
    keepDraft
  />
  <ServiceDialog
    bind:this={editDialog}
    action="?/updateService"
    heading="Editar serviço"
    description="Altere o nome ou o endereço do atalho."
    fallbackFocus={addButton}
    onremove={confirmRemove}
    keepDraft
  />
  <RemoveServiceDialog bind:this={removeDialog} fallbackFocus={addButton} />
{/if}

<style>
  .page {
    max-width: var(--qg-page-max-width);
    margin: 0 auto;
    padding: 0.75rem var(--qg-page-gutter) var(--qg-space-6);
  }

  .page__header {
    margin-bottom: var(--qg-space-6);
  }

  .page__title {
    font-size: var(--qg-text-display);
    font-weight: var(--qg-weight-heavy);
    line-height: 1.3;
  }

  .page__subtitle {
    color: var(--qg-color-text-muted);
    font-size: var(--qg-text-base);
    font-weight: var(--qg-weight-medium);
  }

  .services {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--qg-card-min-width)), 1fr));
    gap: var(--qg-grid-row-gap) var(--qg-grid-column-gap);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .services > li {
    display: grid;
    min-width: 0;
  }

  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--qg-space-2);
    padding: 3rem var(--qg-space-4);
    border: 1px dashed var(--qg-color-border);
    border-radius: var(--qg-radius-lg);
    background: var(--qg-color-surface);
    text-align: center;
  }

  .empty__title {
    font-size: 1.125rem;
    font-weight: var(--qg-weight-bold);
  }

  .empty__text {
    color: var(--qg-color-text-muted);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-medium);
  }

  .empty__text a {
    color: var(--qg-color-accent);
    font-weight: var(--qg-weight-bold);
  }

  .empty__action {
    margin-top: var(--qg-space-3);
    min-height: 2.625rem;
    padding: 0 var(--qg-space-4);
    border: 1px solid var(--qg-color-accent);
    border-radius: var(--qg-radius-md);
    background: var(--qg-color-accent);
    color: var(--qg-color-on-accent);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-bold);
    cursor: pointer;
  }
</style>
