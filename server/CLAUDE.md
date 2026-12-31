# CLAUDE.md

Este arquivo orienta o Claude Code no `server/`, o backend do webBudget: Kotlin, Spring Boot 4, Java 25 e Gradle, com o código no pacote `br.com.webbudget.server`. As regras do repositório inteiro (issues, branches, PRs, idioma e comentários no código) estão no `CLAUDE.md` da raiz e valem aqui também.

## Comandos

Rode tudo a partir de `server/`:

```bash
./gradlew bootRun                                                         # sobe a aplicação na porta 8085
./gradlew build                                                           # gera as classes do jOOQ, compila, roda os testes e o koverVerify
./gradlew jooqCodegen                                                     # gera as classes do jOOQ a partir do changelog (precisa do Docker)
./gradlew test                                                            # roda todos os testes
./gradlew test --tests "br.com.webbudget.server.application.controllers.RequiresRoleCoverageTest"   # roda uma classe de teste só
./gradlew koverXmlReport                                                  # roda os testes e grava build/reports/kover/report.xml
./gradlew koverHtmlReport                                                 # roda os testes e grava build/reports/kover/html
./gradlew koverVerify                                                     # roda os testes e falha se a cobertura ficar abaixo de um piso
./gradlew bootBuildImage                                                  # gera a imagem OCI webbudget/server:latest (precisa do Docker)
./gradlew bootBuildImage --imageName=ghcr.io/web-budget/server:<tag>     # a mesma imagem, com outro nome e tag
```

A imagem sai por Cloud Native Buildpacks, sem Dockerfile, e também precisa do Docker. O builder da BellSoft não traz o buildpack `image-labels`, então o `build.gradle.kts` o acrescenta à lista `buildpacks`: sem ele o pacote do `ghcr.io` perde a ligação com o repositório. Ela **não fixa o fuso da JVM**: o "hoje" do financeiro vem de `LocalDate.now()`, e o fuso é o da variável `TZ` do container.

O `bootRun` sobe sozinho, pelo `spring-boot-docker-compose`, o Postgres (porta 5433) e o Maildev (SMTP na 1025, interface em `http://localhost:1080`) do `compose.yaml`; o Docker precisa estar ligado, mas não é preciso rodar `docker compose up`. O e-mail só sai depois que o administrador salva e liga o servidor SMTP na tela de E-mail em Configurações (no dev, `localhost`, porta `1025`, segurança `NONE`, sem usuário). Os testes sobem o próprio Postgres pelo Testcontainers. O Actuator expõe só `health` e `info`, em modo `read_only`.

**Profiles.** `application.yaml` vale para todos, e há um arquivo por profile:

