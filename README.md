# QG Console

<img src="apps/web/static/icons/qg-terminal-estacao-192.png" alt="Ícone do QG Console" width="96" height="96">

Painel self-hosted para organizar, acessar e acompanhar os serviços da sua rede local. O projeto oferece painéis personalizáveis com atalhos, status de disponibilidade e widgets de saúde da rede, relógio e clima.

## Stack escolhida

**SvelteKit + TypeScript + SQLite, com um worker em Node.js.**

| Tecnologia | Por que escolhemos |
| --- | --- |
| **SvelteKit** | Queremos rotas por arquivos e layouts aninhados para organizar painéis, configurações e administração. A interface e os endpoints ficam no mesmo projeto, que pode rodar em Node.js no homelab. |
| **TypeScript** | Permite compartilhar tipos entre a aplicação e o worker, incluindo dados de serviços, configurações de painéis e resultados de checagens. |
| **SQLite** | Mantém a instalação inicial simples. Painéis, serviços, preferências, o último resultado e o histórico recente das checagens ficam em um arquivo persistente, com migrações desde o início. |
| **Node.js para o worker** | Um processo separado agenda e executa checagens HTTP com timeout e concorrência limitada. Ele pode continuar trabalhando com o painel fechado e compartilhar código TypeScript com a aplicação. |

## Como o monitoramento deve funcionar

1. Um loop no worker busca periodicamente no SQLite os serviços com monitoramento ativo.
2. O worker consulta os serviços com concorrência limitada e grava no SQLite o resultado, a latência e o horário da última checagem.
3. Ao abrir um painel, o SvelteKit renderiza a grade com os últimos resultados salvos enquanto as checagens continuam em segundo plano. Se um resultado ficar antigo, o painel pode mostrar **Desatualizado**.

A arquitetura inicial prevê uma aplicação SvelteKit e um worker Node.js no mesmo Docker Compose, compartilhando um volume persistente para o SQLite. O primeiro marco é cadastrar e organizar serviços, salvar as preferências do painel e exibir status real sem atrasar a abertura da grade.

## Instalação com Docker Compose

Com o Docker e o plugin Compose instalados, baixe o arquivo `compose.yaml` deste repositório e execute no mesmo diretório:

```sh
docker compose pull
docker compose up -d --wait
```

Acesse **http://localhost:3000**. O Compose baixa as imagens da aplicação e do worker no GitHub Container Registry (GHCR). O volume `sqlite` dá persistência ao banco.

Para acessar pela rede local, baixe também o arquivo `.env.example`, copie-o para `.env` e defina `QG_BIND_ADDRESS=0.0.0.0`. Ajuste `QG_PORT` se precisar mudar a porta publicada. O painel funciona por qualquer endereço que chegue ao container (`http://localhost:3000`, `http://192.168.0.10:3000`, `http://qg.lan:3000`), sem declarar esse endereço antes.

### Atualização

Antes de atualizar, guarde uma cópia do banco. O comando grava os arquivos do volume na pasta `backup`:

```sh
docker compose stop
[ -e backup ] && echo "A pasta backup já existe: renomeie-a e repita." || docker compose cp web:/data/. ./backup
```

Cada cópia precisa de uma pasta nova. Copiar por cima de uma antiga pode misturar arquivos das duas, e a restauração voltaria a dados antigos sem avisar.

Baixe o `compose.yaml` da versão nova, ajuste `QG_IMAGE_TAG` no `.env` (se você fixa uma versão) e execute:

```sh
docker compose pull
docker compose up -d --wait
```

As migrações do banco rodam quando o container `web` sobe e mantêm os serviços, as preferências e o histórico dos últimos 7 dias. Ao vir de uma versão anterior à `v0.1.0`:

