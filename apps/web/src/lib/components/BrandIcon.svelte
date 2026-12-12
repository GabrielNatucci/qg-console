<script lang="ts">
  import { asset } from '$app/paths';
</script>

<img
  class="brand__mark"
  src={asset('/icons/qg-terminal-estacao-36.png')}
  srcset={`${asset('/icons/qg-terminal-estacao-36.png')} 1x, ${asset('/icons/qg-terminal-estacao-72.png')} 2x`}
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
