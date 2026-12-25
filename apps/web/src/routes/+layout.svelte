<script lang="ts">
  import '../app.css';
  import { asset } from '$app/paths';
  import { brandIconPath, provideShownTheme, themeOverride } from '$lib/theme-state.svelte';

  let { children, data } = $props();

  // O servidor já entrega o HTML com o tema da aplicação. Na navegação pelo
  // navegador, o tema acompanha o load do layout, exceto quando a página aberta
  // impõe outro (a prévia do modal Configurações ou o tema recebido pelo polling).
  const theme = $derived(themeOverride.current ?? data.theme);
  provideShownTheme(() => theme);

  $effect(() => {
    document.documentElement.dataset.theme = theme;
  });
</script>

<!-- Favicons na variante do tema, já no HTML do servidor e trocados com ele. -->
<svelte:head>
  <link rel="icon" type="image/png" sizes="32x32" href={asset(brandIconPath(theme, 32))} />
  <link rel="icon" type="image/png" sizes="192x192" href={asset(brandIconPath(theme, 192))} />
</svelte:head>

{@render children()}