- entre de novo como admin, com a mesma senha;
- o tema do primeiro painel passa a valer para a aplicação toda, e os grupos de serviços deixam de existir;
- a variável `QG_ORIGIN` pode sair do `.env`. Se ela apontava para um endereço HTTPS, configure os cabeçalhos do proxy ([Atrás de um proxy](#atrás-de-um-proxy)), ou o login por HTTPS será recusado.

**Voltar à versão anterior.** Uma versão antiga não abre um banco já atualizado: é preciso recuperar a cópia. Restaure o `compose.yaml` anterior e defina `QG_IMAGE_TAG` com a versão anterior (com `latest`, o Compose subiria a versão nova outra vez). Depois, execute:

```sh
docker compose down
docker compose run --rm --no-deps --user root -v ./backup:/backup:ro web sh -c '
  anterior=/data/anterior-$(date +%Y%m%d-%H%M%S)
  test -f /backup/qg-console.sqlite && mkdir "$anterior" &&
  mv /data/qg-console.sqlite* "$anterior" &&
  cp /backup/qg-console.sqlite* /data/ && chown node:node /data/qg-console.sqlite*'
docker compose up -d --wait
```

O segundo comando não apaga o banco atual: ele fica no volume, numa pasta `anterior-<data>` para cada restauração. Sem a cópia em `backup`, o comando falha e nada muda.

### Atrás de um proxy

O container responde só em HTTP. Para abrir o painel por HTTPS, use um proxy reverso (Caddy, nginx, Traefik) e diga no `.env` em quais cabeçalhos ele informa o protocolo e o host abertos no navegador:

```sh
QG_PROTOCOL_HEADER=x-forwarded-proto
QG_HOST_HEADER=x-forwarded-host
```

Depois, aplique com `docker compose up -d --wait`. Sem `QG_PROTOCOL_HEADER`, o painel considera que o acesso é por HTTP e recusa o login feito pelo endereço HTTPS. `QG_HOST_HEADER` é opcional: só é necessária quando o proxy troca o cabeçalho `Host`.

O Caddy e o Traefik já enviam os dois cabeçalhos. Exemplo com o Caddy no próprio host do Docker (`Caddyfile`):

```text
qg.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

No nginx, envie os cabeçalhos no bloco `location`. Use `$http_host`, que mantém a porta quando ela não é a padrão:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Defina essas variáveis só quando houver um proxy que sempre preencha os cabeçalhos: o painel passa a confiar neles. Com proxies em cadeia, vale o primeiro valor da lista; por isso, o proxy que recebe o navegador precisa sobrescrever os cabeçalhos (como no exemplo do nginx), e não acrescentar valores aos que o cliente enviou. O acesso direto pela porta, sem os cabeçalhos, continua funcionando por HTTP.

## Acesso de administrador

Qualquer pessoa que abre o painel pode ver os serviços. Toda alteração exige uma sessão de admin: entre pelo botão **Entrar**, no canto superior direito, ou em `/login`. Depois de entrar, você volta ao painel em que estava. Com a sessão aberta, aparecem os botões de edição e o botão **Sair**.

**Senha inicial.** O admin é criado na primeira vez que o container `web` sobe:

- se `QG_ADMIN_PASSWORD` estiver definida no `.env` (mínimo de 8 caracteres), essa é a senha;
- se não estiver, o container gera uma senha aleatória e a mostra uma única vez nos logs:

  ```sh
  docker compose logs web | grep "Senha inicial"
  ```

A senha fica no SQLite apenas como hash (scrypt). Depois que o admin existe, `QG_ADMIN_PASSWORD` é ignorada e pode ser removida do `.env`.

**Esqueci a senha.** Gere uma nova senha. O comando também encerra todas as sessões abertas:

```sh
docker compose exec web node packages/core/dist/cli/reset-admin-password.js
```

**Sessões e segurança.** A sessão dura 30 dias e fica num cookie `HttpOnly` e `SameSite=Lax`, que é marcado como `Secure` quando o painel é aberto por HTTPS ([atrás de um proxy](#atrás-de-um-proxy)). A sessão vale para o host em que você entrou, em qualquer porta, e é separada entre HTTP e HTTPS: entrar por `http://localhost:3000` não abre a sessão em `http://192.168.0.10:3000`. Como proteção contra CSRF, toda escrita precisa trazer um `Origin` igual ao endereço em que o painel foi aberto (esquema, host e porta); escritas vindas de outro site, ou sem `Origin`, são recusadas. Depois de 5 senhas erradas seguidas (com menos de 15 minutos entre uma e outra), o mesmo cliente fica bloqueado por 15 minutos contados da última tentativa errada. Atrás de um proxy, todos os acessos contam como um único cliente.

## Serviços

Cada serviço é um atalho na grade do painel. Com a sessão de admin aberta, use o botão **＋** (Adicionar serviço) na barra superior ou, com o painel vazio, o botão do estado vazio:

- **Nome do serviço:** até 60 caracteres;
- **URL local:** endereço `http://` ou `https://`, por exemplo `http://192.168.1.50:8096`. URLs sem esquema, com outro esquema ou com usuário e senha são recusadas com uma mensagem no formulário.
- **Ícone** (opcional): escolha no catálogo embutido. Sem escolha, o cartão usa o ícone padrão.

O serviço entra no fim da grade e fica salvo no volume `sqlite`. O modal fecha com **Esc**, com **Cancelar** ou com o **×**, e o foco volta ao botão que o abriu. Se a sessão expirar antes de salvar, o que foi digitado fica guardado na aba e o modal reabre preenchido depois de entrar de novo.

Para **editar**, use o botão de lápis no cartão: o mesmo modal abre preenchido, com a mesma validação. Para **remover**, abra a edição e clique em **Remover serviço**; uma confirmação aparece antes de tirar o cartão da grade. Ela mostra o nome atual do serviço, mesmo que ele tenha acabado de mudar em outra aba, e avisa se ele já tiver sido removido; sem resposta do servidor, mostra o último nome conhecido.

**Edição em mais de uma aba.** Se o serviço foi alterado em outra aba ou dispositivo depois que o modal abriu, salvar não sobrescreve essa alteração: o modal avisa do conflito, mostra o que está salvo e difere do formulário, e a grade é atualizada. Escolha **Usar dados atuais** para recomeçar a partir do que está salvo, **Salvar mesmo assim** para gravar o formulário, ou **Cancelar**.

### Ícones

O cartão mostra o ícone escolhido ao lado do nome. O catálogo de ícones é um conjunto próprio de desenhos em SVG (`apps/web/src/lib/icons.ts`), sob a mesma licença do projeto, para não depender de logotipos de terceiros nem de rede. As chaves aceitas ficam em `packages/core/src/icons.ts`; uma chave removida do catálogo volta ao ícone padrão.

## Painéis

Cada painel tem os próprios serviços, layout e histórico, e uma rota própria que pode ser favoritada: `/painel/<id>`, por exemplo `/painel/2`. O endereço `/` abre o primeiro painel. O seletor com o nome do painel (**Homelab ▾**), na barra superior, lista todos os painéis; qualquer visitante pode trocar de painel.

Com a sessão de admin aberta:

- **＋ Novo painel** cria um painel vazio com o nome informado (até 40 caracteres) e abre a rota dele;
- **Editar painel** (lápis) também renomeia o painel atual;
- **Remover painel**, no mesmo modal, pede confirmação e apaga o painel com os serviços dele e o histórico das checagens. O último painel não pode ser removido.

Um serviço pertence a um único painel: as ações de serviço de um painel não alteram serviços de outro.

## Layout da grade

Com a sessão de admin aberta, o botão de lápis na barra superior (**Editar painel**) abre o modal para ajustar o nome e a grade:

- **Nome do painel:** até 40 caracteres;
- **Colunas:** de 1 a 4 (padrão: 3). É o máximo em telas largas: em telas estreitas a grade continua usando menos colunas, até uma no celular, para os cartões não ficarem espremidos;
- **Densidade:** **Confortável** (padrão) ou **Compacta**, com cartões e espaços menores.

A grade mostra a prévia enquanto você escolhe. **Salvar painel** grava o nome e as preferências do painel no SQLite; **Cancelar**, o **×**, **Esc** ou um clique fora do modal descartam as mudanças.

Se o servidor não responder em 15 s, o modal cancela o envio, libera os campos e avisa que o painel pode ter sido salvo ou não: dá para salvar de novo ou cancelar, e a página recarrega o layout gravado em segundo plano.

## Configurações: tema, formato dos cartões e widgets

Com a sessão de admin aberta, o botão de engrenagem (**Configurações**) abre o modal de aparência e widgets. O tema vale para a aplicação toda; o formato dos cartões e os widgets são do painel atual:

- **Tema:** **Estação** (padrão, claro e azul), **Obsidiana** (escuro e lilás), **Maré** (escuro e verde-água) ou **Âmbar** (claro e terroso). Trocar o tema em qualquer painel muda todos os painéis, o login e as páginas de erro, incluindo a marca QG Terminal da barra e o ícone da aba, que usam a variante do tema;
- **Formato dos cartões:** **Retangulares** (padrão) ou **Quadrados**. Os quadrados ocupam quantas colunas couberem na largura e mostram nome e endereço em uma linha cada (cortados com reticências; o texto inteiro aparece ao passar o mouse); a opção **Colunas** do Editar painel vale para os retangulares.
- **Conteúdo dos widgets:** **Saúde da rede** (padrão) ou **Relógio e clima**, o bloco de widgets do painel. Com **Relógio e clima**, aparecem a **Posição dos widgets** (veja abaixo) e os campos **Fuso horário** (lista de fusos IANA, padrão `America/Sao_Paulo`) e **Cidade do clima** (padrão São Paulo). Ao voltar para Saúde da rede, o fuso e a cidade ficam guardados.

O painel mostra a prévia enquanto você escolhe; **Salvar configurações** grava as escolhas no SQLite, e **Cancelar**, **×** ou **Esc** descartam. O servidor já entrega cada página com o tema da aplicação (sem piscar no tema padrão), e outras abas abertas passam ao tema novo na próxima atualização do painel (até 10 s). Ao atualizar de uma versão com tema por painel, a aplicação fica com o tema do primeiro painel.

Os temas só redefinem as cores dos tokens em `apps/web/src/lib/styles/theme.css`, com os valores das telas do design. Um teste (`theme.test.ts`) confere o contraste de cada tema: pelo menos 4,5:1 para texto e 3:1 para ícones, barras e foco.

## Status ao vivo

O worker checa em segundo plano os serviços com **Verificar disponibilidade** ligado (opção do modal, ligada por padrão) e o painel atualiza os cartões a cada 10 segundos, sem recarregar a página. Cada cartão mostra um destes status, sempre em texto:

| Status | Quando |
| --- | --- |
| **Online · 12 ms** | O serviço respondeu com HTTP abaixo de 500 (inclusive 401 e 404), com a latência até a resposta |
| **Offline** | Erro de conexão, timeout, HTTP 5xx (com a latência da resposta), certificado inválido ou endereço bloqueado |
| **Pendente** | Ainda não houve checagem (serviço novo ou com URL alterada) |
| **Desativado** | A verificação de disponibilidade está desligada |
| **Desatualizado** | A última checagem tem mais de 3 intervalos mais o timeout (100 s no padrão); o worker pode estar parado |

**Configuração** (variáveis do `.env`, lidas pelo worker):

| Variável | Padrão | Significado |
| --- | --- | --- |
| `QG_CHECK_INTERVAL` | `30` | Segundos entre o fim de uma checagem e a próxima, por serviço (5 a 3600) |
| `QG_CHECK_TIMEOUT` | `10` | Segundos até desistir de uma checagem (1 a 60, no máximo o intervalo) |
| `QG_CHECK_CONCURRENCY` | `5` | Checagens simultâneas (1 a 50) |

**Regras de rede das checagens:**

- só `http://` e `https://`, com no máximo 5 redirecionamentos, todos também http/https;
- TLS verificado por padrão. Para certificados autoassinados, marque **Ignorar erros de certificado** no modal do serviço;
- endereços de metadados de nuvem (`169.254.169.254`, `fd00:ec2::254` e outros, inclusive escritos como IPv4 embutido em IPv6) são bloqueados. A regra vale para o IP efetivamente usado em cada conexão, inclusive depois de redirecionamentos e de nomes que resolvem para esses endereços;
- loopback e rede local continuam permitidos.

Editar a URL, ligar o monitoramento ou mudar a opção de certificado apaga o último resultado e o cartão fica **Pendente** até a próxima checagem; desligar o monitoramento deixa o cartão **Desativado**. Nos dois casos, respostas de checagens que ainda estavam em andamento são descartadas.

**Serviços no próprio host do Docker.** Dentro do container, `localhost` é o próprio worker. Para checar serviços publicados só no `localhost` do host, rode o worker com a rede do host, num `compose.override.yaml`:

```yaml
services:
  worker:
    network_mode: host
```

## Saúde da rede

Acima da grade, a faixa **Saúde da rede** resume os mesmos cartões e atualiza junto com eles:

- **Online** e **Offline** contam só resultados recentes. Serviços **Pendentes**, **Desativados** e **Desatualizados** não entram nesses dois números e aparecem à parte, na linha "Fora da contagem";
- **Cadastrados** é o total de serviços do painel;
- "Última verificação às HH:MM" é o horário da checagem mais recente, no fuso do navegador (com a data, se não for de hoje).

O gráfico **Disponibilidade nas últimas 24 h**, ao lado dos contadores, cobre exatamente as últimas 24 horas até agora, em intervalos de 30 minutos alinhados a `:00` e `:30` (em UTC, o que coincide com o horário local na maioria dos fusos). Por isso o primeiro e o último intervalos costumam ser parciais (48 ou 49 no total), e a largura de cada barra acompanha a duração do intervalo. A altura de cada barra é a porcentagem das checagens concluídas no intervalo que tiveram resultado online, somando todos os serviços do painel; barras abaixo de 100% mudam de cor, e passar o mouse mostra o horário, a porcentagem e o número de checagens. Intervalos sem checagens (por exemplo, com o worker parado) ficam vazios, como lacuna: não contam como 0% nem como 100%. O número ao lado do título é a disponibilidade das 24 horas inteiras, e **Detalhes por intervalo**, abaixo do gráfico, lista cada intervalo em uma tabela (acessível pelo teclado e por leitores de tela). O eixo mostra 00:00, 06:00, 12:00 e 18:00 na posição real de cada horário, no fuso do navegador.

**Histórico.** O worker grava uma amostra por checagem concluída na tabela `check_samples` e, ao iniciar e depois a cada hora, apaga as amostras com mais de 7 dias. Remover um serviço apaga também o histórico dele.

A faixa só aparece quando o painel tem serviços.

## Relógio e clima

Com **Relógio e clima** escolhido em Configurações, o bloco de widgets mostra:

- **Hora local:** hora (HH:MM) e data por extenso em pt-BR, no fuso configurado no painel (e não no fuso do navegador). O relógio roda no navegador e não depende de rede.
- **Clima em <cidade>:** temperatura, condição (códigos WMO traduzidos), máxima e mínima do dia, vento (km/h) e umidade, do [Open-Meteo](https://open-meteo.com/), sem chave de API. A cidade é procurada pelo nome no geocoding do Open-Meteo; para cidades com o mesmo nome, use `Cidade, Estado` ou `Cidade, País` (por exemplo, `Valinhos, São Paulo`).

**Posição dos widgets.** Em Configurações, escolha onde o bloco Relógio e clima aparece, por painel: **Topo** (padrão, uma faixa acima da grade), **Esquerda** ou **Direita** (uma coluna estreita ao lado da grade, com cartões retangulares ou quadrados). Em telas com menos de 960 px, o bloco fica sempre acima da grade. A escolha é gravada no SQLite junto com as outras configurações; ao voltar para Saúde da rede, que fica sempre no topo, a posição fica guardada.

Quem consulta o Open-Meteo é o servidor (`GET /api/weather?dashboard=<id>`), com cache em memória: a cidade encontrada fica guardada por um dia, a previsão por 15 minutos e uma falha por 1 minuto. Buscas simultâneas da mesma cidade são compartilhadas. O navegador busca o clima depois de abrir o painel e atualiza a cada 10 minutos. Por isso, **sem internet o painel abre normalmente, o relógio funciona e o clima mostra um aviso discreto** ("Clima indisponível no momento" ou "Cidade não encontrada"), tentando de novo a cada 2 minutos. O container `web` precisa de acesso de saída a `geocoding-api.open-meteo.com` e `api.open-meteo.com` para o clima funcionar.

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

## Testes

Os testes unitários usam [Vitest](https://vitest.dev/) e rodam com Node.js 24, sem Docker:

```sh
npm test
```

O comando compila o `@qg/core` e roda os testes de cada workspace (`packages/core`, `apps/worker` e `apps/web`). Os arquivos de teste ficam ao lado do código, com o sufixo `.test.ts`. Para rodar só um workspace, use por exemplo `npm test -w @qg/core`. O worker e o web importam o `@qg/core` compilado, então rode `npm run build -w @qg/core` antes de testá-los isoladamente. Em modo de observação, use `npx vitest` dentro da pasta do workspace.

O smoke test valida a stack do Compose de pé, incluindo o ícone, os cartões, o login e o cadastro de serviços (defina `QG_ADMIN_PASSWORD` com a senha do admin para testar a parte que exige login):

```sh
docker compose -f compose.yaml -f compose.build.yaml up --build --wait
node scripts/smoke.mjs
```

O smoke usa `http://localhost:<QG_PORT>` (porta 3000 por padrão) e repete o login e a escrita por `127.0.0.1`. Para testar outro endereço, defina `QG_URL`. Com `QG_PROTOCOL_HEADER` e `QG_HOST_HEADER` definidas na stack e no smoke, ele também simula o acesso atrás de um proxy HTTPS.

## Estrutura

```text
apps/
  web/                  Aplicação SvelteKit e rotas HTTP (`server/` é a entrada do container)
  worker/               Processo Node.js para as checagens
packages/
  core/
    src/                Acesso ao SQLite e código compartilhado
    migrations/         Migrações SQL versionadas
scripts/                Smoke test da stack do Compose
.github/workflows/      Validação e publicação das imagens
Dockerfile              Estágios de build e imagens web e worker
compose.yaml            Instalação por imagens publicadas
compose.build.yaml      Sobrescrita para compilar a partir do código local
```

O endereço `/` abre o primeiro painel (**Homelab** numa instalação nova) no tema **Estação**, com os serviços cadastrados no SQLite. Os botões **Novo painel**, **Editar painel**, **Adicionar serviço** e **Configurações** só aparecem para o admin.

As cores, a tipografia, os espaçamentos principais e os raios do tema ficam como variáveis CSS em `apps/web/src/lib/styles/theme.css`. Os componentes usam esses tokens para tudo o que muda entre temas, então um novo tema começa redefinindo os valores em outro seletor `[data-theme]`.

## Prévia do repositório

A marca no painel, no login e no ícone da aba usa a variante do tema da aplicação; o README e a prévia social usam **Estação**. A pasta [`apps/web/static/icons`](apps/web/static/icons) reúne os ícones QG Terminal de Estação, Obsidiana, Maré e Âmbar, todos em 23, 32, 36, 72, 192 e 512 px.

A imagem [`qg-console-social-preview.png`](.github/qg-console-social-preview.png) está pronta para a prévia dos links do repositório. Para publicá-la, faça o upload nas configurações do repositório em **Settings → Social preview → Edit → Upload an image…**. [Documentação do GitHub sobre a prévia social](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/customizing-your-repositorys-social-media-preview).

## CI/CD e imagens

O GitHub Actions valida os tipos, roda os testes unitários e sobe a stack com Compose em pull requests, pushes em `develop` e `main` e tags `v*`. Tudo isso roda em dois runners nativos, um `amd64` e um `arm64`. O smoke test (`scripts/smoke.mjs`) confirma que `/healthz` e o painel respondem e, com `QG_ADMIN_PASSWORD` definida, faz login, cadastra, edita e remove serviços de teste e espera o worker marcar os status ao vivo (online, offline, metadados bloqueados e desativado). Quando as duas arquiteturas passam na validação de um push, o workflow publica:

| Imagem | Plataformas |
| --- | --- |
| `ghcr.io/gabrielnatucci/qg-console-web` | `linux/amd64`, `linux/arm64` |
| `ghcr.io/gabrielnatucci/qg-console-worker` | `linux/amd64`, `linux/arm64` |

As imagens publicadas são compiladas de novo a partir do mesmo commit, com QEMU para `arm64`. O smoke roda nas imagens compiladas em cada runner, não nas publicadas.

Cada build publicado recebe uma tag `sha-<commit>` e a tag da branch ou da versão. A tag `latest`, usada pelo Compose por padrão, acompanha `main`. Para instalar um build de `develop` ou uma versão específica, defina `QG_IMAGE_TAG=develop` ou, por exemplo, `QG_IMAGE_TAG=v0.1.0`.

Depois da primeira publicação, altere a visibilidade de **ambos** os pacotes para **Public** nas configurações do GHCR para permitir downloads sem login. Em um fork, defina `QG_IMAGE_PREFIX=ghcr.io/<dono>/<repo>` em minúsculas. Consulte a [documentação do GitHub sobre publicação de imagens](https://docs.github.com/en/actions/tutorials/publish-packages/publish-docker-images).
