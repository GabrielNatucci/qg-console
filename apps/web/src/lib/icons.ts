// Subcaminho sem dependências do Node, que pode ir para o navegador.
import { SERVICE_ICONS, type ServiceIcon } from '@qg/core/icons';

/**
 * Desenhos dos ícones do catálogo (conjunto próprio, sob a licença do projeto):
 * caminhos SVG em uma grade de 24×24, desenhados só com traço.
 */
export const ICON_PATHS: Record<ServiceIcon, string> = {
  media: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z M10 9v6l5-3Z',
  music: 'M9 18V5l11-2v13 M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  photos: 'M3 4h18v16H3Z M3 16l5-5 4 4 3-3 6 6 M17 8.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z',
  home: 'M3 11 12 3l9 8 M5 9.5V21h5v-6h4v6h5V9.5',
  server: 'M3 4h18v7H3Z M3 13h18v7H3Z M7 7.5h.01 M7 16.5h.01 M11 7.5h6 M11 16.5h6',
  containers: 'M12 2 21 7v10l-9 5-9-5V7Z M3 7l9 5 9-5 M12 12v10',
  network:
    'M12 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z M5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z M19 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z M12 8v4 M12 12l-5.5 4.5 M12 12l5.5 4.5',
  shield: 'M12 2 4 5v6c0 5 3.4 9.3 8 11 4.6-1.7 8-6 8-11V5Z M9 12l2 2 4-4',
  chart: 'M3 3v18h18 M7 15l4-5 3 3 5-6',
  cloud: 'M7 19h10a4.5 4.5 0 0 0 .5-8.97A6 6 0 0 0 6 9.5 4.75 4.75 0 0 0 7 19Z',
  sync: 'M4 10a8 8 0 0 1 14-4l2 2 M20 4v4h-4 M20 14a8 8 0 0 1-14 4l-2-2 M4 20v-4h4',
  pulse: 'M3 12h4l2-6 4 12 2-6h6',
  document: 'M6 2h8l5 5v15H6Z M14 2v5h5 M9 13h7 M9 17h7',
  book: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5Z M4 19.5A2.5 2.5 0 0 1 6.5 17H20',
  key: 'M8 21a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z M11.5 12.5 21 3 M17 7l3 3 M15 9l2 2',
  database:
    'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Z M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6 M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  code: 'M8 7l-5 5 5 5 M16 7l5 5-5 5 M14 4l-4 16',
  terminal: 'M3 4h18v16H3Z M7 9l3 3-3 3 M12 15h5',
  download: 'M12 3v12 M7 10l5 5 5-5 M4 21h16',
  wifi: 'M2 9a15 15 0 0 1 20 0 M5 12.5a10 10 0 0 1 14 0 M8.5 16a5 5 0 0 1 7 0 M12 19.5h.01',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3Z M12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  mail: 'M3 5h18v14H3Z M3 6l9 7 9-7',
  calendar: 'M3 5h18v16H3Z M3 10h18 M8 3v4 M16 3v4',
  game: 'M6 8h12a4 4 0 0 1 4 4v1a4 4 0 0 1-7 2.6L14 14h-4l-1 1.6A4 4 0 0 1 2 13v-1a4 4 0 0 1 4-4Z M7 10.5v3 M5.5 12h3 M16 11.5h.01 M18 13h.01',
  globe:
    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M3 12h18 M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3Z',
  chat: 'M4 4h16v12H9l-5 4Z M8 9h8 M8 12h5',
  recipe: 'M7 2v20 M4 2v6a3 3 0 0 0 6 0V2 M17 22V2c-2.2 1-3.5 4-3.5 9H17',
  bulb: 'M9 18h6 M10 21h4 M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z',
  printer: 'M6 9V3h12v6 M6 18H3V9h18v9h-3 M6 14h12v7H6Z',
  storage: 'M3 13 6 4h12l3 9 M3 13h18v7H3Z M7 16.5h.01 M11 16.5h6'
};

/** Ícone padrão (serviço sem ícone escolhido): uma grade de aplicativos. */
export const DEFAULT_ICON_PATH = 'M4 4h6v6H4Z M14 4h6v6h-6Z M4 14h6v6H4Z M14 14h6v6h-6Z';

/** Opções do seletor, na ordem do catálogo. */
export const ICON_OPTIONS = (Object.entries(SERVICE_ICONS) as [ServiceIcon, string][]).map(([key, label]) => ({
  key,
  label,
  path: ICON_PATHS[key]
}));

/** Caminho SVG do ícone, ou o do ícone padrão quando não há um válido. */
export function iconPath(icon: string | null | undefined) {
  return icon && Object.hasOwn(ICON_PATHS, icon) ? ICON_PATHS[icon as ServiceIcon] : DEFAULT_ICON_PATH;
}

/** Nome do ícone exibido no seletor. */
export function iconLabel(icon: string | null | undefined) {
  return icon && Object.hasOwn(SERVICE_ICONS, icon) ? SERVICE_ICONS[icon as ServiceIcon] : 'Padrão';
}
