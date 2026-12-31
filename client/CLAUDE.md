# CLAUDE.md

Este arquivo orienta o Claude Code no `client/`, o frontend do webBudget: Vue 3 com `<script setup>` e TypeScript 6.0, Vite 8, Vue Router 5, Pinia 4, vue-i18n 11, axios, shadcn-vue (Reka UI e Tailwind 4), vee-validate com Zod, Vitest 5, ESLint 10, oxlint e Prettier, sobre Node 24 e pnpm 12. O alias `@` aponta para `src/`. As regras do repositório inteiro (issues, branches, PRs, idioma, comentários no código, rodada de design, como ativar o Node e o pnpm nesta máquina e a proibição de subir os servidores de desenvolvimento do usuário) estão no `CLAUDE.md` da raiz e valem aqui também.

Este arquivo guarda regras, não a descrição das telas: colunas, rótulos e o comportamento de uma tela específica ficam na issue que a especificou, no código e nos testes. Ao mexer numa tela, não acrescente a descrição dela aqui.

## Comandos

Rode tudo a partir de `client/`:

```bash
pnpm install         # o CI usa --frozen-lockfile
pnpm dev             # Vite em http://localhost:8086, com proxy de /private para http://localhost:8085
pnpm build           # type-check e build-only em paralelo
pnpm type-check      # vue-tsc --build (app, node e vitest)
pnpm test            # Vitest em modo watch num terminal interativo: não termina sozinho
pnpm test:run        # Vitest numa passada só
pnpm test:coverage   # Vitest numa passada só com cobertura v8, grava client/coverage/ e confere o piso
pnpm lint            # oxlint . --fix, depois eslint . --fix --cache
pnpm format          # prettier --write em src/ inteiro (veja a regra do Prettier abaixo)
```

A porta 8086 é fixa (`strictPort`): ocupada, o `pnpm dev` falha. Ela é do servidor de desenvolvimento do usuário; para verificar algo, suba um Vite descartável com `pnpm dev --port <outra>` e pare-o depois (regra da raiz). O proxy de `/private` continua apontando para a 8085, e com o server parado as chamadas a `/private` respondem 502.

O `pnpm test` só fica em modo watch quando o terminal é interativo (TTY). Em scripts, no CI e nas verificações do Claude use `pnpm test:run` ou `pnpm test:coverage`, que nunca ficam esperando.

**A imagem do client** sai do `client/Dockerfile` e é construída a partir de `client/` com `docker build -t webbudget/client:teste --build-arg VITE_APP_VERSION=v4.0.0-teste .`. O nginx dela (`nginx.conf.template`, com `BACKEND_HOST` e `BACKEND_PORT`) manda um `Content-Security-Policy` sem origens externas (as fontes são locais). Uma tela que carregue algo de fora (fonte, imagem, script) precisa ampliar essa política no mesmo PR. A imagem escuta em http na porta 80: o HTTPS é de um proxy na frente.

O CI (job `test-client` de `.github/workflows/ci.yml`) roda `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm build` e `pnpm test:coverage`, nessa ordem. Rode os três últimos antes de abrir um PR que mexe no `client/`, mesmo quando só os testes mudaram. O CI não confere o Prettier, e o ESLint usa o `eslint-config-prettier`, então o `pnpm lint` também não reclama de formatação.

**O Prettier roda só nos arquivos que você tocou.** Formate o que mudou com `pnpm exec prettier --write <arquivos>`, nunca com `pnpm format` nem com `prettier --write src/` num PR, que espalha pelo diff mudanças em arquivos que o PR não tem motivo para tocar. Se um arquivo tocado já estava fora do padrão no `HEAD`, formate só os seus próprios trechos. O estilo vem do `.prettierrc.json`: sem ponto e vírgula, aspas simples e 100 colunas.

O `tsconfig.app.json` acrescenta `noUncheckedIndexedAccess`, `noUnusedLocals` e `noUnusedParameters` ao `strict`, então um import ou uma variável sem uso quebra o `pnpm build` e o `pnpm type-check`. Os testes são checados pelo `tsconfig.vitest.json`.

**O TypeScript fica na linha 6.0** (`~6.0.0` no `package.json`). O TS 7 deixou de exportar `typescript/lib/tsc`, o que derruba o `vue-tsc` 3, e o typescript-eslint se recusa a carregar com ele. Nenhum `tsconfig` tem `baseUrl`: o TS 6 rejeita a opção com o erro TS5101, e o alias `@/*` não precisa dela.

## Testes

**Arquivos de teste terminam em `.test.ts`, nunca em `.spec.ts`.** O `vite.config.ts` fixa `test.include` em `src/**/*.test.ts`, então um arquivo com outro sufixo nunca roda, e ninguém percebe. Os testes ficam **ao lado** do código que cobrem; não existem diretórios `__tests__/`.

O `src/test/setup.ts` desmonta os componentes sozinho, fixa o idioma em `pt-BR` e, do `localStorage`, só limpa a chave `webbudget.language`. Os `globals` do Vitest estão desligados: importe `describe`, `it`, `expect` e `vi` de `'vitest'` em cada arquivo. Os helpers de montagem são o `createTestPlugins()` e o `mountInSidebar()` (o menu lateral e a barra superior exigem o `SidebarProvider`), em `src/test/mounting.ts`. Menus e diálogos do Reka UI vão para o `document.body`: monte com `attachTo: document.body` e procure o conteúdo lá, e abra menus com `keydown` Enter, porque o `pointerdown` não abre no jsdom.

O Pinia tem uma regra que decide sozinha:

| O teste | Usa |
|---|---|
| monta um componente | `createTestingPinia()` do `@pinia/testing`, passado em `global.plugins` |
| exercita um store ou um composable direto | `setActivePinia(createPinia())` no `beforeEach` |

O `createTestingPinia()` troca todas as ações por spies. Passe `{ stubActions: false }` só quando o comportamento testado *é* a ação de verdade rodando. Os testes de store mockam o módulo da API com `vi.mock('@/api/<recurso>')`, como em `src/stores/auth.test.ts`. Duas armadilhas: sob o `createTestingPinia`, `hasRole` do `auth` também vira spy, então um teste que depende de role precisa de `vi.mocked(auth.hasRole).mockImplementation(...)`, senão toda seção some; e o store `auth` importa o router, então o `auth.test.ts` mocka `@/router` com `vi.mock`.

