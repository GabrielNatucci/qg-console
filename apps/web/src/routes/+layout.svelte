<script lang="ts">
  import '../app.css';
  import { themeOverride } from '$lib/theme-state.svelte';

  let { children, data } = $props();

  // O servidor já entrega o HTML com o tema da aplicação. Na navegação pelo
  // navegador, o tema acompanha o load do layout, exceto quando a página aberta
  // impõe outro (a prévia do modal Configurações ou o tema recebido pelo polling).
  $effect(() => {
    document.documentElement.dataset.theme = themeOverride.current ?? data.theme;
  });
</script>

{@render children()}
