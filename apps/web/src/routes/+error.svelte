<script lang="ts">
  import { page } from '$app/state';

  // Só a rota de um painel diz que ele pode ter sido removido.
  const missing = $derived(
    page.url.pathname.startsWith('/painel/')
      ? 'Este painel não existe. Ele pode ter sido removido.'
      : 'Este endereço não existe no QG Console.'
  );
</script>

<svelte:head>
  <title>{page.status === 404 ? 'Não encontrado' : 'Erro'} · QG Console</title>
</svelte:head>

<main class="error">
  <h1 class="error__title">{page.status === 404 ? 'Página não encontrada' : 'Algo deu errado'}</h1>
  <p class="error__text">
    {page.status === 404
      ? missing
      : (page.error?.message ?? 'Tente de novo em alguns instantes.')}
  </p>
  <!-- Recarga completa: `/` abre o primeiro painel que existe. -->
  <a class="error__link" href="/" data-sveltekit-reload>Ir para o primeiro painel</a>
</main>

<style>
  .error {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--qg-space-3);
    max-width: 40rem;
    margin: 0 auto;
    padding: 4rem var(--qg-page-gutter);
  }

  .error__title {
    font-size: 1.75rem;
    font-weight: var(--qg-weight-heavy);
  }

  .error__text {
    color: var(--qg-color-text-muted);
    font-weight: var(--qg-weight-medium);
  }

  .error__link {
    margin-top: var(--qg-space-2);
    color: var(--qg-color-accent);
    font-weight: var(--qg-weight-bold);
  }
</style>