Confira o que aparece na tela, os eventos emitidos e as interações do usuário, nunca o `wrapper.vm` do componente testado nem métodos privados. Emitir o evento de um filho do Reka UI com `getComponent(X).vm.$emit(...)` é aceito quando o jsdom não reproduz a interação. Nada de teste só de snapshot.

**Testes de tela** montam a view com o `mountView` de `src/test/crud.ts` (`createTestingPinia({ stubActions: false })`) e o módulo `@/api/<recurso>` mockado. A confirmação (remover, sair sem salvar) se resolve com `useConfirmDialog().accept()` ou `.cancel()`, sem montar o `ConfirmDialog`. O vee-validate valida de forma assíncrona: depois de um `submit`, use o `settle()` (de `src/test/crud.ts` ou `src/test/settle.ts`) em vez de um único `flushPromises()`. Procure os helpers em `src/test/crud.ts` e `src/test/combobox.ts` antes de escrever um.

A cobertura é **imposta**: `coverage.thresholds` no `vite.config.ts` define o piso de statements, lines, functions e branches, hoje **90% nos quatro**, e o CI roda `pnpm test:coverage`. Ficam fora do conjunto medido os arquivos de teste, `src/test/**`, `src/main.ts`, `src/types.ts`, `src/api/**` e `src/components/ui/**`. Um teste confere um comportamento que a pessoa ou outra parte do código percebe; não se escreve teste só para cobrir uma linha ou um ramo.

**O Vitest não confere tipos.** Um teste verde com fixture desatualizada só quebra no `pnpm type-check` (que o `pnpm build` inclui). Ao acrescentar um campo a um tipo ou payload compartilhado, rode `pnpm type-check` na hora e complete as fixtures dos testes que montam esse tipo à mão (o erro é `TS2739`/`TS2741`). Mocks levam parâmetro de tipo: `vi.fn<() => void>()`.

**O lint dos testes** reprova `vi.fn()` sem parâmetro de tipo, teste sem `expect`, `expect` dentro de `if` e título repetido num `describe`. O `pnpm lint` roda o oxlint primeiro, então o primeiro erro é sempre dele.

**Timeout de 5000 ms.** O `src/router/index.test.ts` ("loads every lazy view") e os testes de fluxo de login (`views/auth/LoginViewFlow.test.ts`) estouram o timeout padrão quando a máquina está ocupada com outro build ou outra sessão. Antes de mexer no código, rode o arquivo sozinho com `pnpm test:run <arquivo>`; se ainda estourar, passe o timeout como último argumento do `it`, nunca ligando o `testTimeout` global.

## Convenções de código

**Nada de nomes abreviados.** Use nomes completos e descritivos para variáveis, props, iteradores de laço e variáveis locais de composables. Os módulos de `src/api/` ainda têm `.then((r) => r.data)`; código novo escreve `response`.

| Evite | Use |
|---|---|
| `w in wallets` | `wallet in wallets` |
| `cc`, `fp` | `costCenter`, `financialPeriod` |
| `qty`, `pct`, `amt` | `quantity`, `percentage`, `amount` |
| `res`, `err`, `e` | `response`, `error` |

**Código não leva comentários.** É a regra da raiz e vale aqui: se algo precisa de comentário, renomeie ou reestruture. A única exceção é um porquê não óbvio que o código não consegue expressar, como o contorno de um bug de dependência.

Componentes usam `<script setup lang="ts">`, na ordem `<script>`, `<template>`, `<style>`. Stores são escritos no estilo de composição do Pinia (`defineStore('nome', () => { ... })`). Um composable reutilizável vai em `src/composables/`; uma função pura sem estado reativo vai em `src/utils/`.

## Arquitetura

O client fala só com o server do monorepo, pela mesma origem (em desenvolvimento, pelo proxy do Vite). Não há CORS, URL de API por variável de ambiente nem token no client.

### API (`src/api/`)

**O `src/api/` é a única camada que usa o axios.** Stores, composables e componentes chamam as funções de um módulo daqui e nunca importam o axios nem o `apiClient` direto, com um arquivo por recurso do server.

