<script lang="ts">
  import ServiceCard from '$lib/components/ServiceCard.svelte';
  import TopBar from '$lib/components/TopBar.svelte';
  import { mockServices } from '$lib/mock-services';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const dashboardName = 'Homelab';
</script>

<svelte:head>
  <title>{dashboardName} · QG Console</title>
</svelte:head>

<TopBar {dashboardName} admin={data.admin} />

<main class="page">
  <header class="page__header">
    <h1 class="page__title">{dashboardName}</h1>
    <p class="page__subtitle">Seus serviços na rede local</p>
  </header>

  <section aria-labelledby="services-heading">
    <h2 id="services-heading" class="visually-hidden">Serviços</h2>
    <ul class="services" role="list">
      {#each mockServices as service (service.id)}
        <li><ServiceCard {service} /></li>
      {/each}
    </ul>
  </section>
</main>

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
</style>
