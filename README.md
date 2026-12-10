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
