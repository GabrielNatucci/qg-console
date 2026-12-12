<script lang="ts">
  import EditDashboardDialog from '$lib/components/EditDashboardDialog.svelte';
  import ClockWeather from '$lib/components/ClockWeather.svelte';
  import NetworkHealth from '$lib/components/NetworkHealth.svelte';
  import NewDashboardDialog from '$lib/components/NewDashboardDialog.svelte';
  import RemoveDashboardDialog from '$lib/components/RemoveDashboardDialog.svelte';
  import RemoveServiceDialog from '$lib/components/RemoveServiceDialog.svelte';
  import ServiceCard from '$lib/components/ServiceCard.svelte';
  import ServiceDialog from '$lib/components/ServiceDialog.svelte';
  import SettingsDialog from '$lib/components/SettingsDialog.svelte';
  import TopBar from '$lib/components/TopBar.svelte';
  import { loginHref as buildLoginHref } from '$lib/login';
  import { takeServiceDraft } from '$lib/service-draft';
  import { goto } from '$app/navigation';
  import { navigating } from '$app/state';
  import { onDestroy, onMount } from 'svelte';
  import type { Dashboard, DashboardSummary } from '@qg/core';
  import type { DashboardSettings } from '$lib/appearance-view';
  import type { Availability } from '$lib/availability';
  import type { DashboardLayout } from '$lib/layout-view';
  import { serviceGroups, type EditedService, type ServiceView } from '$lib/service-view';

  interface Props {
    data: {
      admin: boolean;
      dashboard: Dashboard;
      dashboards: DashboardSummary[];
      services: ServiceView[];
      availability: Availability;
    };
  }

  let { data }: Props = $props();

  /** Intervalo do polling de status. */
  const POLL_MS = 10_000;

  // Começa com os dados da página e é trocado pelo polling; volta aos dados da
  // página sempre que eles mudam (por exemplo, depois de salvar um serviço).
  let services: ServiceView[] = $derived(data.services);
  let availability: Availability = $derived(data.availability);
  // Lista do seletor, também atualizada pelo polling (painéis criados ou removidos em outra aba).
  let dashboards: DashboardSummary[] = $derived(data.dashboards);
  // O painel (nome e layout), também atualizado pelo polling: uma mudança feita em
  // outra aba aparece aqui, e salvar só o nome não grava de volta o layout antigo.
  let dashboard: Dashboard = $derived(data.dashboard);

  let addDialog: ServiceDialog | undefined = $state();
  let editDialog: ServiceDialog | undefined = $state();
  let removeDialog: RemoveServiceDialog | undefined = $state();
  let layoutDialog: EditDashboardDialog | undefined = $state();
  let newDashboardDialog: NewDashboardDialog | undefined = $state();
  let removeDashboardDialog: RemoveDashboardDialog | undefined = $state();

  // Prévia do modal Editar painel; sem ela, a grade usa o layout salvo.
  let layoutPreview: DashboardLayout | undefined = $state();
  // Layout que o servidor confirmou ter salvo, usado até a página recarregar os
  // dados (`data.dashboard` muda de objeto) para a grade não voltar ao antigo.
  let savedLayout: { layout: DashboardLayout; base: typeof data.dashboard } | undefined = $state.raw();
  const layout = $derived(
    layoutPreview ?? (savedLayout?.base === data.dashboard ? savedLayout.layout : dashboard.layout)
  );

  // Configurações (tema, formato dos cartões e widgets): prévia do modal, as
  // confirmadas pelo servidor até os dados recarregarem, ou as salvas.
  let settingsDialog: SettingsDialog | undefined = $state();
  let settingsPreview: DashboardSettings | undefined = $state();
  let savedSettings: { settings: DashboardSettings; base: typeof data.dashboard } | undefined = $state.raw();
  const storedSettings: DashboardSettings = $derived(
    savedSettings?.base === data.dashboard
      ? savedSettings.settings
      : { appearance: dashboard.appearance, widgets: dashboard.widgets }
  );
  const settings = $derived(settingsPreview ?? storedSettings);
  const appearance = $derived(settings.appearance);
  const widgets = $derived(settings.widgets);

  // O servidor já entrega o HTML com o tema; aqui ele acompanha a prévia e a troca de painel.
  $effect(() => {
    document.documentElement.dataset.theme = appearance.theme;
  });
  // Ao sair do painel (por exemplo, para o login com o modal aberto), fica o tema
  // salvo, não o da prévia, como num carregamento direto da página seguinte.
  const savedTheme = $derived(storedSettings.appearance.theme);
  onDestroy(() => {
    if (typeof document !== 'undefined') document.documentElement.dataset.theme = savedTheme;
  });

  const dashboardName = $derived(dashboard.name);
  const dashboardPath = $derived(`/painel/${data.dashboard.id}`);
  const loginHref = $derived(buildLoginHref(dashboardPath));

  const groups = $derived(serviceGroups(services));
  const hasUngrouped = $derived(services.some((service) => service.group === null));

  // Filtro da grade: vazio mostra todos; NO_GROUP mostra os serviços sem grupo.
  // Começa com espaço, que nenhum grupo salvo tem, para não se confundir com um grupo.
  const NO_GROUP = ' none';
  let groupFilter = $state('');
  // Um grupo que deixou de existir (último serviço editado ou removido) volta a mostrar todos.
  const activeFilter = $derived(
    groupFilter === '' ||
      (groupFilter === NO_GROUP ? hasUngrouped && groups.length > 0 : groups.includes(groupFilter))
      ? groupFilter
      : ''
  );
  // Esquece o filtro que deixou de valer: se o grupo voltar a existir, a grade
  // continua mostrando todos até o admin escolher de novo.
  $effect(() => {
    if (activeFilter !== groupFilter) groupFilter = '';
  });
  const visibleServices = $derived(
    activeFilter === ''
      ? services
      : services.filter((service) => (activeFilter === NO_GROUP ? service.group === null : service.group === activeFilter))
  );

  function openLayoutDialog() {
    layoutDialog?.open(layout);
  }

  function openAddDialog() {
    addDialog?.open();
  }

  function openEditDialog(service: ServiceView) {
    editDialog?.open(
      {
        name: service.name,
        url: service.url,
        monitoring: service.monitoring,
        ignoreTlsErrors: service.ignoreTlsErrors,
        group: service.group ?? '',
        icon: service.icon ?? ''
      },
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
    // Ao sair do painel, a requisição em andamento é cancelada e a resposta ignorada.
    const unmount = new AbortController();
    async function refresh() {
      if (inFlight || document.visibilityState !== 'visible') return;
      inFlight = true;
      const base = data.services;
      try {
        // Prazo menor que o ciclo: uma requisição presa não congela o polling.
        const response = await fetch(`/api/services?dashboard=${data.dashboard.id}`, {
          cache: 'no-store',
          signal: AbortSignal.any([AbortSignal.timeout(POLL_MS - 1_000), unmount.signal])
        });
        if (unmount.signal.aborted) return;
        // O painel foi removido (por exemplo, em outra aba): abre o primeiro que sobrou,
        // a menos que a página já esteja indo para outro painel.
        if (response.status === 404) {
          if (navigating.to) return;
          await goto('/', { invalidateAll: true, replaceState: true });
          return;
        }
        if (!response.ok) return;
        const body = (await response.json()) as {
          services: ServiceView[];
          availability: Availability;
          dashboards: DashboardSummary[];
          dashboard: Dashboard;
        };
        // Descarta a resposta se a página recarregou os dados (ou saiu do painel) enquanto ela vinha.
        if (data.services === base && !unmount.signal.aborted) {
          services = body.services;
          availability = body.availability;
          dashboards = body.dashboards;
          dashboard = body.dashboard;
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
      unmount.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  });

  // Depois de entrar de novo, retoma o cadastro ou a edição interrompidos pela sessão expirada.
  onMount(() => {
    if (!data.admin) return;
    const draft = takeServiceDraft();
    // Um rascunho de outro painel é descartado: o serviço não muda de painel.
    if (!draft || (draft.dashboardId !== undefined && draft.dashboardId !== data.dashboard.id)) return;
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

<TopBar
  {dashboardName}
  dashboardId={data.dashboard.id}
  {dashboards}
  admin={data.admin}
  {loginHref}
  onAddService={openAddDialog}
  onEditDashboard={openLayoutDialog}
  onSettings={() => settingsDialog?.open(storedSettings)}
  onNewDashboard={() => newDashboardDialog?.open()}
/>

<main class="page">
  <header class="page__header">
    <h1 class="page__title">{dashboardName}</h1>
    <p class="page__subtitle">Seus serviços na rede local</p>
  </header>

  {#if widgets.content === 'clock-weather'}
    <ClockWeather
      dashboardId={data.dashboard.id}
      timeZone={widgets.timeZone}
      city={widgets.weatherCity}
      savedCity={storedSettings.widgets.weatherCity}
    />
  {:else if services.length > 0}
    <NetworkHealth {services} {availability} />
  {/if}

  <section aria-labelledby="services-heading">
    <h2 id="services-heading" class="visually-hidden">Serviços</h2>
    {#if groups.length > 0}
      <div class="filter">
        <label class="visually-hidden" for="group-filter">Filtrar serviços por grupo</label>
        <select id="group-filter" class="filter__select" bind:value={() => activeFilter, (value) => (groupFilter = value)}>
          <option value="">Todos os grupos</option>
          {#each groups as group (group)}
            <option value={group}>{group}</option>
          {/each}
          {#if hasUngrouped}
            <option value={NO_GROUP}>Sem grupo</option>
          {/if}
        </select>
        {#if activeFilter !== ''}
          <p class="filter__count" role="status">
            {visibleServices.length} de {services.length} serviços
          </p>
        {/if}
      </div>
    {/if}
    {#if services.length > 0}
      <ul
        class="services"
        class:services--compact={layout.density === 'compact'}
        class:services--square={appearance.cardShape === 'square'}
        data-card-shape={appearance.cardShape}
        role="list"
        style:--qg-grid-columns={layout.columns}
        data-columns={layout.columns}
        data-density={layout.density}
      >
        {#each visibleServices as service (service.id)}
          <li>
            <ServiceCard {service} shape={appearance.cardShape} onedit={data.admin ? openEditDialog : undefined} />
          </li>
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
            <a href={loginHref}>Entre como admin</a> para cadastrar o primeiro serviço.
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
    {groups}
    {loginHref}
    dashboardId={data.dashboard.id}
  />
  <ServiceDialog
    bind:this={editDialog}
    action="?/updateService"
    heading="Editar serviço"
    description="Altere o nome ou o endereço do atalho."
    fallbackFocus={addButton}
    onremove={confirmRemove}
    keepDraft
    {groups}
    {loginHref}
    dashboardId={data.dashboard.id}
  />
  <RemoveServiceDialog bind:this={removeDialog} fallbackFocus={addButton} {loginHref} />
  <NewDashboardDialog
    bind:this={newDashboardDialog}
    {loginHref}
    fallbackFocus={() => document.getElementById('new-dashboard-button')}
  />
  <RemoveDashboardDialog
    bind:this={removeDashboardDialog}
    {dashboardName}
    serviceCount={services.length}
    {loginHref}
    oncancel={() => document.getElementById('edit-dashboard-button')?.focus()}
  />
  <SettingsDialog
    bind:this={settingsDialog}
    {dashboardName}
    {loginHref}
    onpreview={(preview) => (settingsPreview = preview)}
    onsaved={(saved) => (savedSettings = { settings: saved, base: data.dashboard })}
    fallbackFocus={() => document.getElementById('settings-button')}
  />
  <EditDashboardDialog
    squareCards={appearance.cardShape === 'square'}
    bind:this={layoutDialog}
    {dashboardName}
    canRemove={dashboards.length > 1}
    onremove={() => removeDashboardDialog?.open()}
    {loginHref}
    onpreview={(preview) => (layoutPreview = preview)}
    onsaved={(saved) => (savedLayout = { layout: saved, base: data.dashboard })}
    fallbackFocus={() => document.getElementById('edit-dashboard-button')}
  />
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

  /*
   * No máximo --qg-grid-columns colunas: cada coluna ocupa pelo menos a fração
   * escolhida da largura. Quando essa fração fica menor que a largura mínima do
   * cartão (telas estreitas), a grade usa menos colunas, até uma.
   */
  .services {
    --qg-grid-columns: 3;
    display: grid;
    grid-template-columns: repeat(
      auto-fill,
      minmax(
        max(
          min(100%, var(--qg-card-min-width)),
          (100% - (var(--qg-grid-columns) - 1) * var(--qg-grid-column-gap)) / var(--qg-grid-columns)
        ),
        1fr
      )
    );
    gap: var(--qg-grid-row-gap) var(--qg-grid-column-gap);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* Densidade compacta: cartões e espaços menores. */
  /*
   * Cartões quadrados: tamanho fixo, quantos couberem na largura (as colunas do
   * Editar painel valem para os retangulares).
   */
  .services--square {
    --qg-grid-column-gap: 0.875rem;
    --qg-grid-row-gap: 0.875rem;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--qg-square-card-size)), 1fr));
  }

  .services--square > li {
    display: flex;
    container-type: inline-size;
  }

  .services--square.services--compact {
    --qg-grid-column-gap: 0.625rem;
    --qg-grid-row-gap: 0.625rem;
    --qg-square-card-size: 7.75rem;
  }

  .services--compact {
    --qg-grid-column-gap: 0.75rem;
    --qg-grid-row-gap: 0.375rem;
    --qg-card-padding: 0.5rem 0.625rem;
    --qg-card-icon-size: 1.875rem;
    --qg-text-icon: 1.125rem;
    --qg-card-min-width: 15rem;
  }

  .filter {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--qg-space-2) var(--qg-space-4);
    margin-bottom: 0.625rem;
  }

  .filter__select {
    min-height: 2.625rem;
    max-width: 100%;
    padding: 0 2.25rem 0 0.8125rem;
    border: 1px solid var(--qg-color-border);
    border-radius: var(--qg-radius-md);
    /* Seta ▾ desenhada com a cor do texto, para acompanhar o tema. */
    background-color: var(--qg-color-surface);
    background-image:
      linear-gradient(45deg, transparent 50%, currentColor 50%),
      linear-gradient(135deg, currentColor 50%, transparent 50%);
    background-position:
      right 1.125rem center,
      right 0.8125rem center;
    background-size: 0.3125rem 0.3125rem;
    background-repeat: no-repeat;
    color: var(--qg-color-text);
    font: inherit;
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-bold);
    appearance: none;
    cursor: pointer;
  }

  .filter__select:hover {
    border-color: var(--qg-color-accent);
  }

  .filter__count {
    color: var(--qg-color-text-muted);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-medium);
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