O `apiClient` usa `baseURL: '/private/v1'` (sempre na mesma origem, nunca com host) e converte toda falha num `ApiError` (cancelamentos e erros que não vêm do axios passam sem conversão). Ele não mostra nada na tela: o toast padrão vem do `plugins/apiErrorHandler.ts` (veja [Notificações e confirmações](#notificações-e-confirmações)), e uma chamada que trata o erro por conta própria passa `silent: true`. O `client.ts` não importa o store nem o router, porque o `api/auth` importa o `client` e o store importa o `api/auth`: tudo o que navega ou mexe na sessão fica no `apiErrorHandler`.

O que não se lê no código:

- `login` e `linkGoogle` (de `auth.ts`) devolvem um `LoginOutcome`, e o **código HTTP** decide: 200 é a sessão e 202 é `needs_enrollment` ou `needs_totp`, porque o corpo de uma sessão também tem um `status`.
- O `findAll` de `users.ts` traduz as abas de aprovação para o parâmetro `userStatus` do server, porque o `status` dele é o filtro de ativo e inativo.
- Os módulos de cadastro têm a forma de `CrudApi`.
- **Uma lista que alimenta opções ou totais usa o `findAllPages`** (`src/api/allPages.ts`) quando pode passar de 100 itens, para não perder o que sobra; períodos, carteiras e cartões continuam numa página só de 100.
- **O server omite os campos nulos** (o `JacksonConfiguration` usa `NON_NULL`; só alguns campos forçam `JsonInclude.ALWAYS`): um campo opcional sem valor chega ausente, `undefined`, e não `null`. Confira com `== null`, nunca com `=== null`.

### Tipos (`src/types.ts`)

Os formatos da API ficam todos em `src/types.ts`, com os nomes da v4: `<Entidade>CreateForm` e `<Entidade>UpdateForm` para o que vai, `<Entidade>View` e `<Entidade>ListView` para o que volta.

### Stores (`src/stores/`)

Há um store por assunto. Um store novo de CRUD usa o `useCrudResource` em vez de reescrever essa mecânica.

- **Carregamento sob demanda:** cada store é carregado pela view ou pelo componente que precisa dele, no `onMounted`. Cargas em paralelo numa mesma tela usam `Promise.all`.
- **Atualização pessimista:** toda mutação espera a resposta da API antes de mudar o estado do store. Não há atualização otimista nem rollback.
- **Ações devolvem promessas e propagam o `ApiError`.** Não há os callbacks `onSuccess`/`onError` da v4: quem chama usa `await` e `try`/`catch`.
- **Vale a última:** todo carregamento ou escrita de estado passa pelo `usePending` (`composables/usePending.ts`): `latest()` para a carga (só o pedido mais recente grava, e o ultrapassado recebe o resultado dele), `write` para a mutação e `discard()` no `reset()`, que invalida o que está em voo. Uma carga fora de store (saldo, opções de um diálogo) usa o `latestOnly()`. Quem encadeia cargas confere que o registro devolvido é o que pediu. Código novo não escreve contador nem `track` à mão.
- **`reset()` no fim da sessão:** todo store que guarda dado do usuário tem um `reset()`, e o `stores/resetUserStores.ts` chama todos eles, em toda saída de sessão e no `login()`: nenhum usuário começa vendo o que o anterior carregou. Um store novo com dado do usuário ganha um `reset()` e uma linha lá.

### Composables e utils

Antes de escrever um utilitário, procure em `src/composables/` e `src/utils/`. Os que têm regra:

- As listas de opções do Financeiro vêm de `useActiveWallets`, `useActiveCards`, `useOpenPeriods` e `useMovementFilterOptions`, todas de endpoints de `/financial`. Reaproveite-os em vez de montar a carga de novo.
- O `utils/apiErrorNotice.ts` (`describeApiError`) traduz um erro em chaves do i18n. Devolve `null` para 401 e 403, tratados por navegação (as exceções são os 403 `invalid-csrf-token` e `demo_mode`, que têm aviso próprio), e cai na mensagem genérica quando o código de erro ou o campo em conflito não tem tradução, para que nenhuma chave crua chegue à tela.
- Datas `yyyy-mm-dd` da API passam por `parseLocalDate` e `formatLocalDate` (`utils/localDate.ts`), nunca pelo UTC.
- Dinheiro formatado fora do `CurrencyDisplay` usa `formatBalance` (com o `−` da regra do sinal, nunca o hífen do `Intl`) ou `formatBare` (sem o "R$", nunca um `.replace` à mão), de `utils/money.ts`.
- Busca em lista no client usa `utils/comboboxSearch.ts`, que ignora maiúsculas e acentos.
- Schemas e telas de senha usam `utils/passwordRules.ts`, que inclui o limite de 72 bytes do server.
- Pagamento e desconto seguem o `utils/paymentAmounts.ts` (um deriva do outro, nunca abaixo de zero). No movimento estimado os dois campos são independentes e o valor do movimento é a soma deles.
- O corte do celular (768px) é o `useCompact()`, nunca um `useMediaQuery` com a largura à mão.
- As opções `{ value, label }` de centro de custo, carteira, cartão, período e registro com nome vêm de `utils/choices.ts`; só um rótulo próprio da tela é montado nela.
- O `cn` é o de `@/lib/utils`.

### Componentes

Os componentes se organizam pelo papel, não pela view que primeiro precisou deles: um componente reutilizável e só de apresentação vai num diretório compartilhado (`listing/`, `common/`, `forms/`), e as peças de um domínio ficam em pasta própria. Os de `listing/`, `common/` e `forms/` mantêm as props e os eventos da v4.

- **`ui/`** tem os primitivos do shadcn-vue ajustados ao Caderno verde (veja [Estilos](#estilos)); fica fora da cobertura, então não escreva testes para eles. **Estão editados à mão:** rodar `shadcn-vue add` sobre um que já existe sobrescreve as variantes do design, então confira o diff e refaça o ajuste. O `combobox/` foi montado à mão sobre o `Combobox` do Reka UI, porque o `shadcn-vue add` dele falha neste projeto.
- `forms/PasswordInput` repassa os atributos ao `<input>`, então vai dentro de um `FormControl`.

**Listas** (`components/listing/`):

- **`ItemsTable`** é a tabela das listas de registros, com cartões no celular. Uma tabela com título usa a prop `title`, que monta o cabeçalho dentro do próprio cartão: nunca um `h2` solto nem um `SectionCard` em volta. Nenhuma coluna pode ter o campo `actions`, que colidiria com o slot de cabeçalho. Paginação só no client usa o `useClientPagination`, e só uma lista curta de tamanho fixo esconde o seletor de linhas (`hide-page-size`).
- **`SearchControls`** é a barra padrão: **toda lista nova o usa**. As abas de situação começam pela mais usada e terminam em Todos/Todas; a busca só dispara com Enter ou com a lupa, nunca a cada tecla; a view passa `dirty` quando um filtro dela sai do padrão e volta os filtros extras no `reset`. **A ação principal ("Criar") não fica aqui:** vai no `PageHeader`. Quem precisa só da busca usa o `SearchField`.
- **`BarFilter`** é o filtro da barra (`''` é "todos"; com `multiple`, `[]` é "todas").
- **Filtros avançados** são o `AdvancedFiltersButton` com o `AdvancedFiltersSheet`, que trabalha numa cópia: só o botão principal aplica. O `useAdvancedFilters` aplica, conta, tira e limpa esses filtros.
- **`ContextSelect`** (slot `context` do `PageHeader`) é todo seletor de período ou ano de uma tela. Não é filtro: não vai para a gaveta, não conta no botão "Filtros avançados" e o Limpar não o muda.
- **Menu "…" da linha:** um menu novo é montado sobre o `RowActionsMenu`, nunca sobre um `DropdownMenu` próprio, com a ação destrutiva no slot `danger`. O de Editar e Excluir é o `ActionButtons`.
- **`ListState`** é **todo vazio de página** (vazio, sem resultado e erro), e **`ListStateCompact`** é todo vazio de dentro de um cartão. Nunca monte um vazio à mão.

**Blocos** (`components/common/`):

- **`ActionDialog`** é a casca de todo diálogo de ação. A largura segue a regra: `width="lg"` quando o diálogo tem dois campos ou mais, um resumo-extrato ou uma lista com valores, e `md` (o padrão) no resto. Ficam fora o `AccountDialog`, o `BatchPaymentDialog` e o `ConfirmDialog`, que é um `AlertDialog` e não fecha ao clicar fora.
- **`StatementSummary`**, com `StatementRow` e `StatementGroup`, é a única aparência para o efeito de uma ação.
- **`PageContainer`** empilha os blocos da página (as listas passam `gap-6`). **Os filhos podem encolher:** todo bloco que agrupa conteúdo de largura variável faz o mesmo (`grid grid-cols-1 … *:min-w-0`), senão a grade cresce até a largura mínima do que tem dentro e empurra a página para o lado; a rolagem horizontal fica só dentro da tabela.
- **`PageHeader`** leva no máximo uma ação primária; as secundárias vão em botão de contorno ou no menu. Só a lista leva descrição; o detalhe mostra o nome e a situação.
- **`SectionCard`** é o único cartão com título: nunca um `Card` com cabeçalho à mão. As exceções são as que o design desenhou sem o cabeçalho com linha: o resumo de subtotais da fatura (título de 15px com as abas ao lado) e os painéis laterais de resumo com rótulo pequeno em caixa alta (o checklist do Encerramento e a conta no formulário de usuário).
- **`SummaryCard`** é o único cartão de resumo: nenhuma tela monta um à mão, e o valor nunca é `md:text-2xl`. No celular é um cartão por linha (`grid grid-cols-1 … md:grid-cols-<N> *:min-w-0`). Com o menu lateral aberto sobram cerca de 700px a 1024px: uma linha de 4 ou mais valores usa `md:grid-cols-2 xl:grid-cols-<N>`, e o valor encolhe pela largura do próprio cartão (`@container`), nunca pela da janela.
- **`CurrencyDisplay`** mostra todo valor em dinheiro, com `tone` para o que nunca é negativo e `:signed="valor < 0"` para o que pode ser (veja a [regra do sinal](#regras-de-tela)).

**Formulário e detalhe** têm a mesma ordem de blocos: Situação (só na edição), depois o que identifica o registro, depois o que depende do tipo e por fim valores e metas.

**Selos:** cada situação tem um selo só, nunca um feito à mão. `StatusBadge` para ativo e inativo (`feminine` segue o gênero do nome da entidade em português; `activeLabel` e `inactiveLabel` trocam o texto), `MovementStatusBadge` para a situação do movimento e do vencimento, `InvoiceStatusBadge` para a fatura, `InvoicePaymentBadge` para o movimento que paga fatura e `EstimatedBadge` para o valor estimado (o espaço vem do contêiner), `MovementTypeBadge` para receita e despesa e `InstallmentBadge` para parcela.

### Layout e rotas

O `App.vue` monta uma vez só o `Toaster`, o `ConfirmDialog` e o `AccountDialog`; não monte outro.

As seções do menu ficam num registro só, `components/layout/sections.ts`, lido pela barra superior, pelos menus e pelas capas dos módulos. **Um ícone só por item no menu inteiro:** um item novo escolhe um ícone que ainda não está lá. Toda tela privada tem o menu lateral, e a marca fica nele, não na `TopBar`. Abaixo de 1024px (`SIDEBAR_MOBILE_BREAKPOINT`) a navegação é a do celular: o menu fica na gaveta e a barra superior mostra só a seção atual. As classes da casca (`TopBar`, `UserMenu`, `Sidebar`) usam `lg:`; o conteúdo das telas continua separando celular de desktop em 768px. A versão do app vem de `utils/appVersion.ts` e nunca é escrita à mão.

**A raiz `/` (rota `start`) não tem tela.** O registro existe só para a raiz não cair na rota coringa pública, e o `authGuard` redireciona depois de restaurar a sessão. Não use `redirect` no registro: ele resolve antes dos guards. O destino padrão do login, do "Ir para home" e da marca é essa rota.

**Capas dos módulos** (`ModuleHome`): a capa mostra o que a tela de destino mostra ao ser aberta por ela, e uma chamada que falha some em silêncio (`markHandled`). Um item novo no `sections.ts` ganha a frase `module-home.items.*` no i18n.

As rotas ficam em `src/router/`, um arquivo por seção, cada tela como filha do registro da sua seção, carregada sob demanda. Quatro chaves de `meta` valem (`router/routeMeta.ts`):

- `public: true` no registro do layout marca a rota como pública.
- `breadcrumb` é a chave do i18n que o `PageBreadcrumb` mostra; ele é o primeiro filho da área de conteúdo, e as views não somam margem de topo por cima; no celular a trilha aparece inteira.
- `title` é a chave do i18n do título da aba, só para a rota cujo breadcrumb não a distingue ou não a nomeia, ou que não tem breadcrumb (as telas públicas); sem ela o `router/documentTitle.ts` compõe o título com o breadcrumb, sem o da seção. Toda tela precisa de um título próprio, e o `documentTitle.test.ts` percorre as rotas e confere.
- `role` no registro do layout de uma seção exige essa role em toda rota dela. Uma seção nova ganha a `role` e uma entrada em `sections.ts`.

**O guard (`router/guard.ts`) é UX, não controle de acesso:** o server confere a role em cada requisição. O `redirect` é entrada do usuário: quem o usa passa por `safeRedirect`.

Os testes que chamam o `router/index.ts` precisam de um `createTestingPinia` ativo, e o `router/index.test.ts` confere quantos carregadores de rota existem: uma rota nova muda essa contagem. **Num merge**, mantenha as rotas das duas listas desse teste e recalcule a contagem.

### Notificações e confirmações

Toasts saem pelo `useNotification()`. **Eles aparecem no topo, centralizados, no app inteiro:** não monte outro `Toaster` nem mude a posição numa tela.

O `plugins/apiErrorHandler.ts` mostra o toast de todo `ApiError`, menos o que uma tela já mostra no alerta do topo (marcado com `markHandled`), e cuida da sessão nos 401 e 403. Os erros que as telas de conta mostram no próprio alerta (as recusas do login e os 429 `too_many_*`) estão listados nele para passar; um código novo desses entra na lista. Uma chamada `silent` não passa por nada disso.

Confirmações saem pelo `useConfirmDialog()` (`confirm`, `confirmRemoval` e `confirmDiscard`), que resolve uma promessa com `true` ou `false`.

**Erro de uma ação feita num diálogo aparece no próprio diálogo**, num `ServerErrorAlert` no topo do corpo (prop `messages`): o diálogo continua aberto, a página não mostra esse erro, não há toast e abrir o diálogo de novo o limpa. Cada diálogo com ação tem o seu próprio `useServerErrors`, separado do da página; um diálogo que carrega dados ao abrir soma o erro da carga ao da ação. Lacuna conhecida: os diálogos do `useConfirmDialog` fecham antes de a ação rodar e mostram o erro na página. Se o diálogo já foi fechado ou é de outro registro quando a resposta chega, o erro vai para a página com o nome do registro (`useDialogAnswers`).

**Todo diálogo renderiza o `DialogDescription`**, escondido com `sr-only` quando o design não mostra descrição, para o leitor de tela anunciar o diálogo (sem ele o Reka UI avisa no console).

### Formulários

Todo formulário usa o `useForm` do vee-validate com um esquema Zod em `src/schemas/<formulario>Schema.ts`, um arquivo por formulário, embrulhado com o `toTypedSchema` local de `schemas/typedSchema.ts`, e os campos usam `components/ui/form`. O adaptador é local porque o `vee-validate` 4.x não aceita Standard Schema e o `@vee-validate/zod` pede `zod ^3.24`; o `zod` está na linha 4. Quando o `vee-validate` for para o 5, o adaptador sai e os schemas vão direto ao `useForm`.

As mensagens de validação não ficam no esquema: o `schemas/zodErrorMap.ts` as traduz pelas chaves `validation.*`. O `typedSchema.ts` instala o mapa ao ser importado, para o Zod não entrar no pacote inicial: um esquema validado sem passar por ele sai em inglês. Uma regra nova vira uma chave em `validation` e, se preciso, um caso no mapa; devolver `undefined` mantém a mensagem padrão do Zod, em inglês.

**Esquema de formulário e payload da API não são iguais.** O arquivo do esquema também exporta os valores iniciais e as funções de conversão entre os dois: `''` vira `null`, a opção escolhida vira o `id`. **Campo condicional some (`v-if`), não fica desabilitado**, e a conversão o manda `null`.

**Qual campo usar.** Texto, número, data e `multiline` são o `InputField`; dinheiro é sempre o `MoneyField`; escolha entre poucos botões é o `SegmentedField` ou o `RadioOptionsField`. Para escolher numa lista: **lista carregada inteira, filtrada no client → `ComboboxField` (formulário) ou `FilterCombobox` (filtro); busca no servidor, para uma lista grande demais para carregar (o centro de custo pai) → `SearchSelectField`; lista curta sem busca → `SelectField` (formulário) ou `FilterSelect` (filtro sem vee-validate).**

- `MoneyField` e `DateInput` entregam ao formulário um número e uma data ISO `yyyy-mm-dd` (ou vazio), sem passar pelo UTC. O calendário do `DateInput` abre só pelo botão, nunca no clique nem no foco.
- `ComboboxField` e `FilterCombobox` são cascas sobre o `ComboboxPicker` (`components/forms/`); o trecho achado na busca é destacado em `font-semibold`, nunca com o marca-texto.
- O contador de caracteres é a prop `counter` do `InputField` (`below` ou `beside`), junto com o `maxlength`; no `multiline` o `maxlength` só limita a digitação com `hard-limit`.

**Validação.** O `InputField` valida ao sair do campo e, depois do primeiro erro, a cada mudança; o `SelectField` valida ao escolher. O texto abaixo do campo é só da validação do próprio campo, e o `FormItem` cresce para baixo sem desalinhar a linha. Ao enviar com erro, o foco vai para o primeiro campo inválido.

**Cancelar não tira o foco do campo.** O botão Cancelar do `FormCard` e o de todo diálogo com campos têm `@mousedown.prevent`. Sem isso, o `blur` roda a validação, a mensagem aparece, o rodapé desce e o `mouseup` cai fora do botão: o primeiro clique é perdido. Um diálogo novo com campos faz o mesmo.

### Listas, formulários e detalhes

Toda tela de cadastro e de administração segue o mesmo desenho; para uma tela nova, copie uma das existentes. Um recurso tem três telas: `<Entidade>ListView`, `<Entidade>FormView` (criar e editar) e `<Entidade>DetailView`. Usuários é a exceção: não tem detalhe e escreve as próprias rotas em `configurationRoutes.ts`. As rotas saem do `router/crudRoutes.ts` (a lista, `create`, `:id/update` e `:id/detail`): o `id` chega como prop e é ele que diferencia a edição da criação. Não existe rota de exclusão: excluir passa pelo `useConfirmDialog().confirmRemoval()`.

O `entity` que as telas passam aos composables é o prefixo do i18n da entidade, e as chaves pedidas seguem sempre o mesmo formato (`<entidade>.list.*`, `.remove.*`, `.toast.*`, `.sections.*` e `.form.*`): copie o bloco de uma entidade existente.

- **Lista:** `PageContainer` > `PageHeader` (título, descrição e o "Criar") > `SearchControls` > `ServerErrorAlert` (só para erro de remoção) > `ListState` ou `ItemsTable`, com o `useCrudList`. O `listState` e o `busy` dele decidem o que aparece, **para o vazio não piscar antes de a carga terminar**, e toda lista mostra as contagens das abas. As contagens saem num pedido só (`GET <lista>/counts`), em paralelo com a lista, na abertura, na busca, na troca de filtro, na mudança externa da URL e depois de uma ação; paginar, ordenar e trocar de aba não recontam (uma lista fora do `useCrudList` usa o `useTabChange` sobre o `useListPage`). O estado vive na URL (veja [Filtros na URL](#filtros-na-url)).
- **Formulário:** `FormCard` com um `FormSection` por seção. Na edição, o primeiro bloco é o `StatusSection` (na criação não aparece, porque todo registro nasce ativo); os outros booleanos usam o `StatusToggle`. O que desabilita os campos enquanto carrega é o `loadingRecord`, não o `loading` do store, que a busca de um seletor também acende.
- **`useCrudForm`:** **criar em sequência:** depois de criar, a tela fica no formulário de criação, limpo, com o foco no primeiro campo e o toast, sem navegar para o detalhe. Uma tela de criação própria segue a mesma regra; a exceção precisa ser decidida pelo usuário. Depois de **editar**, a tela vai para o detalhe com `detailAfterUpdate`. Sair com alterações abre "Sair sem salvar?" (`useDiscardGuard`); rotas públicas passam sem pergunta, para o fim de sessão e o 403 não ficarem presos no diálogo, e recarregar ou fechar a aba não é guardado. O que depende de uma carga (período, carteira, cartão) vem do `createDefaults`, que roda de novo depois de criar.
- **Tela de configuração** (um registro só, sem lista): o `useConfigurationForm` carrega, envia, descarta e guarda a saída.
- **Todo campo atrás de um `v-if` passa `keepValuesOnUnmount: true` ao `useForm` e entra num grupo do `useConditionalFields(form, [{ fields, visible }])`:** o vee-validate apaga o valor de um campo que desmonta, e sem o composable os padrões se perdem. Com ele, esconder o campo descarta o que foi digitado e mostrá-lo de novo traz o valor inicial do último `resetForm`.
- **Erro do servidor:** toda chamada da tela passa pelo `useServerErrors().run()`, que manda as mensagens para o `ServerErrorAlert` e marca o erro como tratado, **então não há toast**. Um erro sobre um campo também marca o campo, sem repetir o texto embaixo.
- **Detalhe:** `DetailCard` (Excluir em contorno e Editar no cabeçalho; `readonly` tira os dois), `useCrudDetail` e um `DetailSection` por seção do formulário. Não há botão Voltar, salvo no estado de erro: o caminho de volta é o breadcrumb.
- **Excluir** sempre pede confirmação (`confirmRemoval`) com o nome do registro e o que acontece com os dados ligados, e o sucesso vira toast com o nome.
- **Ordenação.** Toda lista passa a ordem que o design mostra, no `pageRequest` do store, no `defaultSort` do `useCrudList` (ou do `useListFilters`) e no `default-sort-field` do `ItemsTable` (para o padrão não ir para a URL), mais `active-sort-icon-only`, para a coluna ordenada ter o ícone. Os cadastros abrem pelo nome crescente (os centros de custo pelo `fullName`), e a coluna de nome é sempre ordenável. **Uma lista sem nome não tem essa alternativa óbvia: pare e decida com o usuário qual coluna a substitui.** O client manda o `sort` da tela; o padrão do server não muda.

### Filtros na URL

**Toda tela com filtros guarda o estado na URL**, para que um link compartilhado abra exatamente a mesma tela e recarregar não perca nada: filtro, situação, página, ordenação e os filtros extras nunca ficam só em estado de componente ou de store.

Os parâmetros são `filter`, `status`, `page` (**começando em 1**; o `pageRequest.current` é zero-based), `size` e `sort` (`campo,asc|desc`). **O que é o padrão não vai para a URL**, e a lista sem parâmetro nenhum é a lista padrão.

- **`utils/listQuery.ts`** lê e escreve a query; um valor inválido cai no padrão, sem erro e sem quebrar a tela.
- **`composables/useListFilters.ts`** liga isso à rota: **a URL sobrescreve o `pageRequest`**, porque o store sobrevive entre telas. Ele grava com `router.replace`, nunca `push`, e segue a URL quando ela muda por fora.
- **O `useListPage` é a base das listas** (carga, estado, página, ordem e erro, sobre o `useListFilters`), e o `useCrudList` fica sobre ele, com o `useTabChange`; uma lista sem criar, editar e excluir usa o `useListPage`. Os dois recebem `sortFields` (os `sortable` das colunas, mais `active` quando a coluna Situação existe): sem a lista, uma URL poderia mandar o server ordenar por um campo que ele recusa.
- **Parâmetros extras** vão em `extra` (`keys`, `values` e, se for o caso, `sanitize`) e seguem a mesma regra. Os nomes dos parâmetros são os do client, em inglês, nunca os do mock.
- **Uma tela de filtros que não é lista de cadastro** usa o `useListFilters` direto ou o mesmo desenho (ler com validação, gravar com `replace`, seguir a URL).

### Cadastros e Financeiro

**Cadastros guarda só dados de cadastro.** Operações financeiras (saldo, cofrinho, conciliação, transferência) ficam no Financeiro, e uma tela de Cadastros nunca chama um endpoint de `/financial`. A contrapartida: **uma tela do Financeiro nunca chama um endpoint de `/registration`**, porque quem só tem a role `FINANCIAL` não tem acesso a ele. O que ela precisa ler de cadastro vem de `/financial` (`api/walletBalances.ts`, `api/financialLookups.ts` e os períodos de `/financial/financial-periods`). Os stores `cards`, `costCenters`, `classifications` e `wallets` e as APIs de `/registration` ficam só para as telas de Cadastros.

## Regras de tela

Estas regras valem para toda tela do app. As da rodada de design (a tela segue o design aprovado exatamente; o que o server não entrega vira subtarefa; o mock cobre desktop, celular, temas e estados; sem texto que explica o óbvio; tela e diálogo não ganham rolagem) estão em [Issues que precisam de design](../CLAUDE.md#issues-que-precisam-de-design), no `CLAUDE.md` da raiz.

Uma divergência do mock é decisão do usuário, nunca da implementação.

**Onde a regra decidida vale mais que o mock.** São as exceções já decididas pelo usuário; se um mock divergir delas, vale a regra:

- **Idioma.** O texto da tela é o do design, em português, e os nomes de tela, coluna, menu e entidade são os que o design aprovou, nunca uma tradução do nome do código (o "cofrinho" da tela é o `compartment` do código e o "compartimento" do server). Identificadores, caminhos de URL e nomes de parâmetro ficam em inglês mesmo quando o mock escreve em português (`period`, nunca `periodo`). O `en-US` traduz os textos, mas a moeda continua o real, e cada idioma aparece escrito no próprio idioma.
- **A regra do sinal.** Só valor realmente negativo leva sinal (`−`, U+2212, nunca o hífen que o `Intl` escreve), e nunca há "+". Valor que nunca é negativo (receita, despesa, recebido, pago, a pagar, total de créditos ou débitos, valor de movimento, recorrente, parcela, estorno no extrato) sai sem sinal, e onde a tela o colore a cor vem de `tone`: nunca se nega um valor só para pintá-lo de vermelho. O estorno do cartão lançado na fatura é negativo de verdade e leva `−`; compra, fatura e os totais de despesa que ele abate continuam sem sinal quando positivos e usam `:signed="valor < 0"`, e a barra e a participação deles não descem de zero. Valor que pode ser negativo (saldo, resultado, acumulado, diferença, ajuste, efeito) usa `:signed="valor < 0"`: o negativo ganha o `−` e o vermelho, e zero ou positivo fica sem sinal e na cor padrão. A regra vale também para o texto formatado fora do `CurrencyDisplay` (`formatBalance`) e para toasts e rótulos de gráfico.
- **Botões.** O rótulo de um botão é só o verbo: dentro de um diálogo ou de um formulário que já diz o assunto, o botão não repete o objeto ("Salvar", "Confirmar", "Mover"). O botão de criação das listas e dos estados vazios é sempre "Criar", nunca "Novo X"; o envio do formulário é "Criar" ao criar e "Salvar" ao editar. "Excluir" é apagar um registro (`crud.actions.remove`; o código continua `remove`); "Remover" só vale para tirar algo de um lugar sem apagar (uma etiqueta de filtro, por exemplo). Quando a ação pede uma escolha (o período para onde mover), o botão é curto e a escolha acontece num diálogo.
- **Breadcrumb.** Nas telas de ação, a migalha é um verbo da ação em curso ("Editando", não "Editar") e, no detalhe e na edição, termina no verbo ("Cadastros › Centros de custo › Detalhando"): o nome do registro não se repete na migalha. As chaves `<entidade>.form.new`, `.editing` e `.detailing` guardam só esse verbo; o título do formulário lê chaves próprias (`<entidade>.form.title-new` e `.title-editing`). **Numa tela de consulta (os dashboards) a migalha é o nome da tela.**
- **Busca e paginação.** O campo de busca sempre mostra os campos que pesquisa; a paginação mantém primeira, anterior, página, próxima, última e o seletor de linhas.
- **Ordem.** As listas de cadastro abrem pelo nome crescente, mesmo quando o mock ordena de outro jeito (nos usuários, os pendentes que o mock punha primeiro ganham o marca-texto na linha, `markedRow`, e um aviso acima da tabela).

**Estados em todo componente de dados.** Toda lista, cartão, aba e gráfico que mostra dados tem carregando, vazio e erro. O vazio nunca aparece antes de a carga terminar e dá a frase curta do design, com o recorte atual; o que não faz sentido sem dado (trilha, total, cabeçalho) some. Vale para cada aba e cada modo de um cartão. O texto do vazio tem largura de leitura e `text-balance`.

**A linha da tabela abre o detalhe.** Toda tabela de registros leva ao detalhe do registro no clique na linha (o `rowSelected` do `ItemsTable`); a exceção, quando houver, vem do design.

**Alinhamento e proporção dos blocos.** Cartões lado a lado na mesma linha têm a mesma altura e o conteúdo os preenche: espaço vazio embaixo de um cartão é defeito, resolvido redistribuindo o conteúdo. Um controle ao lado de texto (interruptor, botão, seletor) se alinha ao meio do texto, não ao topo da célula. A mensagem de validação nunca desloca os campos vizinhos. O bloco de ações de um formulário ou de um diálogo tem uma borda superior simples, nunca dupla, e o diálogo não é maior que o formulário que leva.

**Formulários e barras.** Campos curtos que formam uma unidade ficam na mesma linha (nome e valor; vencimento e período). As ações de uma tela de detalhe ou de edição ficam num bloco no fim, como o rodapé de Cancelar e Salvar, e não soltas ao lado do título. Toda barra de filtros segue o `SearchControls` (a do Extrato é o modelo), numa linha só.

**O efeito de uma ação vai num resumo em formato de extrato.** Quando a tela mostra o efeito de uma ação (saldo antes, valor, desconto, saldo depois), ele aparece num bloco de resumo em linhas, nunca em frases soltas; um número de resultado leva a fórmula curta como legenda ("receitas − despesas").

**Verificação no navegador.** Antes de abrir o PR de uma tela, compare-a com o design no navegador, lado a lado, no desktop e a 390px, nos temas claro e escuro, e descreva a conferência no corpo do PR; passar nos testes não basta. Compare no Chrome do usuário (Claude in Chrome), que já está aberto e logado, contra um Vite descartável rodado do `client/` da worktree com `pnpm dev --port <outra>`. Nunca suba nada na 8085 nem na 8086; se o server estiver parado, peça ao usuário para subi-lo. No fim, pare o Vite descartável.

## i18n (`src/locales/`)

Todo texto que o usuário vê passa pelo vue-i18n. Os catálogos são `src/locales/pt_BR.json` e `src/locales/en_US.json`, com **exatamente as mesmas chaves e os mesmos parâmetros** (o `locales/index.test.ts` confere): uma chave nova entra nos dois arquivos no mesmo PR, e a pluralização (`um | vários`) segue a mesma forma nos dois. O idioma troca separadores e a ordem das datas, **mas a moeda é sempre o real** (o `en-US` também usa BRL e sai `R$1,234.50`), porque a moeda é do dinheiro do usuário e não do idioma.

Quem escolhe o idioma é o store `language` (o do perfil, senão o guardado no `localStorage`, senão o do navegador, senão `pt-BR`); o que o navegador sugere nunca é gravado.

**Os catálogos são baixados sob demanda** (`locales/catalogs.ts`): só o do idioma em uso é baixado, e o outro só na troca. O `main.ts` espera o `ready()` do store antes de instalar o router, então nada traduz antes da hora. Fora do store `language` ninguém importa um catálogo (os testes podem: o `test/setup.ts` carrega os dois) nem consulta um idioma que não é o atual (`te(chave)`, nunca `te(chave, DEFAULT_LOCALE)`, que dá `false` em inglês).

**Num merge**, os catálogos se resolvem como manda [a raiz](../CLAUDE.md#trazendo-a-main-ou-a-tarefa-anterior-para-a-branch-da-tarefa) (`git merge-file -p` em três vias); depois confira que não sobrou marcador (`grep -c '^<<<<<<<'` dá 0) e que toda chave nova está nos dois idiomas.

## Autenticação

A autenticação é por sessão no servidor: o cookie de sessão é do navegador e o client nunca o lê, nunca guarda credencial e nunca recebe nem guarda token. O store `auth` só mantém a `SessionResponse` que o server devolve. Uma falha de rede, timeout ou 5xx (`ApiError.isUnavailable`) não é fim de sessão: o store liga `sessionUnavailable`, mantém tudo como está e o guard leva à tela `session-unavailable`.

**Esconder um botão ou redirecionar uma rota é UX, não controle de acesso.** O server confere cada permissão em cada requisição. Um `v-if` por role ou um redirecionamento do router não faz nada contra quem chama a API direto, então nunca raciocine sobre o que o client esconde como se fosse a fronteira de segurança.

**Fim de sessão.** O `auth.logout()` e o `auth.expireSession(reason)` navegam para o `/login` primeiro e só então limpam a sessão e os stores, para que a tela aberta nunca renderize sem sessão. O `useInactivityLogout` usa o mesmo timeout de sessão do server, 60 minutos: mudou um, mude o outro.

**CSRF.** O server exige o header `X-XSRF-TOKEN`, igual ao cookie `XSRF-TOKEN`, em toda escrita, até nas anônimas; sem ele responde `403` `invalid-csrf-token`, não `401`. O cookie só nasce depois de algum `GET`, então o `client.ts` dispara um `GET /auth/session` `silent` antes de uma escrita feita sem o cookie.

**Telas públicas e armadilhas do fluxo de conta.**

- **Os caminhos `/auth/recover-password` e `/auth/account-activation` e os parâmetros `token` e `email` são o contrato dos e-mails que o server envia:** não os renomeie sem mudar o server.
- O `router/publicRoutes.ts` carrega o `AuthLayout` sob demanda: um import estático fecha o ciclo `AuthLayout` → `LanguageMenu` → store `language` → store `auth` → router → `publicRoutes`.
- **O server não guarda estado entre as etapas do login**, que reenviam e-mail e senha (o vínculo com o Google, a senha). Por isso o `useLoginFlow` guarda as credenciais em variáveis comuns do composable, nunca em ref, store, URL ou storage, e as esquece ao terminar, ao trocar de conta e ao desmontar.
- Credencial ou conta recusada (401 e 403) e o limite de tentativas (429) aparecem num `Alert` acima do formulário, nunca em toast, e a mensagem é a mesma para `invalid-credentials`, `account-disabled` e 403, para não revelar se o e-mail existe. Pelo mesmo motivo o `POST /auth/register` responde 201 mesmo para um e-mail que já existe, e o client segue sempre para o `/pending-approval`.
- Um parâmetro `error` desconhecido na volta do Google vira a mensagem genérica, nunca o texto cru, e o `linkToken` e o `error` saem do endereço assim que lidos (`router.replace`). O server queima o token de vínculo numa senha errada, num código errado e num token inválido: a etapa não oferece repetir.
- "Voltar para o login" no `/pending-approval` encerra a sessão quando há uma; sem isso a `LoginView` restauraria a sessão e o guard devolveria a pessoa para lá, num laço.

## Portabilidade da v4

A referência é o repositório arquivado `web-budget/front-end` (regra da raiz: nunca recebe mudanças). Nada da pasta `docs/` dele é copiado para o monorepo. O port mantém as telas, os textos e as regras da v4, sem a seção de investimentos. Nada de PrimeVue nem de Yup, nem como dependência nem como import, e nada de `useApi`, `src/utilities/http.js` ou `src/models/` (valem o [`src/api/`](#api-srcapi), o `src/types.ts` e o `src/schemas/`).

## Estilos

O estilo é o **Caderno verde**, sobre o Tailwind 4, sem arquivo de configuração em JavaScript. Os tokens do claro e do escuro ficam em `src/assets/theme.css`, e mexer no visual é mexer neles.

- **A linguagem:** IBM Plex Sans na interface e IBM Plex Mono nos valores, datas, códigos e na marca; raio de 3px, bordas de 1px, controles de 36px, linhas de tabela de 48px e escala de 4px. Sombra só em menu, popover, toast e diálogo; cartão não tem sombra. Ícones Lucide em 16px, sempre ao lado de texto. Campos ficam com texto de 16px no celular, para o iOS não dar zoom ao focar.
- **Fontes pelo bundle** (`@fontsource`, importadas no `main.ts`). Não use Google Fonts nem outra fonte externa (a CSP da imagem não deixa).
- O **marca-texto** (`highlight`) só aparece no que pede atenção (usuário pendente, item ativo do menu, linha marcada) e nunca em texto de tabela. Dinheiro segue a [regra do sinal](#regras-de-tela).
- **Marca:** `BrandMark` e `BrandWordmark` (`components/brand/`) seguem o tema. O `src/assets/brand/mark.svg` é para uso fora do app, e o `public/favicon.svg` usa só o “B”, porque o “wB” a 16px não se lê. Para gerar o contorno de outra palavra, converta com o opentype.js a partir do `.woff` da fonte, sem acrescentar a dependência ao projeto.
- **Classes do Tailwind primeiro, CSS próprio só no que ele não oferece.** O que é exclusivo de um componente e o Tailwind não expressa vai em `<style scoped>`; o que é reaproveitado fica no `theme.css`.
- **Use os tokens, não cores fixas.** Não use `text-white`, `bg-black/…` nem as cores do Tailwind (`emerald-600`): o texto sobre `destructive` é `text-destructive-foreground`, o fundo do diálogo é o `--popover`, e o status vem das variantes do `Badge`. As exceções de propósito são o `GoogleMark`, com as cores da marca do Google, e o `bg-white` do QR code do TOTP, que precisa de fundo claro para ser lido.
- **O tema escuro é a classe `dark` no `<html>`**, aplicada pelo store `appearance` (`light`, `dark` ou `system`, o padrão).
- **Componente novo do shadcn-vue:** a CLI só acha o alias `@/*` com um `compilerOptions.paths` no `tsconfig.json` da raiz, que aqui só tem referências. Acrescente-o à mão antes do comando, rode `pnpm dlx shadcn-vue@latest add <componente>` e **desfaça o `tsconfig.json`** depois. Confira o resultado: a CLI importa o `cn` de um pacote `cn` e os ícones do `@lucide/vue` (troque por `@/lib/utils` e `lucide-vue-next` e tire os dois do `package.json`), e o código gerado vem com aspas duplas (rode o Prettier nele).
- **Gráficos:** `chart.js` e `vue-chartjs`; um gráfico registra só os componentes do Chart.js que usa e lê as cores dos tokens pelo `useChartTheme`, que também dá o formatador de inteiros.
