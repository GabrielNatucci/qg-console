<script lang="ts">
  import type { PageProps } from './$types';

  let { data, form }: PageProps = $props();
</script>

<svelte:head>
  <title>QG Console</title>
</svelte:head>

<main>
  <h1>QG Console</h1>

  <form method="POST">
    <label>Nome <input name="name" required maxlength="100" /></label>
    <label>URL <input name="url" required type="url" placeholder="http://servidor.local" /></label>
    <label><input name="monitoring" type="checkbox" checked /> Monitorar disponibilidade</label>
    <button>Cadastrar serviço</button>
    {#if form?.message}<p role="status">{form.message}</p>{/if}
  </form>

  <h2>Serviços</h2>
  {#if data.services.length === 0}
    <p>Nenhum serviço cadastrado.</p>
  {:else}
    <ul>
      {#each data.services as service (service.id)}
        <li>
          <a href={service.url}>{service.name}</a>
          {#if !service.monitoring}
            <span>Sem monitoramento</span>
          {:else if service.checked_at === null}
            <span>Aguardando checagem</span>
          {:else if service.checked_at < data.staleBefore}
            <span>Desatualizado</span>
          {:else}
            <span>{service.online ? 'Disponível' : 'Indisponível'} · {service.latency_ms} ms</span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</main>

<style>
  :global(body) { margin: 0; background: #f6f7fa; color: #18243a; font: 1rem system-ui, sans-serif; }
  main { max-width: 64rem; margin: auto; padding: 2rem 1rem; }
  form, li { background: white; border: 1px solid #d8dfea; border-radius: 0.6rem; padding: 1rem; }
  form { display: grid; gap: 0.8rem; justify-items: start; }
  label:not(:has([type=checkbox])) { display: grid; gap: 0.3rem; width: min(100%, 32rem); }
  input, button { font: inherit; }
  input:not([type=checkbox]), button { padding: 0.5rem; }
  button { cursor: pointer; }
  ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: 1rem; padding: 0; list-style: none; }
  li { display: grid; gap: 0.4rem; overflow-wrap: anywhere; }
</style>
