<script lang="ts">
  import { asset } from '$app/paths';
  import { brandIconPath, useShownTheme } from '$lib/theme-state.svelte';

  // A marca segue o tema mostrado: o da aplicação, a prévia do modal ou o polling.
  const shownTheme = useShownTheme();
  const theme = $derived(shownTheme());
</script>

<img
  class="brand__mark"
  src={asset(brandIconPath(theme, 36))}
  srcset={`${asset(brandIconPath(theme, 36))} 1x, ${asset(brandIconPath(theme, 72))} 2x`}
  width="36"
  height="36"
  alt=""
/>

<style>
  .brand__mark {
    width: 2.25rem;
    height: 2.25rem;
  }
</style>