| Profile | O que muda |
|---|---|
| `dev` | Log `debug` e TOTP não obrigatório. É o padrão do `bootRun`. |
| `prod` | Tomcat lê o https e o IP real do proxy (`REMOTE_IP_HEADER`, padrão `X-Real-IP`). TOTP obrigatório (`TOTP_REQUIRED`, padrão `true`). |
| `railway` | Vai junto com o `prod` (`prod,railway`; o `railway` vem depois e o sobrepõe), na demo: modo demonstração, TOTP não obrigatório, IPv6 e o IP do visitante pelo `X-Forwarded-For` (veja [Limites de tentativa](#limites-de-tentativa)). |
| `test` | `src/test/resources/application-test.yaml`: limites de tentativa altos, TOTP não obrigatório, agendador desligado e BCrypt na força mínima (4). Só os testes ativam. |

Para subir com outro profile, a variável `SPRING_PROFILES_ACTIVE` ou o argumento (que vence a variável):

```bash
SPRING_PROFILES_ACTIVE=prod ./gradlew bootRun                    # profile prod, com o TOTP obrigatório
./gradlew bootRun --args='--spring.profiles.active=prod'         # o mesmo, pelo argumento
```

O CI roda `./gradlew koverXmlReport koverVerify` no job `test-server`; antes de abrir um PR que mexe no `server/`, rode o mesmo comando localmente.

**O build não ganha warning novo.** Um `w:` do compilador, como uma depreciação, é corrigido no mesmo PR que o trouxe.

**Compilador Kotlin sem memória.** Com várias sessões compilando ao mesmo tempo, o compilador pode morrer com `OutOfMemoryError: GC overhead limit exceeded`. Repita o comando com `-Pkotlin.daemon.jvmargs=-Xmx3g`; se ainda falhar, use `--no-daemon -Dorg.gradle.jvmargs=-Xmx4g -Pkotlin.compiler.execution.strategy=in-process` (no PowerShell, com cada `-D` e `-P` entre aspas). Nunca `./gradlew --stop`, que mata os daemons das sessões irmãs.

**Nunca use a porta 8085 para verificar algo**: ela é do servidor de desenvolvimento do usuário (regra do `CLAUDE.md` da raiz). Suba uma instância descartável em outra porta com `./gradlew bootRun --args='--server.port=18085'`. Ao terminar, mate a JVM da aplicação pelo PID (parar a tarefa do Gradle deixa o processo escutando na porta) e derrube com `docker compose down` só os contêineres que não estavam de pé antes; os outros são do usuário.

## Stack

As versões estão no `build.gradle.kts`; aqui só o que ele não diz sozinho:

- Spring Boot com `webmvc` (servlet, não WebFlux) e threads virtuais.
- Jackson é o 3 (`tools.jackson`). O TOTP e o QR code seguem as versões do investlog.
- `oauth2-client` só serve ao login com Google. `thymeleaf-spring6` é só dos e-mails, sem o starter.
- O Gravatar é a única chamada HTTP de saída do server: passa pelo `GravatarClient`, e os testes usam o falso da `GravatarTestConfiguration`, nunca a rede.

## Convenções de código

**Nada de nomes abreviados.** Use nomes completos e descritivos em todo lugar: variáveis, parâmetros, iteradores de laço e aliases de tabela no SQL, inclusive a string passada ao `.as()`.

| Evite | Use |
|---|---|
| `val w = WALLETS.as("w")` | `val wallets = WALLETS.as("wallets")` |
| `val cc = COST_CENTERS.as("cc")` | `val costCenters = COST_CENTERS.as("cost_centers")` |
| `qty`, `pct`, `amt`, `cnt` | `quantity`, `percentage`, `amount`, `count` |
| `for (m in movements)` | `for (movement in movements)` |

- **Parâmetros de construtor nunca levam anotação na mesma linha**: a anotação fica na linha de cima do `val`. Parâmetros de função podem.
- **`@Value` usa o prefixo de interpolação `$$` do Kotlin**: `@Value($$"${spring.application.name}")`.
- **Controllers REST sempre retornam `ResponseEntity<T>`, nunca usam `@ResponseStatus`** (`ResponseEntity<Void>` nas respostas sem corpo).
- **`@RequestParam` e `@PathVariable` com um conjunto fixo de valores são tipados como o enum, nunca como `String`**: um valor inválido responde 400 sem validação manual.
- **Toda classe `@Service` que acessa o banco leva `@Transactional(readOnly = true)`**, e cada método de escrita acrescenta o seu `@Transactional`. **A exceção é o serviço que calcula ou compara hash de senha** (e o `TotpService`, chamado no meio desses fluxos), para o BCrypt não prender uma conexão do pool: a classe não leva anotação, o método que hasheia não é `@Transactional` (nem `NOT_SUPPORTED`, que prende a conexão do mesmo jeito), nem é chamado de dentro de uma transação, e a gravação vai num `TransactionTemplate` depois do hash (os testes com o `PasswordHashProbe` conferem).
- **Instâncias de `KotlinLogging` se chamam `logger`, não `log`.** Uma classe que estende um tipo do Spring com um campo `logger` próprio (como `ResponseEntityExceptionHandler`) esconde a propriedade de arquivo, e o erro é `Argument type mismatch: () -> String vs Throwable!`: qualifique a chamada (`<pacote>.logger`). A exceção é o `ExceptionHandlerAdvice`, que chama a sua de `log`.
- **Ordem dos membros** (convenções do Kotlin, nenhum linter confere): propriedades e blocos `init`, construtores secundários, métodos e por fim o `companion object`. Um tipo aninhado fica perto do código que o usa.
- **Nem toda funcionalidade precisa de um `@Service`.** Se o controller só chamaria um método de repositório e devolveria o resultado sem mudança, ele chama o repositório direto.
- **O "hoje" do financeiro é `LocalDate.now()`, lido na borda** (controller, mapper, agendador); o que calcula com ele recebe o `today` como parâmetro, para o teste fixar o dia, porque o contexto de teste compartilhado não troca o relógio. O `Clock` injetado é só dos componentes de tempo corrido (limitadores, tokens em memória), testados com o `MutableClock`.

## Arquitetura

O código vive em três camadas, sob `br.com.webbudget.server`:

| Pacote | O que fica nele |
|---|---|
| `application/` | Controllers, payloads e mappers. Nenhuma regra de negócio. |
| `domain/` | Serviços, entidades, validadores, exceções, e-mails (`mail/`) e o usuário da sessão (`security/`). Todas as regras de negócio. |
| `infrastructure/` | Configuração do Spring (`config/`) e repositórios (`repository/`, com `Conditions.kt`, `Paging.kt` e `OptimisticLocking.kt`). Usada pelas outras duas. |

Dentro de cada camada, o código se divide pelas áreas da v4, que são também os schemas do banco: `administration`, `registration` e `financial`. O transversal fica na raiz da camada. Não existem pacotes planos por funcionalidade: as três camadas seguem o Domain Driven Design e não mudam (o investlog serve de referência para enxugar código, nunca para reorganizar pacotes por feature).

### Validadores

Regra de negócio conferida antes de gravar é um validador em `domain/validators/`, um `@Component` que implementa a interface da entidade (`interface WalletValidator : BusinessValidator<Wallet>`), lança uma exceção de domínio e declara em quais operações roda com as anotações `@OnCreateValidation`, `@OnUpdateValidation`, `@OnDeleteValidation` e as das operações do financeiro. Quando a ordem importa, `@Order`. O serviço recebe as listas pelo construtor (`@OnCreateValidation private val creationValidators: List<WalletValidator>`, a anotação na linha de cima) e roda a lista certa antes de cada gravação. **Uma regra nova é um validador novo, não um `if` a mais no serviço.**

### Persistência com jOOQ

Os repositórios são classes `@Repository` com o `DSLContext`, em `infrastructure/repository/<módulo>/`. Não existe `JpaRepository`, `Specification` nem camada ORM.

- **Entidades são classes Kotlin simples** herdando de `PersistentEntity`. Não use `data class` em entidades que se referenciam (`toString` e `hashCode` recursivos). As relações são carregadas explicitamente, numa consulta só para a página inteira (como `GrantRepository.findByUserIds`), nunca por lazy-load.
- `INSERT`, `UPDATE` e `DELETE` usam a tabela sem alias; consultas usam alias de nome completo.
- **Quem preenche os campos de controle é o repositório** (`externalId`, `version`, `createdOn`, `lastUpdate`), com `RETURNING` e `restore(...)`.
- **Controle otimista**: `UPDATE ... WHERE id = ? AND version = ?`; nenhuma linha lança `concurrentUpdate()` (409). Todo `update` novo segue isso. Uma transição de status é `UPDATE ... WHERE status = ?`.
- **Tabelas de linha única** (`instance_settings` e `mail_settings`) têm `id` 1 por check, sem `version`, `external_id` nem `PersistentEntity`. Um parâmetro novo da instância é uma coluna nova.
- **Filtros viram `Condition` montado no repositório** a partir de parâmetros simples; com muitos filtros, um `data class XxxCriteria` no arquivo do repositório, que o controller preenche. O payload de filtro não conhece jOOQ.
- **Exclusões em cascata são explícitas no serviço** (apagar um usuário apaga antes os dependentes).
- Checagem de existência usa `dsl.fetchExists`; quando vale também na atualização, o método recebe `excludingExternalId: UUID? = null` e usa `Field<UUID?>.excluding(...)` (sem id, não filtra). Não crie um par `existsByX`/`existsByXAndExternalIdNot`.
- **Um módulo que referencia dados de outro lê uma projeção pequena, não a entidade do outro**: o `financial` lê `registration` pelas classes `*Reference` de `MovementReferences.kt`, pelo `MovementReferenceRepository`; id desconhecido é `404` no mapper.
- **Leituras e relatórios saem de views do banco sempre que possível**, criadas num changelog, com a regra de soma num lugar só; o repositório só filtra e agrega, e o que depende de parâmetro fica na consulta. A especificação de um endpoint de leitura nomeia as views que usa.
- **Estados derivados se calculam, nunca se gravam** (`expired` do período, `overdue` do movimento).

### Paginação

`infrastructure/repository/Paging.kt` concentra o padrão: o repositório devolve `pagedModelOf(content, pageable, total)`, o controller converte com `PagedModel<T>.map { }`, o total vem de `dsl.fetchCount` com a mesma condição da página e o `sort` passa por `Pageable.toOrderBy(sortable, createdOn, id, defaultOrder)`, com um mapa de colunas conhecidas por repositório.

- **Regra de produto para toda listagem: sem `sort`, a ordem é `created_on desc` (desempate `id desc`), e a listagem sempre aceita `name` em `sort`.** Todo repositório paginado novo declara `name` e `createdOn` no `sortable`. Uma lista não paginada que serve ao usuário segue a mesma ordem; listas auxiliares (roles, dispositivos, tentativas) ficam como estão. **Se o recurso não tiver `name`, pare e pergunte ao usuário a ordem alternativa.** As exceções já decididas são transferências, movimentações de cofrinho, conciliações de carteira e as linhas de uma importação (ordem do arquivo). O `ListingSortOrderTest` confere.
- **O `sort=name` ignora acento e caixa** pelo próprio `toOrderBy`: declare a coluna `name` crua e não monte `lower(unaccent(...))` à mão. Sem índice por enquanto (o `unaccent` é `STABLE`, e um índice de expressão pediria uma função `IMMUTABLE`).
- **A busca textual usa `containsIgnoringAccents`** (`Conditions.kt`), que também escapa `%` e `_`, nunca `containsIgnoreCase` direto.

### Rotas e erros

- **Todo `@RestController` sai sob `/private/{version}`** pelo `WebMvcConfiguration`; o `@RequestMapping` leva só o caminho do módulo (`/administration/users` responde em `/private/v1/administration/users`).
- **Erros são `ProblemDetail`**, pelo `ExceptionHandlerAdvice`, com o código de máquina na propriedade **`error`** (a v4 usava `code`) e os valores de contexto em `parameters`. Os códigos de domínio ficam em `domain/exceptions/ErrorCodes.kt`, em kebab-case (menos os de [Erros de segurança](#erros-de-segurança)). Regra violada é `DomainException` (`400`, ou `DomainException.conflict` para `409`); não encontrado é `ResourceNotFoundException` (`404`).
- **Toda anotação de validação em `application/payloads` usa no `message` uma constante de `application/payloads/ErrorCodes.kt`**, nunca texto solto nem a mensagem do Jakarta (o `PayloadValidationMessagesTest` varre). Um código novo entra lá antes de ser usado.
- Violação de integridade responde pelo `SQLState` (`23503` é `400` `data-integrity-violation`, `23505` é `409` `duplicated-record`, qualquer outro é `400` `bad-request`), e deadlock ou trava pessimista é `409` `concurrent-update`; a mensagem real só vai para o log. `IllegalArgumentException` e erros de acesso a dados respondem `400` genérico, e qualquer outra exceção `500` genérico. **Quem trava linhas com `FOR UPDATE` ou `FOR NO KEY UPDATE` trava em ordem crescente de `id`.** Na árvore de centros de custo, a renomeação trava os descendentes de cima para baixo (profundidade e depois `id`), a mesma ordem pai antes do filho da edição de um centro. `AccessDeniedException` e `AuthenticationException` são relançadas para o Spring Security.
- **Status herdados da v4, de propósito**: `DELETE` e `PATCH` sem corpo respondem `200`, não `204`; `POST` responde `201` com `Location`; validação de corpo responde `422`. As únicas `204` são `PATCH /auth/password` e `POST /administration/mail-settings/test`.
- **O `JacksonConfiguration`** apara strings e transforma vazia em `null` (uma senha usa o `UntrimmedStringDeserializer`), transforma enum desconhecido em `null`, ignora propriedade desconhecida e **não serializa `null`**: um campo que o client lê pela presença leva `@field:JsonInclude(JsonInclude.Include.ALWAYS)`.
- **O `SecurityConfiguration`** tem as regras de caminho por role de área e a lista das rotas públicas; o resto é autenticado (veja [Autenticação e autorização](#autenticação-e-autorização)). O `InMemoryUserDetailsManager` vazio existe só para o Spring Boot não gerar um usuário com senha aleatória.
- **O admin inicial** (`admin@webbudget.com.br`) é criado na subida pelo `AdminUserBootstrap` quando não existe, com a senha de `ADMIN_DEFAULT_PASSWORD`; sem ela, gera uma aleatória que sai só no log. **Não há senha padrão fixa.**

### Eventos e transações

- **Efeito atômico com a gravação** é um `@EventListener` síncrono, na mesma transação: criar um período publica `FinancialPeriodCreated`, e uma falha num listener desfaz o período inteiro.
- **Efeito que só sai depois do commit** é um `@TransactionalEventListener(AFTER_COMMIT)` com `@Async`. O que ele grava roda em transação nova (`REQUIRES_NEW`, como o `ImportProcessingService`), e uma falha é registrada em vez de deixar o registro num estado intermediário. No perfil `test` o `@Async` não vale, e o listener roda síncrono.
- **O agendador** (`DueDateNoticeScheduler`, `web-budget.scheduling.enabled`) só chama o serviço com a data de hoje no fuso de `web-budget.mail.time-zone`; os testes chamam o serviço. Ele, a sessão, os limitadores e a retomada das importações (na subida, uma importação em processamento vira falha) são de uma instância só.

## Financeiro: regras transversais

O modelo financeiro vive no schema `financial` e nas rotas `/private/v1/financial/**`, com `@RequiresRole(Role.FINANCIAL)`; os dashboards ficam em `/dashboards/**`, com `Role.DASHBOARDS`. Períodos e cofrinhos moram em `/financial`, mesmo com o serviço no pacote `registration`. **Uma tela do Financeiro nunca lê cadastro de `/registration`**: os controllers só de `GET` em `application/controllers/financial/` e o `WalletBalanceController` servem quem só tem a role `FINANCIAL`.

- **Períodos** têm `OPEN` e `CLOSED` gravados. Criar, editar, excluir, pagar e desfazer movimento, lançar compra no cartão e fechar fatura exigem `OPEN` (`financial-period-not-open`, pelos validadores); um período expirado aceita tudo. Transferência, conciliação e cofrinho não dependem de período. Períodos não se sobrepõem. Um período só se exclui sem nenhum movimento e sem importação que ainda possa ser desfeita: antes, desfazem-se as importações e os pagamentos (o estorno recompõe os saldos) e excluem-se os movimentos. As linhas de pagamento e de estorno continuam no extrato, sem o vínculo com o período excluído.
- **Valores e sinal.** Movimento, pagamento, compra no cartão e linha de extrato são positivos; o sentido vem de `INCOME`/`EXPENSE` ou `CREDIT`/`DEBIT`. A exceção é o estorno lançado pela importação da fatura, uma compra negativa e sem movimento; ao salvar, a importação recusa créditos que zerem ou passem da fatura. Só o estorno (e os totais que ele abate), saldo, resultado, acumulado e diferença podem ser negativos. Onde o server formata dinheiro (e-mails), sinal só neles, e nunca `+`. Valores são `BigDecimal` comparados com `compareTo`, nunca `equals`.
- **O saldo de uma carteira só muda pelo `WalletLedger.post`**, que atualiza o `current_balance` e insere a linha em `financial.wallet_entries` na mesma transação; o `WalletRepository.update` não grava o saldo, e o lançamento não sobe o `version` (senão uma edição em andamento daria `409`). Invariante: o `current_balance` é o `resulting_balance` da última linha, e o `previous_balance` de cada linha é o `resulting_balance` da anterior. O extrato só se acrescenta (desfazer lança `REVERSAL`). O saldo pode ficar negativo. Uma carteira com extrato não se exclui.
- **Operação que mexe em mais de uma carteira ou compara saldo** trava as carteiras antes, em ordem crescente de `id` (`WalletEntryRepository.lockWallets`), para duas operações opostas não darem deadlock, e relê o saldo depois do lock, para validar sobre o mesmo saldo em que vai lançar.
- **Saldo livre e total.** O `current_balance` é o saldo **livre**; o total soma os cofrinhos (view `registration.wallet_totals`). Guardar e resgatar não mudam o total nem entram no resultado ou nos totais do extrato. O saldo de um cofrinho nunca fica negativo: o próprio `UPDATE` condicional barra o resgate concorrente. A conciliação é a única forma de ajustar o saldo: compara com o total e lança `ADJUSTMENT` no livre.
- **Resultado (regime de caixa):** soma do `value_paid` dos pagamentos `WALLET` dos movimentos do período, com o pagamento de fatura dentro e sem compra no cartão, transferência, ajuste nem cofrinho. Pagar no cartão cria a compra na fatura `OPEN` e não toca o extrato; a fatura fechada gera o **pagamento de fatura** (`Movement` `EXPENSE` sem centro de custo nem classificação), e só ele entra no resultado, para nada contar duas vezes. O resultado provisório, o gravado no fechamento (`financial.period_results`), o acumulado e a Visão geral seguem esta regra, pela view `financial.period_flow` (o período encerrado lê de `period_results`).
- **Relatórios (por competência do cartão):** o uso por centro de custo e classificação junta o `value_paid` dos pagamentos `WALLET` que não são de fatura com as compras no cartão, no período da fatura mesmo não paga. Os dashboards Período e Composição e as sugestões de orçamento leem pela view `financial.report_lines`; a `registration.cost_center_tree` dá a subárvore (o centro é ancestral de si mesmo).
- **O ano de um período é o da data final**; os dashboards validam o parâmetro por `parseDashboardYear`.

## E-mails

Todo e-mail passa pelo `MailSender` (`domain/mail/`), com o servidor SMTP salvo em `administration.mail_settings`.

- **O `mailTemplateEngine` é um `TemplateEngine` puro, não um `SpringTemplateEngine`** (`MailTemplateConfiguration`): não há starter do Thymeleaf, e os beans entram com `@Qualifier("mailTemplateEngine")` e `@Qualifier("mailMessageSource")`.
- **Templates** (`templates/mail/`): `layout.html`, os fragmentos de `parts.html` e um arquivo por e-mail para os dois idiomas, com estilo inline e só o tema claro. `th:text` com dado de usuário, nunca `th:utext`. Cor sempre em **hex** convertido do `client/src/assets/theme.css`, nunca `oklch()` nem `var()`. Sem webfont. O que é decorativo leva `aria-hidden="true"`, para o `MailPlainText` tirar do texto puro.
- **Textos** em `resources/mail/messages.properties` (pt-BR, igual ao `messages_pt_BR.properties`) e `messages_en_US.properties`. **Use ’ (apóstrofo tipográfico), nunca o reto**, que o `MessageFormat` engole quando há argumentos (o `MailMessagesTest` confere isso e a paridade de chaves).
- **`send` nunca lança**: sem servidor, desligado ou com falha ele só registra no log, para o e-mail não derrubar quem o pediu. O servidor é lido a cada envio. O assunto sai sem CR/LF, porque pode levar dado de usuário.
- **A senha SMTP é cifrada** (`MailPasswordCipher`, AES-256-GCM, `MAIL_ENCRYPTION_KEY` com 32 bytes em base64; `openssl rand -base64 32`): sem chave o server não guarda senha, chave inválida impede a subida, e trocá-la obriga a digitar a senha de novo. A senha nunca sai em payload nem no `toString` do form.
- **Ninguém além do e-mail de teste chama o `MailSender`: o serviço publica a mensagem com `applicationEventPublisher.publishMail(message)`**, montado por um notificador (`AccountMailNotifier` e afins), e o `MailRequestedListener` só envia depois do commit, para uma transação desfeita não deixar e-mail com link morto. A mensagem chega pronta no evento, e o listener não escreve no banco.
- Datas usam `MailDateFormatter` (fuso `MAIL_TIME_ZONE`). Links usam `MailLinkBuilder`, com variáveis de template, porque com o valor direto no `queryParam` o `+` do e-mail não vira `%2B`. A validade de um link sai como duração ("vale por 5 dias"), das constantes das entidades, nunca como data e hora.

**Para acrescentar um e-mail:**

1. Crie `templates/mail/<nome>.html` a partir do `account-approved.html`, só com os fragmentos de `parts.html`.
2. Acrescente as chaves `<nome>.subject`, `.preheader`, `.footer` e as do corpo aos três `messages*.properties`, e `<nome>` à lista do `MailMessagesTest`.
3. Monte o `MailMessage` no notificador e publique-o com `applicationEventPublisher.publishMail(message)`.
4. Teste o render nos dois idiomas (como o `MailTemplatesTest`) e o envio pelo GreenMail (texto puro e HTML, com o `MimeMessage.contents()`).

## Portabilidade da v4

O repositório arquivado `web-budget/back-end` é só referência, e nunca o altere. Nada é portado com JPA, MockK, JWT, CORS nem Detekt. As rotas saem de `/api/...`, `/auth` e `/accounts` para `/private/v1/...`. O módulo de investimentos não é portado, e a role `INVESTMENTS` não existe.

## Autenticação e autorização

A autenticação é por **sessão no servidor**, na memória do Tomcat (reiniciar derruba as sessões), como no investlog, com roles por área. Não existe JWT, `httpBasic` nem CORS, e nenhuma issue os traz de volta.

### Sessão

- **`AuthService.establishSession` é o único caminho que emite sessão** (login, TOTP, Google e vínculo), para uma regra posta num fluxo valer nos outros. Ele troca o id da sessão (contra fixação) e grava o `CurrentUser`. Só o `storeSession` regrava o principal de uma sessão existente.
- O cookie `JSESSIONID` é `HttpOnly`, `SameSite=Lax`, com timeout de 60 minutos (o client usa o mesmo valor). O `Secure` quem põe é o Tomcat, quando a requisição chega por https.
- Senha errada e e-mail desconhecido respondem o mesmo `401` `invalid-credentials`, e o e-mail desconhecido gasta o tempo de um BCrypt. `account-disabled` (`401`) só para quem mandou a senha certa. Uma conta `PENDING` entra, mas as rotas de negócio respondem `403`.
- O perfil de quem está logado fica sob `/auth/**`, sem `@RequiresRole`, inclusive para `PENDING`; idioma, nome e avisos não sobem o `credentials_version`.

### Contas

- **Status**: `PENDING` → `APPROVED` (já com as áreas) ↔ `BLOCKED`; outra transição é `409`. `active = false` é outra coisa (não ativada por e-mail ou desativada). **Ativar não aprova**, e os admins são avisados na ativação, não no cadastro, para só e-mail confirmado chegar a eles.
- **Aprovar e mudar o `active` consomem as tentativas de ativação pendentes**, e a ativação recusa conta já ativa ou `BLOCKED`, para um token antigo não desfazer uma desativação.
- **O admin não age sobre a própria conta** (`self-action-not-allowed`, pelo `SelfActionGuard`).
- **O auto-cadastro não revela quem tem conta**: `201` mesmo para e-mail existente, gastando o BCrypt. A checagem vem antes do insert, porque capturar a violação dentro da transação não serve (o Postgres a aborta).
- **E-mail é normalizado (`trim` e minúsculas) ao gravar (antes dos validadores), e toda busca compara `lower(email)`.** O `update` nunca grava o e-mail, e `isMainAdmin()` compara o texto exato. Em base legada com e-mails que diferem só na caixa, a busca prefere a conta ativa, depois a `APPROVED`, depois o texto idêntico ao digitado e o menor `id`; o índice único só nasce sem duplicata (`onFail="CONTINUE"`). Um gêmeo ativo esconde a outra linha, e um admin precisa remover a duplicata.
- **Senha**: BCrypt força 11, o padrão de `web-budget.security.bcrypt-strength`, que só o perfil `test` muda. A nova vai até **72 bytes** em UTF-8 (`@MaxUtf8Bytes`; acima disso o Spring Security 7 lança `IllegalArgumentException`); o login aceita até 128 caracteres. Não há regra de composição.
- **O cálculo da senha tem um limite global** (`LimitedPasswordEncoder`, em volta do `PasswordEncoder`, `encode` e `matches`): um por processador, no mínimo 2; quem passa espera em ordem de chegada até 5 s e recebe `503` `server_busy` com `Retry-After`. O cálculo roda em threads de plataforma próprias, tantas quantas as vagas, porque numa thread virtual ele seguraria a thread de sistema até terminar, o limite nunca seria alcançado e as outras requisições parariam junto. O cálculo recusado não é tentativa errada: não soma nem zera os limitadores. O limite é por instância.
- **Recuperação de senha é só de conta local, e o pedido responde sempre igual.** Conta `GOOGLE` e e-mail desconhecido não geram nada; o `recover` recusa token de conta `GOOGLE` ou do administrador principal (`invalid-token`); enquanto há uma tentativa não usada e não vencida de menos de 5 minutos, não se grava nem envia outra (trava a linha do usuário com `lockById` e depende do READ COMMITTED). **O administrador principal (`isMainAdmin()`) também não tem recuperação**, porque o e-mail fixo é do domínio do projeto: perdida a senha, apaga-se a conta no banco e o server a recria.
- **Uma conta `GOOGLE` nunca tem senha local**: vínculo, recuperação, reset pelo admin (`account_without_password`) e troca de senha respeitam isso.

### TOTP e dispositivos confiáveis

O TOTP (6 dígitos, 30 s, ±1 passo, issuer `webBudget`) fica atrás de `web-budget.security.totp.required`; com `false` o login o ignora e nenhum endpoint muda.

- **Login em etapas, sem sessão até o fim**: a senha é conferida antes do segundo fator, e só o `LoginResult.Authenticated` passa pelo `establishSession`.
- **O segredo fica em texto puro** em `users.totp_secret` (cifrar fica para depois) e só sai pelos métodos próprios do `UserRepository`: nunca em `User`, `CurrentUser` (serializado na sessão), payload ou log.
- **Dispositivo confiável**: 32 bytes sorteados, **só o SHA-256 no banco**, cookie `trusted_device` (`HttpOnly`, `Path=/private/v1/auth`), lido só depois da senha conferida e só para o dono, com validade fixa (`TRUSTED_DEVICE_EXPIRY`, 30 dias).

### Login com Google

- **Desligado por padrão** (`web-budget.google-auth.enabled`): sem ele o `ClientRegistrationRepository` não existe e as rotas respondem `404`. Sem descoberta OIDC, o server sobe offline.
- O fluxo mora sob `/private` para passar pelo proxy: a URI a cadastrar no console é `{baseUrl}/private/login/oauth2/code/google`.
- **O pedido de autorização mora num cookie cifrado, nunca na sessão** (`CookieOAuth2AuthorizationRequestRepository`, chave gerada na subida), para um pedido anônimo não criar `HttpSession`.
- **O `GoogleLoginSuccessHandler` exige `email_verified` igual ao booleano `true`**, mais `sub` e `email` não vazios, para um e-mail não verificado não reivindicar a conta de outra pessoa. O e-mail nunca vai na URL. **Em todo ramo que não abre sessão ele limpa o `SecurityContext` e invalida a sessão**, porque o Spring já gravou nela um `OAuth2AuthenticationToken` e o `CurrentUserProvider` espera um `CurrentUser`.
- E-mail de conta local não entra direto: um `linkToken` (memória, 10 minutos, guarda `externalId` e `sub`, não o e-mail) exige a senha (e o TOTP) para vincular; vincular apaga a senha e sobe o `credentials_version`. Conta vinculada entra **sem TOTP**: o segundo fator é o Google.

### Modo demonstração

`web-budget.demo-mode.enabled` (`DEMO_MODE_ENABLED`) é garantido no server: **toda ação nova que trancaria a conta compartilhada ou mexeria na configuração da instância passa pelo `DemoModeGuard`** (`assertNotDemoMode()` ou `assertNotProtectedAccount(email)`), que responde `403` `demo_mode`. Em demo nenhum e-mail sai. Anda junto com `TOTP_REQUIRED=false`, senão ninguém entra.

### Limites de tentativa

Login, cadastro, esqueci a senha, TOTP e troca de senha têm contadores em memória (`AttemptLockoutTracker`; um limitador novo estende `AttemptLimiter`, e só o `TotpAccountAttemptLimiter`, que solta a reserva à mão, fica à parte): bloqueio progressivo, dobrando a cada vez até 32×, e um sucesso zera as falhas e devolve só a própria vaga. O expurgo existe porque as chaves (e-mail, IP) são escolhidas pelo atacante e o mapa não pode crescer sem limite. Os limitadores (`LoginAttemptLimiter`, `IpAttemptLimiter`, `RegistrationAttemptLimiter`, `RecoveryAttemptLimiter`, `TotpAttemptLimiter`, `TotpAccountAttemptLimiter`, `PasswordChangeAttemptLimiter`) têm máximos, durações e janelas em `SecurityProperties` (`web-budget.security.*`). As chaves: `LoginAttemptLimiter` e `TotpAttemptLimiter`, e-mail (minúsculo, sem espaços) + IP; `IpAttemptLimiter`, o IP, inclusive para e-mails que não existem; `RegistrationAttemptLimiter` e `RecoveryAttemptLimiter`, o IP, e contam **toda** tentativa, não só as falhas (menos a recusada com `server_busy`); `TotpAccountAttemptLimiter` e `PasswordChangeAttemptLimiter`, o `externalId` do usuário.

- O login checa o IP e o par e-mail+IP **antes** de buscar o usuário e de gastar o BCrypt. Uma falha de credencial soma no par e no IP; cada código TOTP errado soma no par, na conta e no IP. Um sucesso apaga só o par; `account-disabled` não conta como falha; uma senha certa não zera o contador do TOTP.
- O TOTP tem também um limite **por conta**, sem o IP, porque quem tem a senha e vários endereços ganharia palpites sem fim; o preço é poder trancar o dono. A tentativa é reservada antes, para requisições paralelas não passarem do teto (o mesmo vale para o login, por e-mail+IP e por IP, e para a troca de senha, pelo `reserve`), e a janela é de 24h porque com uma curta quem espera entre rajadas nunca é bloqueado. O reset do TOTP pelo admin apaga o contador.
- **O IP vem do `ClientIpResolver`.** Com `trusted-proxy-count: 0` (padrão) é o `remoteAddr`, e o `X-Forwarded-For` é ignorado, porque o cliente o forja; com `N > 0` o resolver lê todas as linhas do `X-Forwarded-For`, acrescenta o `remoteAddr` e toma a entrada `N` contando de trás para a frente (a que o proxy mais externo de confiança anexou); cadeia mais curta que `N`, ou entrada que não parece um IP, cai no `remoteAddr`. **Não deixe o Tomcat e o resolver tirarem proxies da mesma cadeia**: com o `RemoteIpValve` do `prod`, o resolver fica em `0`; se o proxy só anexa ao `X-Forwarded-For`, aponte o `remote-ip-header` para um header que ninguém manda e use `CLIENT_IP_TRUSTED_PROXY_COUNT` (no `railway`, `2`: o nginx do client e a borda; se o Railway mudar o número de saltos, ajuste). O valve só confia em rede privada; um proxy fora dela exige `server.tomcat.remoteip.internal-proxies`, senão todo mundo vira o mesmo IP e se bloqueia junto.

### O que a sessão guarda e o que o banco decide

O `CurrentUser` da sessão é só uma foto do login e alimenta apenas as regras de caminho: uma role **acrescentada** vale no próximo login, e uma **removida** continua passando por elas até a sessão acabar. Quem decide é a leitura viva:

- **`CurrentUserProvider.getCurrentUser()`** relê o usuário **por `externalId`** (um e-mail apagado e recadastrado é outra conta): sem sessão `401` `unauthenticated`; conta apagada, inativa ou com `credentials_version` diferente `401` `session-revoked`; não `APPROVED` `403` `pending_approval`. O `getSessionUser()` não checa a aprovação (é o do `GET /auth/session`).
- **Toda rota de negócio leva `@RequiresRole(Role.X)`** (responde `403` `forbidden`). Sem ela, o controller só tem a barreira do caminho, que **não enxerga bloqueio, remoção de role nem troca de senha**. O `RequiresRoleCoverageTest` falha se faltar; ficam de fora só `auth/**`, `accounts/**` e o `error-probe` de teste, e uma rota pública nova entra na lista dele de propósito.
- **`credentials_version` sobe em toda troca de senha, no repositório**: `UserRepository.updatePassword` é o único jeito de gravar a senha. Bloquear, desativar e vincular o Google também o sobem.

### Erros de segurança

`401` e `403` saem como `ProblemDetail` com `error`: `unauthenticated`, `invalid-credentials`, `account-disabled`, `session-revoked`, `forbidden`, `invalid-csrf-token` e `pending_approval`. Os códigos que o client compara pelo literal são snake_case (`pending_approval`, `too_many_*`, os do TOTP, `server_busy` e `demo_mode`); os demais, kebab-case.

### CSRF: ligado

**Decisão: o CSRF fica ligado** (`http.csrf { csrf -> csrf.spa() }`, pelo configurador Java, fora do DSL do Kotlin, que não tem `spa()`), com o cookie `XSRF-TOKEN` legível pelo JavaScript: o token cobre o que o `SameSite=Lax` não cobre (subdomínios). Toda requisição que não é `GET`, `HEAD`, `OPTIONS` ou `TRACE` precisa do header `X-XSRF-TOKEN`, **inclusive as anônimas**, senão `403` `invalid-csrf-token` (antes da autorização, nunca `401`). O `RequestCache` é o `NullRequestCache`, para um `401` anônimo não criar sessão.

## Acesso a dados

Os dados são compartilhados entre todos os usuários: quem vê ou muda o quê é decidido só pelas roles (`ADMINISTRATION`, `REGISTRATION`, `FINANCIAL` e `DASHBOARDS`). As consultas não filtram por usuário, e as tabelas de negócio não têm dono.

## Migrations

O Liquibase evolui o schema na subida. O master é `src/main/resources/db/changelog/db.changelog-master.xml`, e os changelogs vivem em `changes/<ano>/<mês>/`. O DDL é SQL puro em `<sql>`, uma tabela por changeset, com cada constraint nomeada; o `financial` atual vem do `21-1000` em diante. Corrigir uma esquisitice herdada da v4 é um changelog novo. Constraints redundantes vão num `ALTER TABLE`, porque o Postgres descarta em silêncio a repetida dentro do `CREATE TABLE`. Dados de teste não vão no changelog.

**Nunca edite um changelog já integrado**, nem para acrescentar um changeset: o checksum quebra a subida ou o SQL novo é pulado em silêncio. Crie um arquivo novo:

- `db/changelog/changes/<ano>/<mês>/<DD-HHMM>-<descrição>.xml`, com o `<include>` no fim do master e `relativeToChangelogFile="false"`.
- Ids `<DD-HHMM>-<n>` a partir de 1; changesets do Claude usam `author="${claude}"`; cada um traz o seu `<rollback>`.

**Merge com o master em conflito:** mantenha os dois `<include>`, na ordem do caminho completo (`<ano>/<mês>/<DD-HHMM>`), nunca renomeie um changelog que já está na `main` ou em outra branch, confira o fim com `tail` e rode os testes, porque um changelog fora de ordem só falha ao subir o banco.

## Codegen do jOOQ

As classes do jOOQ são geradas no build a partir do changelog e não vão para o git, então **o `build` precisa do Docker na primeira compilação e sempre que um changelog muda**. A geração é pulada enquanto o digest dos changelogs não muda (`./gradlew clean` força). O aviso `Ambiguous key name` para `fk_parent_on_cost_centers` é esperado.

## Testes e cobertura

- **Testes de integração rodam contra Postgres real (Testcontainers), sem MockK nem mock de objetos.** O Docker precisa estar ligado. `maxParallelForks = 4` evita disputa no Docker.
- **Todo teste de integração parte de `BaseContextTest`** (servidor de verdade, porque o MockMvc não devolve o cookie de sessão; perfil `test`; os `@TestConfiguration` de apoio já importados, inclusive o do Gravatar). Quem chama a API estende `BaseIntegrationTest`, que começa cada teste logado; teste de serviço ou de repositório estende `BaseContextTest`, sem login. O e-mail começa sem servidor: a classe que confere e-mail declara `override val checksMail = true` (sem isso, ler o `greenMail` falha), e antes de cada teste dela o e-mail é gravado ligado no GreenMail e depois é apagado; quem precisa sem servidor ou desligado chama `clearMailSettings()` ou `mailSettingsService.updateEnabled(false)` dentro do teste, porque o `@Sql` roda antes do `@BeforeEach` da base.
- **O contexto é compartilhado: não use `@DirtiesContext` nem configuração por classe.** As exceções são os contextos `@TotpAndGoogleEnabled` (as classes que estendem `BaseTotpTest`, `GoogleAuthenticationTest` e `OAuthAuthorizationSessionSecurityTest`, com `loginBeforeEach()` sobrescrito), `@DemoModeEnabled` (`DemoModeTest`, que também sobrescreve `saveGreenMailSettings()`) e o do `RailwayProxyHeadersTest`.
- **Contar consultas usa o `queryCounter` da base** (`reset()`, depois `selectsOn`/`updatesOn`), nunca `@MockitoSpyBean` ou `@MockitoBean`, que criam outro contexto. É heurística sobre o `FROM` do SQL: não conta joins nem CTEs.
- **Google é simulado chamando o `GoogleLoginSuccessHandler` direto** com um `OAuth2AuthenticationToken`. Nenhum teste fala com o Google nem usa credencial real.
- **A autenticação é login real**, pelos helpers da base: no `BaseIntegrationTest` cada teste começa como o admin, e há `authenticateWithRoles`, `authenticateAnonymously`, `authenticateAs` e `login`. O header `X-Test-Skip-Csrf-Token` desliga o CSRF automático, para testar o `403`.
- **Limite de tentativa:** todo teste chega de `127.0.0.1` e o contexto é compartilhado, então cada teste de limite manda o próprio `X-Forwarded-For` (`203.0.113.x`, `198.51.100.x`, **um IP por teste**), planta as falhas nos limitadores e lê o máximo do `SecurityProperties`. O que depende do tempo é teste unitário com o `MutableClock`.
- **E-mail:** `GreenMail` com porta dinâmica (nunca fixa), no bean `greenMail`.
- **Dados de teste são SQL em `src/test/resources/sql/<módulo>/`.** O `clear-tables.sql` preserva as quatro roles e o admin; um módulo novo traz o seu. Usuários e roles de teste referenciam as roles do changelog pelo nome, sem ids fixos de coluna de identidade. No `financial`, os dados de `registration` estão em `create-registration-data.sql` (ids de 9101 em diante), o `clear-tables.sql` roda antes **e depois** (`AFTER_TEST_METHOD`), para as chaves estrangeiras não travarem outro módulo, e cada tabela nova do `financial` entra nesse arquivo, antes das linhas de `registration`. Os OFX de teste são sintéticos.
- Um controller só de teste (como o `ErrorProbeController`) fica em `src/test/kotlin`.

O `koverVerify` (também no `check`) impõe os pisos do `build.gradle.kts`. **Os pisos de LINE, INSTRUCTION e BRANCH são 90.** Um teste confere um comportamento que a API ou outra parte do código percebe; não se escreve teste só para cobrir uma linha ou um ramo. O ramo `totp.required = false` do vínculo com o Google não tem como ser exercido.

## Manutenção deste arquivo

Um PR só acrescenta aqui uma regra, armadilha ou convenção que vale para mais de um endpoint; a descrição de um endpoint fica na issue, no código e nos testes. Um PR que muda uma regra daqui atualiza a regra no mesmo PR. Uma descrição que o código desmentiu é apagada, não corrigida.
