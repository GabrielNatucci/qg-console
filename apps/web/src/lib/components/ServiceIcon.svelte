<script lang="ts">
  import { ICON_PATHS, iconPath } from '$lib/icons';

  interface Props {
    /** Chave do catálogo; vazio ou desconhecido usa o ícone padrão. */
    icon: string | null | undefined;
    size?: number;
  }

  let { icon, size = 22 }: Props = $props();

  const key = $derived(icon && Object.hasOwn(ICON_PATHS, icon) ? icon : 'default');
</script>

<svg class="service-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" data-icon={key}>
  <path d={iconPath(icon)} />
</svg>

<style>
  .service-icon {
    display: block;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
    overflow: visible;
  }
</style>
