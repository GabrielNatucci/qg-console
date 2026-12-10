export type ServiceStatus = 'online' | 'offline';
export type IconTint = 'lavender' | 'sky' | 'mint';

export interface Service {
  id: string;
  name: string;
  group: string;
  icon: string;
  iconTint: IconTint;
  status: ServiceStatus;
  /** Endereço exibido no cartão. */
  host: string;
  /** Endereço aberto pelo link do cartão. */
  url: string;
}

/** Serviços de exemplo da tela "QGos · Estação", até existir o cadastro. */
export const mockServices: Service[] = [
  {
    id: 'jellyfin',
    name: 'Jellyfin',
    group: 'Mídia',
    icon: '▶',
    iconTint: 'lavender',
    status: 'online',
    host: 'jellyfin.lan:8096',
    url: 'http://jellyfin.lan:8096'
  },
  {
    id: 'home-assistant',
    name: 'Home Assistant',
    group: 'Casa',
    icon: '⌂',
    iconTint: 'sky',
    status: 'online',
    host: 'homeassistant.lan:8123',
    url: 'http://homeassistant.lan:8123'
  },
  {
    id: 'portainer',
    name: 'Portainer',
    group: 'Infraestrutura',
    icon: '▤',
    iconTint: 'mint',
    status: 'online',
    host: 'portainer.lan:9443',
    url: 'https://portainer.lan:9443'
  },
  {
    id: 'pi-hole',
    name: 'Pi-hole',
    group: 'Rede',
    icon: '◈',
    iconTint: 'lavender',
    status: 'online',
    host: 'pihole.lan/admin',
    url: 'http://pihole.lan/admin'
  },
  {
    id: 'grafana',
    name: 'Grafana',
    group: 'Monitoramento',
    icon: '◒',
    iconTint: 'sky',
    status: 'online',
    host: 'grafana.lan:3000',
    url: 'http://grafana.lan:3000'
  },
  {
    id: 'nextcloud',
    name: 'Nextcloud',
    group: 'Arquivos',
    icon: '☁',
    iconTint: 'mint',
    status: 'offline',
    host: 'nextcloud.lan',
    url: 'http://nextcloud.lan'
  },
  {
    id: 'immich',
    name: 'Immich',
    group: 'Fotos',
    icon: '◉',
    iconTint: 'lavender',
    status: 'online',
    host: 'immich.lan:2283',
    url: 'http://immich.lan:2283'
  },
  {
    id: 'syncthing',
    name: 'Syncthing',
    group: 'Sincronização',
    icon: '⇄',
    iconTint: 'sky',
    status: 'online',
    host: 'syncthing.lan:8384',
    url: 'http://syncthing.lan:8384'
  },
  {
    id: 'uptime-kuma',
    name: 'Uptime Kuma',
    group: 'Monitoramento',
    icon: '⌁',
    iconTint: 'mint',
    status: 'online',
    host: 'uptime.lan:3001',
    url: 'http://uptime.lan:3001'
  }
];
