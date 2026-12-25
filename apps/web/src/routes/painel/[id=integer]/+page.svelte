<script lang="ts">
  import DashboardPage from '$lib/components/DashboardPage.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
</script>

<!-- Trocar de painel recria a página: filtros, prévias e modais não passam de um painel para outro. -->
{#key data.dashboard.id}
  <DashboardPage {data} />
{/key}
