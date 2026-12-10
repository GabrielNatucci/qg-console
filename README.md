# QG Console

Painel self-hosted para organizar, acessar e acompanhar os serviços da sua rede local. O projeto prevê painéis personalizáveis com atalhos, status de disponibilidade e widgets como relógio, clima e métricas do servidor.

## Stack escolhida

**SvelteKit + TypeScript + SQLite + Redis, com workers em Node.js.**

| Tecnologia | Por que escolhemos |
| --- | --- |
| **SvelteKit** | Queremos rotas por arquivos e layouts aninhados para organizar painéis, configurações e administração. A interface e os endpoints ficam no mesmo projeto, que pode rodar em Node.js no homelab. |
| **TypeScript** | Permite compartilhar tipos entre a aplicação e os workers, incluindo dados de serviços, configurações de painéis e resultados de checagens. |
| **SQLite** | Mantém a instalação inicial simples. Painéis, serviços, preferências e o último resultado das checagens ficam em um arquivo persistente, com migrações desde o início. |
| **Redis** | Mantém a fila compartilhada de checagens agendadas e permite comunicar mudanças de status entre o worker e a aplicação. |
| **Node.js para os workers** | Um processo separado executa checagens HTTP com timeout e concorrência limitada. Ele pode continuar trabalhando com o painel fechado e compartilhar código TypeScript com a aplicação. |

## Como o monitoramento deve funcionar

1. Um agendamento recorrente coloca na fila as checagens dos serviços com monitoramento ativo.
2. O worker consulta os serviços, grava no SQLite o resultado, a latência e o horário da última checagem e pode publicar mudanças de status via Redis.
3. Ao abrir um painel, o SvelteKit renderiza a grade com os últimos resultados salvos enquanto as checagens continuam em segundo plano. Se um resultado ficar antigo, o painel pode mostrar **Desatualizado**.

A arquitetura inicial prevê uma aplicação SvelteKit, um worker Node.js e um serviço Redis no mesmo Docker Compose, com um volume persistente para o SQLite. O primeiro marco é cadastrar e organizar serviços, salvar as preferências do painel e exibir status real sem atrasar a abertura da grade.

## Instalação com Docker Compose

Com o Docker e o plugin Compose instalados, baixe o arquivo `compose.yaml` deste repositório e execute no mesmo diretório:

```sh
docker compose pull
docker compose up -d --wait
```

Acesse **http://localhost:3000**. O Compose baixa as imagens da aplicação e do worker no GitHub Container Registry (GHCR) e a imagem oficial do Redis. Os volumes `sqlite` e `redis` dão persistência ao banco e à fila.

Para acessar pela rede local, copie `.env.example` para `.env`, defina `QG_BIND_ADDRESS=0.0.0.0` e ajuste `QG_ORIGIN` para o endereço completo que será aberto no navegador, incluindo esquema e porta. Ajuste `QG_PORT` se precisar mudar a porta publicada.

## Desenvolvimento com Docker

```sh
docker compose -f compose.yaml -f compose.build.yaml up --build --wait
```

Para rodar a validação de tipos fora do Docker, use Node.js 24:

```sh
npm ci
npm run check
npm run build
```

## Estrutura

```text
apps/
  web/                  Aplicação SvelteKit e rotas HTTP
  worker/               Processo Node.js com conexão ao Redis
packages/
  core/
    src/                Acesso ao SQLite e código compartilhado
    migrations/         Migrações SQL versionadas
scripts/                Teste da página inicial
.github/workflows/      Validação e publicação das imagens
Dockerfile              Estágios de build e imagens web e worker
compose.yaml            Instalação por imagens publicadas
compose.build.yaml      Sobrescrita para compilar a partir do código local
```

A página inicial exibe uma mensagem de boas-vindas. Cadastro de serviços, monitoramento, preferências e widgets ficam para as próximas etapas.

## CI/CD e imagens

O GitHub Actions valida os tipos e sobe a stack com Compose em pull requests, pushes em `develop` e `main` e tags `v*`. O teste confirma que a página de boas-vindas responde. Após a validação de um push, o workflow publica:

| Imagem | Plataformas |
| --- | --- |
| `ghcr.io/gabrielnatucci/qg-console-web` | `linux/amd64`, `linux/arm64` |
| `ghcr.io/gabrielnatucci/qg-console-worker` | `linux/amd64`, `linux/arm64` |

Cada build publicado recebe uma tag `sha-<commit>` e a tag da branch ou da versão. A tag `latest`, usada pelo Compose por padrão, acompanha `main`. Para instalar um build de `develop` ou uma versão específica, defina `QG_IMAGE_TAG=develop` ou, por exemplo, `QG_IMAGE_TAG=v0.1.0`.

Depois da primeira publicação, altere a visibilidade de **ambos** os pacotes para **Public** nas configurações do GHCR para permitir downloads sem login. Em um fork, defina `QG_IMAGE_PREFIX=ghcr.io/<dono>/<repo>` em minúsculas. Consulte a [documentação do GitHub sobre publicação de imagens](https://docs.github.com/en/actions/tutorials/publish-packages/publish-docker-images).
