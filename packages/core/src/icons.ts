/**
 * Catálogo embutido de ícones de serviço. Os desenhos (SVG) ficam na interface;
 * aqui ficam só as chaves aceitas e os nomes exibidos no seletor.
 */
export const SERVICE_ICONS = {
  media: 'Mídia',
  music: 'Música',
  photos: 'Fotos',
  home: 'Casa',
  server: 'Servidor',
  containers: 'Contêineres',
  network: 'Rede',
  shield: 'Segurança',
  chart: 'Gráficos',
  cloud: 'Nuvem',
  sync: 'Sincronização',
  pulse: 'Monitoramento',
  document: 'Documentos',
  book: 'Livros',
  key: 'Senhas',
  database: 'Banco de dados',
  code: 'Código',
  terminal: 'Terminal',
  download: 'Downloads',
  wifi: 'Wi-Fi',
  camera: 'Câmeras',
  mail: 'E-mail',
  calendar: 'Agenda',
  game: 'Jogos',
  globe: 'Site',
  chat: 'Conversa',
  recipe: 'Receitas',
  bulb: 'Automação',
  printer: 'Impressora',
  storage: 'Armazenamento'
} as const satisfies Record<string, string>;

export type ServiceIcon = keyof typeof SERVICE_ICONS;

export function isServiceIcon(value: unknown): value is ServiceIcon {
  return typeof value === 'string' && Object.hasOwn(SERVICE_ICONS, value);
}
