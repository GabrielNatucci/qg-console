# AGENTS.md

Regras para agentes de IA (Claude, Codex e outros) que trabalham neste repositório. Leia o `README.md` para a arquitetura e a stack.

## Projeto em uma linha

QG Console: painel self-hosted para serviços da rede local. Monorepo npm com `apps/web` (SvelteKit), `apps/worker` (Node.js) e `packages/core` (SQLite + migrações), empacotado em Docker Compose.

## Comandos

```sh
npm ci                     # instalar dependências (Node.js 24)
npm run check              # validação de tipos
npm run build              # build de core, worker e web
docker compose -f compose.yaml -f compose.build.yaml up --build --wait   # app em http://localhost:3000
node scripts/smoke.mjs     # smoke test contra a stack de pé
docker compose -f compose.yaml -f compose.build.yaml down --volumes      # derrubar
```

Se a porta 3000 estiver ocupada (por exemplo, outra worktree), use `QG_PORT=<porta>` e `QG_ORIGIN=http://localhost:<porta>`.

## Branches

- `main`: versão estável. Só recebe código vindo de `develop`, e quem faz essa promoção é o dono do projeto.
- `develop`: branch de integração. Todo PR de feature aponta para ela.
- Branch de trabalho: criada a partir de `develop` atualizada, com o nome `feat/<issue>-<slug>` (ou `fix/...`, `chore/...`, `docs/...`). Exemplo: `feat/2-painel-mockado`.
- Toda branch de trabalho nasce **vinculada à issue**. Crie-a com `gh issue develop`, nunca com `git checkout -b` ou `git branch`:

  ```sh
  # Exemplo para a issue 4; troque o número e o slug.
  gh issue develop 4 --base develop --name feat/4-login-admin --checkout
  ```

  O vínculo aparece em **Development** na issue, e o PR aberto a partir dessa branch fica ligado à issue automaticamente. É isso que permite ao quadro mover a issue sozinho. Se a issue depende de uma branch ainda não mergeada, use essa branch como `--base` (ela precisa existir no GitHub). Confira o vínculo com `gh issue develop --list 4` (com o número da issue).
- Nunca faça push direto em `develop` ou `main`, nunca faça merge do próprio PR e nunca promova `develop` para `main`. A única exceção é quando o dono pedir isso explicitamente.

## Fluxo para cada feature

Quando o dono pedir uma feature (ou uma issue):

1. **Começar.** Localize a issue correspondente. Se não houver uma, crie seguindo o formato das existentes (Objetivo, Escopo, Critérios de aceite, Fora do escopo). Mova a issue para **In Progress** no quadro e crie a branch vinculada à issue com `gh issue develop` (veja [Branches](#branches)).
2. **Implementar.** Atenda a todos os critérios de aceite da issue. Escreva ou ajuste os testes, atualize o `scripts/smoke.mjs` e o README quando o comportamento mudar. Antes de seguir, rode `npm run check`, `npm run build`, os testes (`npm test`, quando existir) e a stack do Compose com o smoke.
3. **Revisar com outro modelo.** Quando estiver confiante na implementação, delegue a revisão com `delegate_task` para o provider `codex`, modelo `gpt-6.2-sol`, `reasoningEffort: "high"`. Na instrução para o revisor:
   - informe a issue, a branch e o diff (`git diff develop...HEAD`);
   - peça uma revisão do código e um teste manual dos critérios de aceite com o **navegador interno do T3 Code** (ferramentas `preview_*`), com a stack do Compose de pé, incluindo a largura de celular (~375 px) quando houver interface;
   - peça uma lista de bugs com passos de reprodução, sem que o revisor altere o código.
4. **Corrigir e repetir.** Corrija os bugs encontrados e abra uma **nova** `delegate_task` de revisão (mesmo modelo e esforço) com o que mudou e as objeções às falhas que você considerar inválidas. Repita até que você e o revisor não tenham mais bugs bloqueantes. Se uma divergência não for resolvida em três rodadas, descreva-a no PR para o dono decidir.
5. **Abrir o PR.** Faça push da branch e abra o PR para `develop`:
   - título no mesmo estilo das issues;
   - corpo com resumo, como testar, o que o revisor validou (rodadas e bugs corrigidos) e as pendências conhecidas;
   - referencie a issue com `Refs #<n>`. Como `develop` não é a branch padrão, `Closes #<n>` não fecha a issue no merge.
   - Mova a issue para **Code Review**. É nessa etapa que o dono revisa.
6. **Depois do merge.** Quando o dono fizer o merge em `develop`, a issue vai para **Available for Testing**. O dono testa (**Testing**) e, quando `develop` for promovida para `main`, a issue vai para **Done** e é fechada.

Se o dono pedir mudanças no PR, faça os ajustes na mesma branch e volte para o passo 3 se a mudança não for trivial.

## Quadro de issues

As issues ficam no projeto **QG Console** (`https://github.com/users/GabrielNatucci/projects/4`). O quadro precisa refletir o estado real a todo momento. Com as branches vinculadas às issues, as automações do projeto movem parte dos status sozinhas; confira o quadro a cada mudança de etapa e corrija o status que não tiver se movido, sem esperar pedido.

| Status | Quando |
| --- | --- |
| Todo | Ainda não iniciada |
| In Progress | Branch criada, implementação ou revisão em andamento |
| Code Review | PR aberto para `develop`, aguardando o dono |
| Available for Testing | PR mergeado em `develop` |
| Testing | O dono está testando |
| Done | Em `main`; a issue é fechada |

Comandos para mover uma issue (`<n>` é o número da issue):

```sh
ITEM=$(gh project item-list 4 --owner GabrielNatucci --limit 200 --format json \
  --jq '.items[] | select(.content.number==<n>) | .id')
gh project item-edit --project-id PVT_kwHOBbAejM4BvZCc --id "$ITEM" \
  --field-id PVTSSF_lAHOBbAejM4BvZCczhtZba4 --single-select-option-id <opção>
```

| Status | `--single-select-option-id` |
| --- | --- |
| Todo | `8fd42c40` |
| In Progress | `3d634f48` |
| Code Review | `37b91900` |
| Available for Testing | `ad7562db` |
| Testing | `7f7897c3` |
| Done | `b0c8f027` |

No início de cada tarefa, confira os PRs mergeados em `develop` e em `main` desde a última atualização e corrija os status que estiverem atrasados. Ao descobrir trabalho fora do escopo, crie uma nova issue (adicionada automaticamente ao quadro) em vez de ampliar o PR.

## Convenções

- Issues, PRs, README e textos da interface em português. Código, identificadores e mensagens de commit em inglês, no imperativo (`Add service form`).
- Não adicione trailer `Co-Authored-By` do Claude nos commits.
- Não faça commit de `.env` nem de segredos.
- Migrações SQL são versionadas em `packages/core/migrations/` e nunca são editadas depois de mergeadas. Toda mudança de schema vira uma nova migração.
- Mantenha o CI (`.github/workflows/containers.yml`) passando. Se uma feature muda o que a página exibe, atualize o smoke no mesmo PR.
- A interface deve funcionar em ~375 px sem rolagem horizontal, e o status nunca deve depender só da cor.
