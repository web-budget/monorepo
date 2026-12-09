# CLAUDE.md

Este arquivo orienta o Claude Code no `server/`, o backend do webBudget: Kotlin 2.4, Spring Boot 4.2, Java 25 e Gradle, com o código no pacote `br.com.webbudget.server`. As regras do repositório inteiro (issues, branches, PRs, idioma e comentários no código) estão no `CLAUDE.md` da raiz e valem aqui também.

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

A classe do `main` é `Application` (`Application.kt`). A imagem sai por Cloud Native Buildpacks (sem Dockerfile), no builder `bellsoft/buildpacks.builder:musl` com Java 25, e o `bootJar` se chama `server.jar`. O `bootBuildImage` depende do `bootJar` e portanto do `jooqCodegen`, então também precisa do Docker. A imagem **não fixa o fuso da JVM**: o "hoje" do financeiro vem de `LocalDate.now()`, e o fuso é o da variável `TZ` do container. O builder da BellSoft não inclui o buildpack `image-labels`, então o `build.gradle.kts` o acrescenta à lista `buildpacks` para que o `BP_OCI_SOURCE` grave a label `org.opencontainers.image.source`, que liga o pacote do `ghcr.io` ao repositório. O `.github/workflows/release.yml` e o `build-from-source/` (do repositório `web-budget/docker`) passam o `--imageName` com o nome e a tag certos.

O `spring-boot-docker-compose` é uma dependência `developmentOnly` ligada ao `compose.yaml`, então o `bootRun` sobe sozinho o Postgres (`webbudget-postgres`, `postgres:18-alpine` na porta 5433, banco `webbudget`, usuário e senha `sa_webbudget`) e o Maildev (`webbudget-maildev`, SMTP na 1025, sem usuário nem senha, e interface em `http://localhost:1080`). O Docker precisa estar ligado, mas não é preciso rodar `docker compose up` à mão. O e-mail só sai depois que o administrador salva e liga o servidor SMTP na tela de E-mail em Configurações (no dev, `localhost`, porta `1025`, segurança `NONE` e sem usuário); a configuração fica no volume do Postgres de dev. O Compose só entra no `bootRun`: os testes sobem o próprio Postgres pelo Testcontainers.

O `application.yaml` lê a porta de `APPLICATION_PORT` (padrão `8085`) e o banco de `DATABASE_URL` (padrão `localhost:5433/webbudget`, sem o prefixo `jdbc:postgresql://`, que o próprio arquivo acrescenta), `DATABASE_USER` e `DATABASE_PASSWORD` (padrão `sa_webbudget`). O Actuator expõe só `health` e `info`, em modo `read_only`. O banner do jOOQ fica desligado com `logging.level.org.jooq.Constants: off`.

**Profiles.** Além do `application.yaml` (que vale para todos), há um arquivo por profile:

| Profile | Arquivo | O que muda |
|---|---|---|
| `dev` | `src/main/resources/application-dev.yaml` | Log `debug` para `br.com.webbudget` e `web-budget.security.totp.required: false` (o login não pede TOTP). |
| `prod` | `src/main/resources/application-prod.yaml` | `server.request.header.forwarded.strategy: web-server` e `server.tomcat.remoteip.remote-ip-header` (`REMOTE_IP_HEADER`, padrão `X-Real-IP`), para o Tomcat enxergar o https e o IP real atrás do proxy. O TOTP continua obrigatório (`TOTP_REQUIRED`, padrão `true`). |
| `railway` | `src/main/resources/application-railway.yaml` | Usado junto com o `prod` (`SPRING_PROFILES_ACTIVE=prod,railway`; o `railway` vem depois e sobrepõe o `prod`), na demo do Railway: `web-budget.demo-mode.enabled: true`, TOTP não obrigatório, `server.address: '::'` (a rede privada do Railway é IPv6), as temporizações do Hikari para o Postgres do Railway, e o IP do visitante pelo `X-Forwarded-For` (veja [Limites de tentativa](#limites-de-tentativa)). |
| `test` | `src/test/resources/application-test.yaml` | Limites de tentativa em 1000, `totp.required: false`, log `debug`, chave de cifra do e-mail de teste, agendador desligado (`scheduling.enabled: false`), senha do admin inicial fixa e `client-ip.trusted-proxy-count: 1`. Só os testes ativam. |

O `bootRun` ativa o `dev` por padrão (`SPRING_PROFILES_ACTIVE`, definido na tarefa `bootRun` do `build.gradle.kts` só quando a variável não existe no ambiente), e o `test` e o `build` não são afetados. Para subir com outro profile, defina a variável ou passe o argumento, que vence a variável:

```bash
SPRING_PROFILES_ACTIVE=prod ./gradlew bootRun                    # profile prod, com o TOTP obrigatório
./gradlew bootRun --args='--spring.profiles.active=prod'         # o mesmo, pelo argumento
```

No Railway o server fica atrás do proxy de borda e do nginx do client, que manda `X-Forwarded-For` com o IP do visitante seguido do da borda. O `railway` tira o `RemoteIpValve` dessa cadeia (`remote-ip-header: X-Unused-Remote-Ip`, um header que ninguém manda) e deixa o `ClientIpResolver` contar os dois proxies, o nginx (o `remoteAddr`) e a borda (`CLIENT_IP_TRUSTED_PROXY_COUNT`, padrão `2` neste profile): o IP que conta é o do visitante, e um endereço que o visitante ponha no início do `X-Forwarded-For` não o troca. Se o Railway mudar o número de saltos, o IP do log deixa de ser o do visitante: ajuste a variável.

O Kover pendura o `koverVerify` no `check`, então o `build` já falha quando a cobertura fica abaixo de um piso. O CI roda `./gradlew koverXmlReport koverVerify` no job `test-server`; antes de abrir um PR que mexe no `server/`, rode o mesmo comando localmente.

**O build não ganha warning novo.** Um `w:` do compilador, como uma depreciação, é corrigido no mesmo PR que o trouxe (por exemplo `HttpStatus.UNPROCESSABLE_CONTENT` no lugar do `UNPROCESSABLE_ENTITY`).

**Compilador Kotlin sem memória.** Com várias sessões compilando ao mesmo tempo, o compilador pode morrer com `OutOfMemoryError: GC overhead limit exceeded`. Repita o comando com `-Pkotlin.daemon.jvmargs=-Xmx3g`; se ainda falhar, use `--no-daemon -Dorg.gradle.jvmargs=-Xmx4g -Pkotlin.compiler.execution.strategy=in-process` (no PowerShell, com cada `-D` e `-P` entre aspas). Nunca `./gradlew --stop`, que mata os daemons das sessões irmãs.

**Nunca use a porta 8085 para verificar algo**: ela é do servidor de desenvolvimento do usuário (regra do `CLAUDE.md` da raiz). Suba uma instância descartável em outra porta com `./gradlew bootRun --args='--server.port=18085'`. Ao terminar, mate a JVM da aplicação pelo PID (parar a tarefa do Gradle deixa o processo escutando na porta) e derrube com `docker compose down` só os contêineres que não estavam de pé antes; os outros são do usuário.

## Stack

As versões estão no `build.gradle.kts`; aqui só o que ele não diz sozinho:

- Kotlin com `-Xjsr305=strict` e `-Xemit-jvm-type-annotations`, Java 25 e Gradle do wrapper. Spring Boot 4 com `webmvc` (servlet, não WebFlux) e threads virtuais ligadas.
- `oauth2-client` só serve ao login com Google. `org.thymeleaf:thymeleaf-spring6` é só dos e-mails, sem o starter. O `spring-data-commons` é explícito para `Pageable` e `PagedModel`.
- PostgreSQL 18 (`postgres:18-alpine`), tanto no `compose.yaml` quanto no Testcontainers.
- O plugin `org.jooq.jooq-codegen-gradle` gera as classes Kotlin das tabelas no build (veja [Codegen do jOOQ](#codegen-do-jooq)).
- Jackson 3 (`tools.jackson.module:jackson-module-kotlin`), `kotlin-logging-jvm` (`KotlinLogging.logger {}`), TOTP (`dev.samstevens.totp`) e QR code (`zxing`) nas versões do investlog.
- O Gravatar é a única chamada HTTP de saída do server: passa pelo `GravatarClient` (`HttpGravatarClient`, com o cache do `AvatarService`), e os testes de integração usam o falso da `GravatarTestConfiguration`, importada pelo `BaseIntegrationTest`, nunca a rede.
- Kover para cobertura. Nos testes, GreenMail recebe os e-mails e o `RestTestClient` chama a API (veja [Testes e cobertura](#testes-e-cobertura)).

## Convenções de código

**Nada de nomes abreviados.** Use nomes completos e descritivos em todo lugar: variáveis, parâmetros, iteradores de laço e aliases de tabela no SQL.

| Evite | Use |
|---|---|
| `val w = WALLETS.as("w")` | `val wallets = WALLETS.as("wallets")` |
| `val cc = COST_CENTERS.as("cc")` | `val costCenters = COST_CENTERS.as("cost_centers")` |
| `qty`, `pct`, `amt`, `cnt` | `quantity`, `percentage`, `amount`, `count` |
| `for (m in movements)` | `for (movement in movements)` |

A regra vale tanto para o nome da variável em Kotlin quanto para a string do alias passada ao `.as()`.

**Parâmetros de construtor nunca levam anotação na mesma linha.** `@Value(...)`, `@OnCreateValidation` ou qualquer outra anotação fica na linha de cima do `private val`/`val`. Parâmetros de função (não de construtor) podem manter a anotação na mesma linha, por exemplo `fun findById(@PathVariable id: UUID)`.

**`@Value` usa o prefixo de interpolação `$$` do Kotlin**, não o antigo escape `"\${...}"`: `@Value($$"${spring.application.name}")`.

**Controllers REST sempre retornam `ResponseEntity<T>`, nunca usam `@ResponseStatus`.** Use `ResponseEntity.ok(...)`, `.status(HttpStatus.CREATED).body(...)` ou `.noContent().build()` (tipado como `ResponseEntity<Void>` nas respostas sem corpo).

**`@RequestParam` e `@PathVariable` com um conjunto fixo de valores são tipados como o próprio enum, nunca como `String`.** O Spring converte a string crua para o enum (pelo nome da constante), então um valor inválido responde 400 antes de o método do controller rodar, sem validação manual.

**Toda classe `@Service` que acessa o banco leva `@Transactional(readOnly = true)`**, e cada método de escrita acrescenta o seu próprio `@Transactional`. Um serviço que não toca o banco (como o `TotpService`) não leva.

**Instâncias de `KotlinLogging` se chamam `logger`, não `log`**: `private val logger = KotlinLogging.logger {}`. Cuidado: uma classe que estende um tipo base do Spring com um campo protegido `logger` ou `log` próprio (por exemplo `ResponseEntityExceptionHandler`) faz esse membro esconder a propriedade de arquivo de mesmo nome. As chamadas caem na sobrecarga errada e falham com um erro de compilação confuso, `Argument type mismatch: () -> String vs Throwable!`. Quando isso acontecer, qualifique a propriedade de arquivo por completo na chamada (`<pacote>.logger.error(exception) { }`). A exceção é o `ExceptionHandlerAdvice`, que chama a propriedade de arquivo de `log` justamente para não colidir com o `logger` herdado.

**A ordem dos membros segue as convenções oficiais do Kotlin, com o `companion object` por último**: propriedades e blocos `init`, depois construtores secundários, depois métodos e por fim o `companion object`. Um tipo aninhado fica perto do código que o usa. Nenhum linter confere isso; a conferência é na revisão.

**Nem toda funcionalidade precisa de um `@Service`.** Se um método de controller só chamaria um método de repositório e devolveria o resultado sem mudança, dispense o serviço e faça o controller chamar o repositório direto. Só crie um `@Service` quando houver trabalho de verdade entre o repositório e a resposta: transformar o resultado, regras de negócio (validadores, orquestração de vários passos, efeitos colaterais) ou chamadas a outros serviços.

**O "hoje" do financeiro é `LocalDate.now()`, lido na borda** (controller, mapper, agendador); o que calcula com ele recebe o `today` como parâmetro (como `FinancialPeriod.isExpired(today)`, os métodos de `Compartment` e o `DueDateNoticeService.sendDaily(today)`), para o teste fixar o dia, porque o contexto de teste compartilhado não troca o relógio. O `Clock` injetado (`ClockConfiguration`) é só dos componentes de tempo corrido (os limitadores, o `GoogleLinkTokenStore` e o `CookieOAuth2AuthorizationRequestRepository`), testados com o `MutableClock`.

## Arquitetura

O código vive em três camadas, sob `br.com.webbudget.server`:

| Pacote | O que fica nele |
|---|---|
| `application/` | Controllers, payloads (requisição e resposta) e mappers. Nenhuma regra de negócio. |
| `domain/` | Serviços, entidades, validadores, exceções, e-mails (`mail/`) e o usuário da sessão (`security/`). Todas as regras de negócio. |
| `infrastructure/` | Configuração do Spring (`config/`, com `security/` e `bootstrap/`) e repositórios (`repository/`, com os utilitários do jOOQ `Conditions.kt`, `Paging.kt` e `OptimisticLocking.kt` na raiz). Usada pelas outras duas camadas. |

Dentro de cada camada, o código se divide pelas áreas da v4, que são também os schemas do banco: `administration`, `registration` e `financial` (por exemplo `application/controllers/registration`, `domain/services/financial`, `infrastructure/repository/administration`). O que é transversal (autenticação e contas, tratamento de erros, `exceptions/`, `mail/`, `security/`, os qualifiers de validação) fica na raiz da camada, sem pasta de área. Não existem pacotes planos por funcionalidade: todo código novo entra numa das três camadas. Elas seguem o Domain Driven Design e não mudam: o investlog serve de referência para enxugar código, nunca para reorganizar pacotes por feature.

### Validadores

As regras de negócio que precisam ser conferidas antes de gravar seguem o padrão de validadores da v4, em `domain/validators/`:

- `BusinessValidator<T>` é uma `fun interface` com um único `fun validate(value: T)`, que lança uma exceção de domínio quando a regra é violada.
- Cada entidade tem a sua interface, por exemplo `interface WalletValidator : BusinessValidator<Wallet>`, e cada regra é um `@Component` que a implementa.
- As anotações `@OnCreateValidation`, `@OnUpdateValidation`, `@OnDeleteValidation` e as das operações do financeiro (`@OnSaveValidation`, `@OnPayValidation`, `@OnUndoPaymentValidation`, `@OnMoveValidation`, `@OnCloseValidation`, `@OnReopenValidation`, `@OnUndoValidation`, `@OnBatchPayValidation`, `@OnBatchPayInvoiceValidation`) são `@Qualifier`s. Cada validador declara em quais operações roda, com uma ou mais delas na classe. Quando a ordem importa (um código de erro antes de outro), os validadores levam `@Order`.
- O serviço recebe as listas pelo construtor e roda a lista certa antes de cada gravação:

```kotlin
@Service
@Transactional(readOnly = true)
class WalletService(
    private val walletRepository: WalletRepository,
    @OnCreateValidation
    private val creationValidators: List<WalletValidator>,
    @OnUpdateValidation
    private val updateValidators: List<WalletValidator>
) {

    @Transactional
    fun create(wallet: Wallet): UUID {
        creationValidators.forEach { it.validate(wallet) }
        ...
    }
}
```

Uma regra nova é um validador novo com a anotação certa, não um `if` a mais no serviço.

### Persistência com jOOQ

Os repositórios são classes `@Repository` com o `DSLContext` injetado, em `infrastructure/repository/<módulo>/`, sobre as tabelas de `br.com.webbudget.server.jooq`. Não existe `JpaRepository`, `Specification` nem camada ORM. As regras:

- **Entidades são classes Kotlin simples** em `domain/entities/<módulo>/`, sem anotação de persistência e herdando de `PersistentEntity` (`id`, `externalId`, `version`, `createdOn`, `lastUpdate`). Não use `data class` em entidades que se referenciam (`toString` e `hashCode` recursivos). As relações são carregadas explicitamente pelo repositório, numa consulta só para a página inteira (como `GrantRepository.findByUserIds`), e nunca por lazy-load.
- **Aliases com nome completo**, como no resto do código: `val users = USERS.as("users")` nas consultas. `INSERT`, `UPDATE` e `DELETE` usam a tabela sem alias.
- **Quem preenche os campos de controle é o repositório**: `externalId` (`UUID.randomUUID()`), `version = 0` e `createdOn` na inserção, `lastUpdate` e `version + 1` na atualização. O `INSERT ... RETURNING` e o `UPDATE ... RETURNING` devolvem a linha, e o repositório devolve a mesma entidade preenchida pelo `restore(...)`.
- **Controle otimista de `version` no `UPDATE`**: `UPDATE ... WHERE id = ? AND version = ?`. Nenhuma linha atualizada lança `concurrentUpdate()` (`OptimisticLocking.kt`), um `DomainException.conflict` com o erro `concurrent-update` e status 409. Todo `update` de repositório novo segue isso. Uma transição de status é `UPDATE ... WHERE status = ?` (como `UserRepository.updateStatus` e `InvoiceRepository.updateStatus`).
- **Tabelas de linha única** (`administration.instance_settings` e `administration.mail_settings`) têm `id` fixo em 1 por check, não têm `version` nem `external_id`, não herdam de `PersistentEntity` e gravam por upsert ou `UPDATE ... WHERE id = 1`. Um parâmetro novo da instância é uma coluna nova.
- **Os filtros que a v4 fazia com `Specification` viram `Condition` do jOOQ montado dentro do repositório**, a partir de parâmetros simples (`filter: String?`, `active: Boolean?`). Quando a listagem tem muitos filtros (no `financial`), o repositório recebe um `data class` `XxxCriteria` declarado no próprio arquivo dele, que o controller preenche a partir do filtro do payload. O payload de filtro não conhece jOOQ.
- **Exclusões que o JPA fazia em cascata são explícitas no serviço**: apagar um usuário apaga antes os grants, os dispositivos confiáveis e as tentativas de ativação e de recuperação.
- As consultas `existsBy...` do jOOQ (`dsl.fetchExists`) substituem os `findBy...` que os validadores usavam só para checar existência. Quando a checagem também roda na atualização, o método recebe `excludingExternalId: UUID? = null` e usa `Field<UUID?>.excluding(...)` (`Conditions.kt`): sem id (registro novo) a condição não filtra nada, então o validador não precisa de um ramo `isSaved()`. Não crie um par `existsByX`/`existsByXAndExternalIdNot`.
- **Um módulo que referencia dados de outro lê uma projeção pequena, não a entidade do outro módulo.** O `financial` lê o que precisa de `registration` pelas classes `*Reference` de `domain/entities/financial/MovementReferences.kt`, resolvidas pelo `externalId` no `MovementReferenceRepository`, com jOOQ direto nas tabelas do outro módulo; um id desconhecido vira `ResourceNotFoundException` (`404`) no mapper.
- **Leituras e relatórios saem de views do banco sempre que possível**, como no investlog: a view, criada num changelog, entrega as linhas prontas, com a regra de soma num lugar só, e o repositório jOOQ só filtra e agrega sobre ela. O que depende de parâmetro (ano, período, janela, os N maiores) fica na consulta. O codegen do jOOQ já gera as classes das views (o `PostgresDatabase` não tem includes nem excludes). A especificação de um endpoint de leitura nomeia as views que ele usa. As views de hoje estão em [Financeiro: regras transversais](#financeiro-regras-transversais).
- **Estados derivados se calculam, nunca se gravam**: o `expired` do período (`FinancialPeriod.isExpired(today)`: aberto com a data final no passado) e o `overdue` do movimento (aberto com vencimento no passado) saem das consultas e das views.

### Paginação

`infrastructure/repository/Paging.kt` concentra o padrão, e o `WebMvcConfiguration` liga o `@EnableSpringDataWebSupport` que resolve o `Pageable` dos controllers:

- `pagedModelOf(content, pageable, total)` devolve o `PagedModel<T>` que o repositório retorna. O JSON sai como `content` mais `page { size, number, totalElements, totalPages }`, o mesmo da v4.
- `PagedModel<T>.map { }` converte as entidades em views no controller, sem o repositório conhecer o payload.
- `Pageable.toOrderBy(sortable, createdOn, id, defaultOrder)` traduz o `sort` da requisição para colunas conhecidas (um `Map<String, Field<*>>` por repositório) e sempre acrescenta o desempate `id desc`, então a ordem é determinística. Propriedades de `sort` desconhecidas são ignoradas. O quarto parâmetro, opcional, troca o `created_on desc` padrão por outra ordem.
- **Regra de produto para toda listagem: sem `sort`, a ordem é pela data de criação, do mais recente para o mais antigo** (`created_on desc`, desempate `id desc`), e a listagem **sempre aceita `name` em `sort`**. Todo repositório paginado novo declara `name` e `createdOn` no mapa `sortable` e chama `toOrderBy(sortable, tabela.CREATED_ON, tabela.ID)`. Uma listagem não paginada que serve de lista ao usuário segue a mesma ordem; listas auxiliares (roles, dispositivos confiáveis, tentativas) ficam como estão. **Se um recurso listado não tiver o campo `name`, a ordenação alternativa se decide com o usuário: pare e pergunte, não escolha uma coluna por conta própria.** As exceções já decididas são as listagens sem `name` (transferências, movimentações de cofrinho e conciliações de carteira, em que um `sort=name` cai na ordem padrão) e as linhas de uma importação, que mantêm a ordem do arquivo pelo `defaultOrder`. O `ListingSortOrderTest` confere a ordem padrão e o `sort=name` de cada listagem.
- **O `sort=name` ignora acento e caixa**: o `toOrderBy` ordena a propriedade `name` por `lower(unaccent(coluna))` (`withoutAccentsAndCase()`, em `Conditions.kt`), porque o Postgres da imagem alpine compara os bytes e poria "Conta de luz" antes de "Conta de água". Um repositório novo declara a coluna `name` crua no `sortable` e deixa o `toOrderBy` aplicar a chave; não monte `lower(unaccent(...))` à mão. A extensão `unaccent` entra por changelog. Sem índice por enquanto: o `unaccent` é `STABLE`, então um índice de expressão pediria uma função `IMMUTABLE` própria, e o volume ainda não pede.
- **A busca textual dos filtros usa `containsIgnoringAccents`** (`Conditions.kt`), que também escapa `%` e `_`, nunca `containsIgnoreCase` direto: "agua" acha "Água".
- A contagem é `dsl.fetchCount(tabela, condição)` com a mesma condição da página.

### Rotas e erros

- **Todo `@RestController` sai sob `/private/{version}`**: o `WebMvcConfiguration` acrescenta o prefixo a todo controller (versionamento por segmento, `v1` como padrão). O `@RequestMapping` do controller leva só o caminho do módulo, por exemplo `@RequestMapping("/administration/users")`, que responde em `/private/v1/administration/users`. O `Location` de um `201` já sai com o prefixo.
- **Erros são `ProblemDetail` (RFC 7807)**, produzidos pelo `ExceptionHandlerAdvice` (uma subclasse de `ResponseEntityExceptionHandler`). O código de máquina fica na propriedade **`error`** (por exemplo `field-validation-failed`, `resource-not-found`, `concurrent-update`; a lista completa está em `domain/exceptions/ErrorCodes.kt`), e `parameters` leva os valores de contexto, por exemplo o mapa campo → código das violações de validação (`422`) ou a propriedade em conflito (`409`). A v4 chamava o campo de `code`; o client lê `error`. Os códigos são kebab-case, menos os snake_case de [Erros de segurança](#erros-de-segurança).
- As exceções de domínio são `DomainException` (regra violada, `400` por padrão, `DomainException.conflict(...)` para `409`) e `ApplicationException` (`ResourceNotFoundException` é `404`). Os códigos de domínio ficam em `domain/exceptions/ErrorCodes.kt`, e os códigos das mensagens de validação de campo (`is-null-or-blank` e afins) em `application/payloads/ErrorCodes.kt`. **Toda anotação de validação em `application/payloads` usa uma constante desse `ErrorCodes` no `message` (`@field:Email(message = EMAIL_IS_INVALID)`), nunca texto solto nem a mensagem padrão do Jakarta**, para o mesmo erro sair com o mesmo código em toda a API; o `PayloadValidationMessagesTest` varre os payloads e falha se alguma anotação fugir da regra, e um código novo entra no `ErrorCodes` antes de ser usado. `IllegalArgumentException` e erros de acesso a dados respondem `400` genérico, e qualquer outra exceção `500` genérico. **Uma violação de integridade (`DataIntegrityViolationException`) escolhe o código pelo `SQLState` da causa SQL**: `23503` (chave estrangeira) é `400` `data-integrity-violation`, `23505` (chave única) é `409` `duplicated-record` e qualquer outro é `400` `bad-request`. Em todos os casos a mensagem real só vai para o log. **Um deadlock ou falha de trava pessimista (`PessimisticLockingFailureException`, `SQLState` `40P01`) responde `409` `concurrent-update`**, como o conflito otimista de `version`, e o client pode repetir a operação; quem trava linhas com `FOR UPDATE` ou `FOR NO KEY UPDATE` (como o `CostCenterRepository.lockHierarchy`) trava em ordem crescente de `id`. Um `AccessDeniedException` ou `AuthenticationException` é relançado para o Spring Security tratar.
- **Status herdados da v4, de propósito**: `DELETE` e `PATCH` sem corpo respondem `200` (`ResponseEntity<Void>`), não `204`; `POST` responde `201` com `Location`; validação de corpo responde `422`. As únicas respostas `204` são a troca da própria senha (`PATCH /auth/password`) e o e-mail de teste (`POST /administration/mail-settings/test`), que nasceram depois da v4.
- **O `JacksonConfiguration` define a leitura dos payloads**: strings são aparadas e viram `null` quando vazias ou só com espaços (então `""` cai em `is-null-or-blank` e não em erro de formato), enum desconhecido vira `null`, propriedades desconhecidas são ignoradas e `null` não é serializado. Um campo que o client lê pela presença leva `@field:JsonInclude(JsonInclude.Include.ALWAYS)` para sair como `null` (os views dos dashboards e alguns de movimento e recorrente). Um campo que não pode ser aparado, como uma senha, usa o `UntrimmedStringDeserializer`.
- **O `SecurityConfiguration` traz as regras de caminho** por role de área sob `/private/v1` (`/administration` para `ADMINISTRATION`, `/registration`, `/financial` e `/dashboards` para as roles de mesmo nome) e a lista das rotas públicas (as de entrada em `/private/v1/auth/`, `/private/v1/accounts/**`, as do OAuth2 e o `health` e o `info` do Actuator); o resto é autenticado. O `UserDetailsService` é um `InMemoryUserDetailsManager` vazio só para o Spring Boot não gerar um usuário com senha aleatória. As roles são autoridades `ROLE_<NOME>`. O resto da segurança está em [Autenticação e autorização](#autenticação-e-autorização).
- **O admin inicial** (`admin@webbudget.com.br`, `APPROVED`, com todas as roles) é criado na subida pelo `AdminUserBootstrap` quando não existe. A senha vem de `ADMIN_DEFAULT_PASSWORD` (`web-budget.security.admin-default-password`); se a variável não existir ou vier vazia, o bootstrap gera uma senha aleatória que sai só no log, e não há senha padrão fixa.

### Eventos e transações

- **Efeito colateral que precisa ser atômico com a gravação** é um `@EventListener` síncrono, na mesma transação: criar um período publica `FinancialPeriodCreated`, e as faturas e os lançamentos automáticos de recorrente nascem nele; uma falha num deles desfaz o período inteiro.
- **Efeito que só deve sair depois do commit** é um `@TransactionalEventListener(AFTER_COMMIT)` com `@Async`, como o `MailRequestedListener` e o `ImportRequestedListener`. O que esse listener grava roda em transação nova (`REQUIRES_NEW`, como o `ImportProcessingService`), porque a transação original já terminou, e uma falha é registrada em vez de deixar o registro num estado intermediário para sempre. O `@Async` não vale no perfil `test` (o `AsyncConfiguration` é `@Profile("!test")`), então nos testes o listener roda síncrono depois do commit e o resultado pode ser lido logo em seguida.
- **O agendador** (`DueDateNoticeScheduler`, `@Scheduled`, ligado por `web-budget.scheduling.enabled`, padrão `true`, desligado no `application-test.yaml`) só chama o serviço com a data de hoje no fuso de `web-budget.mail.time-zone`; os testes chamam o serviço direto. O agendamento é de uma instância só, como a sessão e os limitadores: com mais de uma, o efeito sairia repetido.

## Financeiro: regras transversais

O modelo financeiro vive no schema `financial` e nas rotas `/private/v1/financial/**`, todas com `@RequiresRole(Role.FINANCIAL)`; os dashboards ficam em `/dashboards/**`, com `Role.DASHBOARDS`. O CRUD de períodos (`/financial/financial-periods`) e o de cofrinhos (`/financial/wallets/{id}/compartments`) moram em `/financial`, mesmo com o serviço e o repositório no pacote `registration`; as rotas antigas em `/registration` respondem `404`. **Uma tela do Financeiro nunca lê cadastro de `/registration`**: os controllers de consulta em `application/controllers/financial/` (`/financial/cards`, `/financial/cost-centers`, `/financial/classifications`, só `GET`, os mesmos repositórios e views de `/registration`) e `/financial/wallets` (`WalletBalanceController`, as carteiras com os saldos) servem quem só tem a role `FINANCIAL`.

- **Períodos.** O período tem dois status gravados, `OPEN` e `CLOSED`. Criar, editar, excluir, pagar e desfazer um movimento, lançar compra no cartão e fechar fatura exigem o período `OPEN` (`financial-period-not-open`); um período expirado continua aceitando tudo. O congelamento de um período `CLOSED` vem desses validadores, não de uma checagem à parte. Transferência, conciliação e cofrinho não dependem de período. As datas de dois períodos nunca se sobrepõem.
- **Valores e sinal.** Valores de movimento, pagamento, compra e linha de extrato são positivos, e o de fatura nunca é negativo (a fatura vazia fecha com zero); o sentido vem do tipo (`INCOME`/`EXPENSE`) ou do `direction` (`CREDIT`/`DEBIT`). Só saldo, resultado, acumulado e diferença podem ser negativos. Onde o server formata dinheiro (os e-mails), sinal só em valor que pode ser negativo, e nunca `+`, a regra do app inteiro. Valores são `BigDecimal` comparados com `compareTo`, nunca `equals`.
- **O saldo de uma carteira só muda pelo `WalletLedger.post`**, que faz `UPDATE registration.wallets SET current_balance = current_balance + :delta RETURNING current_balance` (`WalletEntryRepository.applyBalanceDelta`) e insere a linha do extrato (`financial.wallet_entries`) na mesma transação. O `UPDATE` trava a linha da carteira, o que serializa os lançamentos concorrentes, e não sobe o `version` da carteira, para um lançamento não dar `409` numa edição em andamento; o `WalletRepository.update` não grava o `current_balance`. A invariante: o `current_balance` é o `resulting_balance` da última linha da carteira, e o `previous_balance` de cada linha é o `resulting_balance` da anterior. O extrato só se acrescenta: desfazer lança um estorno (`REVERSAL`) no sentido contrário. O saldo pode ficar negativo; nada bloqueia por falta de saldo. Uma carteira com linhas no extrato não se exclui.
- **Operação que mexe em mais de uma carteira ou que compara saldo** trava as carteiras antes, em ordem crescente de `id` (`WalletEntryRepository.lockWallets`), para duas operações opostas não darem deadlock, e relê o saldo dentro da transação depois do lock, para validar sobre o mesmo saldo em que vai lançar.
- **Saldo livre e total.** O `current_balance` da carteira é o **saldo livre**; o **total** é o livre mais os cofrinhos (`registration.compartments.balance`), lido da view `registration.wallet_totals`. Guardar e resgatar de cofrinho movem dinheiro entre o livre e o cofrinho (origem `COMPARTMENT` no extrato), não mudam o total e não entram no resultado nem nos totais do extrato. O saldo de um cofrinho nunca fica negativo, e o resgate concorrente é barrado pelo próprio `UPDATE ... SET balance = balance + :delta WHERE ... AND balance + :delta >= 0 RETURNING balance` (sem linha, saldo insuficiente). A conciliação é a única forma de ajustar o saldo: compara com o total e lança o ajuste (`ADJUSTMENT`) no livre.
- **Regra do resultado (regime de caixa).** O resultado de um período é a soma do `value_paid` (o valor já com o desconto) dos pagamentos `WALLET` dos movimentos do período, com o pagamento de fatura dentro e sem compra no cartão, transferência, ajuste nem cofrinho. Pagar uma despesa no cartão cria a compra na fatura `OPEN` do cartão no período e não toca o extrato; a fatura fechada gera o **pagamento de fatura**, um `Movement` `EXPENSE` sem centro de custo nem classificação, e só ele, pago pela carteira, entra no resultado, para nada contar duas vezes. O resultado provisório, o gravado no fechamento (`financial.period_results`), o acumulado e a Visão geral seguem esta regra, lida da view `financial.period_flow` (o período encerrado lê de `period_results`).
- **Regra dos relatórios (por competência do cartão).** O uso por centro de custo e classificação junta o `value_paid` dos pagamentos `WALLET` que não são pagamento de fatura com as compras no cartão, no período da fatura, mesmo a fatura ainda não paga; o pagamento de fatura fica de fora. É a view `financial.report_lines`, e a `registration.cost_center_tree` dá a subárvore de cada centro (o próprio centro é ancestral de si mesmo). Os dashboards Período e Composição e as sugestões de orçamento leem por ela.
- **Ano de um período** é o da sua data final. Os dashboards por ano validam o parâmetro pelo `parseDashboardYear` (`DashboardYear.kt`): padrão o ano de hoje, `all` para todos.

## E-mails

Todos os e-mails passam pelo `MailSender` (`domain/mail/`), que renderiza `templates/mail/<nome>.html` com o motor `mailTemplateEngine` e envia pelo servidor SMTP salvo em `administration.mail_settings` (no `bootRun`, o Maildev do `compose.yaml`).

**O `mailTemplateEngine` é um `TemplateEngine` puro, não um `SpringTemplateEngine`.** O projeto só depende de `org.thymeleaf:thymeleaf-spring6` (o `SpringStandardDialect` e o `SpringMessageResolver`), sem o starter do Thymeleaf, então nenhum motor global é criado e nada além do `mailTemplateEngine` renderiza HTML. O motor (`MailTemplateConfiguration`, em `infrastructure/config/`) usa um `ClassLoaderTemplateResolver` (prefixo `templates/mail/`, sufixo `.html`, modo HTML, UTF-8) e um `SpringMessageResolver` ligado ao `mailMessageSource`, um `ResourceBundleMessageSource` só dos e-mails (basename `mail/messages`, UTF-8, `fallbackToSystemLocale = false`). Os dois beans são injetados com `@Qualifier("mailTemplateEngine")` e `@Qualifier("mailMessageSource")`. O motor usa o `SpringStandardDialect` (expressões SpEL, sem precisar do OGNL, que o starter não traz).

**Templates.** O `layout.html` define o fragmento `layout(content, footer)` (só o tema claro, sem imagem); o `parts.html` traz os fragmentos repetidos, todos com estilo inline; cada `<nome>.html` define `content` e `footer` e chama o layout com `th:replace="~{layout :: layout(~{::content}, ~{::footer})}"`, um arquivo para os dois idiomas. `th:text` com dado de usuário, nunca `th:utext`. Toda cor é **hex** inline, convertido dos tokens do `client/src/assets/theme.css` (nunca `oklch()` nem `var()`, que cliente de e-mail não entende); um e-mail novo reaproveita os valores pelos fragmentos. Fontes: IBM Plex Sans e IBM Plex Mono só no topo da pilha, com as de sistema depois, sem webfont. O `MailPlainText` gera o texto puro tirando o `<head>`, os estilos e todo elemento com `aria-hidden="true"`, então o que é só decorativo leva esse atributo.

**Textos e idiomas.** Os textos ficam em `src/main/resources/mail/messages.properties` (pt-BR, o padrão, igual ao `messages_pt_BR.properties`) e `messages_en_US.properties`. As chaves são `<template>.subject`, `.preheader`, `.badge`, `.title`, `.lead`, `.cta`, `.footer` e as próprias do e-mail; `layout.*` são as comuns e `role.<ROLE>` os nomes das áreas. O `Language` do usuário vira o `Locale` do contexto. **Mensagens usam ’ (apóstrofo tipográfico), nunca o apóstrofo reto**, que o `MessageFormat` engole quando a mensagem leva argumentos; o `MailMessagesTest` confere isso e que os dois idiomas têm as mesmas chaves.

**`MailMessage` e envio.** No `MailMessage`, `messageKey` (padrão: o nome do template) é o prefixo das chaves `.subject` e `.preheader`, para um template com dois textos ter um assunto para cada um. O `MailSender` resolve o assunto (sem CR/LF, porque pode levar dado de usuário) e o pré-cabeçalho no idioma do destinatário, expõe `subject`, `preheader` e `applicationUrl` ao template e envia `multipart/alternative` (texto puro e HTML). O servidor salvo é **lido a cada envio** (trocar a configuração vale sem reiniciar), e o `JavaMailSenderImpl` é montado por envio. **`send` nunca lança**: sem servidor salvo ou com o envio desligado ele só registra no log e ignora, e uma falha vira um aviso no log, para o e-mail não derrubar quem o pediu. Só o e-mail de teste da tela de E-mail chama o `MailSender` direto (`sendTest`, síncrono, que responde com o código do erro).

**A senha SMTP é cifrada** pelo `MailPasswordCipher` (AES-256-GCM) com a chave de `web-budget.mail.encryption-key` (`MAIL_ENCRYPTION_KEY`, 32 bytes em base64; `openssl rand -base64 32`): vazia, o server sobe mas não guarda senha; fora de base64 ou com outro tamanho, a aplicação não sobe. Perder ou trocar a chave obriga a digitar a senha de novo. A senha nunca sai em payload nem no `toString` do form.

**Ninguém fora do e-mail de teste chama o `MailSender`: o serviço publica um evento** `MailMessageRequested(message)`, montado por um notificador (`AccountMailNotifier`, `SecurityNoticeNotifier`, `DueDateNoticeNotifier`). O `MailRequestedListener` (`AFTER_COMMIT`, `fallbackExecution = true`, veja [Eventos e transações](#eventos-e-transações)) só envia depois que a transação que gravou o token foi confirmada, então uma transação desfeita não deixa e-mail com link morto; fora de uma transação, envia na hora. A mensagem chega pronta no evento, e o listener não escreve no banco.

**Apoio para os e-mails:**

- `MailDateFormatter.format(dateTime, language)` converte o `LocalDateTime` do server para `web-budget.mail.time-zone` (`MAIL_TIME_ZONE`, padrão `America/Sao_Paulo`) e formata no idioma do usuário.
- `MailLinkBuilder.build(path, queryParameters)` monta o link do front (`web-budget.frontend-url`) com `UriComponentsBuilder` e **variáveis de template** (`queryParam(nome, "{nome}")` + `encode()` + `buildAndExpand`). Só assim o `+` do e-mail vira `%2B`: com o valor direto no `queryParam`, o `encode()` o deixa como está.
- A validade dos links sai como duração no arquivo de mensagens ("vale por 5 dias"), não como "válido até" com data e hora sem fuso, a partir das constantes de validade das entidades (`AccountActivationAttempt.VALIDITY_DAYS`, `PasswordRecoverAttempt.VALIDITY_HOURS`).

**Como acrescentar um e-mail:**

1. Crie `templates/mail/<nome>.html` a partir do `account-approved.html`, usando só os fragmentos de `parts.html`.
2. Acrescente as chaves `<nome>.subject`, `.preheader`, `.footer` e as do corpo ao `messages.properties`, ao `messages_pt_BR.properties` e ao `messages_en_US.properties`, e a `<nome>` à lista do `MailMessagesTest`.
3. Monte o `MailMessage` no notificador que dispara o e-mail (como o `AccountMailNotifier.notifyAccountApproved`) e publique um `MailMessageRequested`.
4. Teste o render nos dois idiomas (como o `MailTemplatesTest`: `lang`, `<title>`, nenhum `th:`, `#{` ou `??` sobrando) e o envio pelo GreenMail (`multipart/alternative` com `text/plain` e `text/html`, assunto em cada idioma). O helper `MimeMessage.contents()` (`src/test/kotlin/.../utilities/MailContents.kt`) devolve o texto puro, o HTML e os tipos multipart.

## Portabilidade da v4

O repositório arquivado `web-budget/back-end` é só referência: clone-o fora do monorepo quando precisar ler uma regra de negócio ou um payload da v4, e nunca o altere. O que muda em relação a ele:

- Nada é portado com JPA: entidades JPA, `Specification`s e repositórios do Spring Data dão lugar ao jOOQ.
- Nada é portado com MockK: os testes são de integração contra um Postgres real (veja [Testes e cobertura](#testes-e-cobertura)).
- Nada é portado com JWT nem com CORS: a autenticação é por sessão no servidor, e o client fala com o server pelo proxy do Vite, na mesma origem.
- As rotas saem de `/api/...`, `/auth` e `/accounts` para `/private/v1/...`, e os erros respondem como `ProblemDetail`.
- O módulo de investimentos não é portado, e a role `INVESTMENTS` não existe.
- O build não tem Detekt.

## Autenticação e autorização

A autenticação é por **sessão no servidor**, na memória do Tomcat (nenhuma tabela de sessão: reiniciar o server derruba as sessões). O padrão vem do investlog, com uma diferença: lá a role é única, aqui as roles são por área. Não existe JWT, `httpBasic` nem CORS, e nenhuma issue os traz de volta: o client fala com o server pelo proxy do Vite, na mesma origem.

### Sessão

- **`AuthService.establishSession` é o único caminho que emite sessão.** O login, a confirmação do TOTP, o login com Google e o vínculo com o Google passam por ele, para que uma regra posta num fluxo não deixe de valer em outro. Ele troca o id da sessão (`changeSessionId`, contra fixação de sessão) e grava o `CurrentUser` como principal, com as autoridades `ROLE_<ROLE>` e `STATUS_<STATUS>`. Só o `storeSession` regrava o principal de uma sessão que já existe, sem trocar o id (a troca da própria senha o usa).
- O cookie é o `JSESSIONID`, com `HttpOnly`, `SameSite=Lax` e timeout de 60 minutos (`server.servlet.session`, o mesmo valor que o client usa). O `Secure` quem põe é o Tomcat quando a requisição chega por https.
- Senha errada e e-mail desconhecido respondem o mesmo `401` `invalid-credentials`, e o e-mail desconhecido gasta o mesmo tempo de um BCrypt. Conta inativa ou `BLOCKED` que enviou a senha certa responde `401` `account-disabled`. Uma conta `PENDING` entra e vê o próprio status, mas as rotas de negócio respondem `403`.
- O que é do perfil de quem está logado (idioma, nome, senha, avisos por e-mail, dispositivos confiáveis) fica sob `/auth/**`, sem `@RequiresRole`, e vale para qualquer sessão, inclusive a `PENDING`. Idioma, nome e avisos gravam só a coluna com `version + 1` e não sobem o `credentials_version`, então a sessão continua válida.

### Contas

- **Status da conta**: `PENDING` → `APPROVED` (aprovar, já com as áreas), `APPROVED` → `BLOCKED` (bloquear) e `BLOCKED` → `APPROVED` (desbloquear); qualquer outra transição responde `409` `invalid-user-status-transition`. `active = false` é outra coisa: a conta ainda não ativada por e-mail ou desativada pelo admin. **Ativar não aprova**: a conta ativada continua `PENDING` até um admin aprová-la, e os admins são avisados quando ela é ativada, não no cadastro, para só e-mail confirmado chegar a eles.
- **Aprovar e mudar o `active` consomem as tentativas de ativação pendentes**, e a ativação recusa (`400` `invalid-token`) uma conta já ativa ou `BLOCKED`, para um token antigo nunca desfazer uma desativação do admin.
- **O admin não age sobre a própria conta** (aprovar, bloquear, resetar senha ou TOTP, remover, trocar roles, desativar): `400` `self-action-not-allowed`, pelo `SelfActionGuard`, que compara o `externalId` da sessão com o do alvo e não faz nada sem sessão (bootstrap, testes).
- **O auto-cadastro não revela quem tem conta**: responde `201` também quando o e-mail já existe, sem criar nem enviar nada, e gasta o BCrypt do mesmo jeito. A checagem de existência vem antes do insert: capturar o `DataIntegrityViolationException` dentro da transação não serve, porque o Postgres a aborta.
- **O e-mail é normalizado (`trim` e minúsculas) ao gravar, e toda busca por e-mail compara `lower(email)`**: o `UserService.createAccount` e o `createGoogleAccount` normalizam antes dos validadores, e `UserRepository.findByEmail`, `existsByEmail` e as buscas das tentativas de ativação e de recuperação comparam `lower(email)` com o valor normalizado. O `User` carregado do banco guarda o e-mail como está (`isMainAdmin()` compara o texto exato), e o `update` nunca grava o e-mail. Uma instância legada com e-mails que diferem só na caixa continua entrando: a busca prefere a conta ativa, depois a `APPROVED`, depois o e-mail idêntico ao digitado (aparado) e por fim o menor `id`, de modo que um gêmeo ativo esconde a outra linha e um admin precisa remover a duplicata, e o índice único `users_email_lower_key` só nasce quando não há duplicata (`onFail="CONTINUE"`, tenta de novo a cada subida).
- **Senha**: BCrypt com força 11, como na v4. A senha nova vai até **72 bytes** em UTF-8 (`@MaxUtf8Bytes`), o limite do BCrypt, que no Spring Security 7 lança `IllegalArgumentException` acima disso; o login aceita até 128 caracteres e responde `401` para uma senha maior que o hash. Não há regra de composição.
- **A recuperação de senha por e-mail é só de conta local.** O `RecoverPasswordService.registerRecoveryAttempt` responde igual para e-mail desconhecido e para conta `GOOGLE` (nada gravado nem enviado), não grava outra tentativa nem envia e-mail quando já há uma não usada e não vencida criada há menos de 5 minutos, e o `recover` recusa o token de conta `GOOGLE` com `invalid-token`. **O administrador principal (`isMainAdmin()`) também não tem recuperação**: o pedido responde igual e não grava nem envia nada, e o `recover` recusa um token dele com `invalid-token`, porque o e-mail fixo é do domínio do projeto e não do operador; quando a senha se perde, quem tem acesso ao banco apaga a conta e o server a recria na subida. Vale para a conta `GOOGLE` inteira: ela nunca tem senha local, e o vínculo, a recuperação, o reset pelo administrador (`UserService.resetPassword`, que recusa com `account_without_password`) e a troca da própria senha respeitam isso. A checagem do intervalo trava a linha do usuário (`UserRepository.lockById`, `FOR NO KEY UPDATE`) na mesma transação e depende do READ COMMITTED: o pedido que espera o lock relê a tentativa que o outro gravou.

### TOTP e dispositivos confiáveis

O segundo fator vem do investlog (app autenticador, SHA-1, 6 dígitos, 30 s, janela de ±1 passo; issuer `webBudget`) e fica atrás de `web-budget.security.totp.required` (`TOTP_REQUIRED`, padrão `true`; os profiles `dev` e `test` usam `false`). Com `false` o login ignora o TOTP e nenhum endpoint muda.

- **Login em etapas, sem sessão até o fim**: a senha é conferida antes do segundo fator, e o `AuthService.login` devolve um `LoginResult` (`Authenticated`, `EnrollmentRequired`, `TotpRequired`); só o `Authenticated` passa pelo `establishSession`.
- **O segredo fica em texto puro** em `administration.users.totp_secret`, como no investlog; cifrá-lo em repouso fica para depois. Ele só sai do banco pelos métodos próprios do `UserRepository` (`findTotpSecret`, `updateTotpSecret`, `enableTotp`, `resetTotp`): não está em `User`, `CurrentUser` (que é serializado na sessão), nem em nenhum payload ou log.
- **Dispositivo confiável** (`TrustedDeviceService`, `administration.trusted_devices`): o servidor sorteia 32 bytes, guarda **só o SHA-256 em hex** e manda o token no cookie `trusted_device` (`HttpOnly`, `SameSite=Lax`, `Path=/private/v1/auth`, `Secure` em https), com validade fixa na criação (`TRUSTED_DEVICE_EXPIRY`, padrão 30 dias). O cookie só é lido depois da senha conferida e só vale para o dono: a busca é por hash, `id_user` e validade.

### Login com Google

- O Google fica **desligado por padrão**: com `web-budget.google-auth.enabled` falso (`GOOGLE_AUTH_ENABLED`) o bean `ClientRegistrationRepository` não existe, o `oauth2Login` não entra na cadeia de filtros e as rotas do Google respondem `404`. As propriedades são do `GoogleAuthProperties` (`web-budget.google-auth.*`). O cliente é o `CommonOAuth2Provider.GOOGLE`, sem descoberta OIDC pela rede, então o server sobe offline.
- **O fluxo mora sob `/private` para passar pelo proxy do Vite**: o navegador começa em `/private/oauth2/authorization/google`, e o Google volta em `{baseUrl}/private/login/oauth2/code/google`, a URI de redirecionamento a cadastrar no console do Google.
- **O pedido de autorização mora num cookie cifrado, nunca na sessão**: o `CookieOAuth2AuthorizationRequestRepository` (`oauth2_authorization_request`, `HttpOnly`, `SameSite=Lax`, `Path=/private`, 5 minutos) guarda o pedido cifrado com AES-GCM por uma chave aleatória gerada na subida, para um pedido anônimo à rota de autorização não criar `HttpSession`. Reiniciar o server invalida os logins em andamento, e o cookie só vale quando o `state` do callback é o do pedido guardado.
- **O `GoogleLoginSuccessHandler` exige `email_verified` igual ao booleano `true`**, mais `sub` e `email` não vazios, para que um e-mail não verificado nunca reivindique a conta local de outra pessoa. O e-mail nunca vai na URL de redirecionamento. **Em todo ramo que não abre sessão o handler limpa o `SecurityContext` e invalida a sessão**: o Spring já gravou nela um `OAuth2AuthenticationToken`, e o `CurrentUserProvider` espera um `CurrentUser`.
- Um e-mail que já é de uma conta local não entra direto: o server emite um `linkToken` (`GoogleLinkTokenStore`, em memória, 10 minutos), que guarda o `externalId` da conta e o `sub` do Google, não o e-mail, e o vínculo exige a senha (e o TOTP, quando ligado) da conta. Vincular passa a conta a `GOOGLE`, apaga a senha e sobe o `credentials_version`. Uma conta já vinculada entra pelo Google **sem pedir o TOTP**: o segundo fator é o próprio Google. O `administration.users.password` aceita `NULL` só para `auth_provider = GOOGLE` (`ck_users_on_password_or_google`).

### Modo demonstração

O modo demonstração (`web-budget.demo-mode.enabled`, `DEMO_MODE_ENABLED`, padrão `false`) é garantido no server, não só no client: toda ação nova que trancaria a conta compartilhada ou mexeria na configuração da instância passa pelo `DemoModeGuard` (`assertNotDemoMode()` para a configuração e `assertNotProtectedAccount(email)` para a conta `admin@webbudget.com.br`), que recusa com `403` e `error: demo_mode`. O `MailSender.send` não envia nada em demo. O modo anda junto com `TOTP_REQUIRED=false`: com o TOTP obrigatório o admin cairia no cadastro do segundo fator, que o modo recusa, e ninguém entraria.

### Limites de tentativa

Login, cadastro, esqueci a senha, TOTP e a troca da própria senha são protegidos por contadores em memória, todos `AttemptLockoutTracker` (bloqueio progressivo: ao chegar em `max-attempts` falhas, bloqueia por `base-duration` e dobra a cada novo bloqueio, até 32 vezes a duração base; um sucesso apaga o contador da chave). O estado vive na memória do processo, como a sessão, e some ao reiniciar. Um expurgo oportunista (no máximo uma vez por minuto, dentro de `recordFailure`) apaga as chaves sem bloqueio e sem falha há mais que a janela de falhas (no mínimo uma hora), porque as chaves vêm de e-mail e IP que o atacante escolhe e o mapa não pode crescer sem limite.

| Limitador | Chave | Padrão (`web-budget.security.*`) |
|---|---|---|
| `LoginAttemptLimiter` | e-mail (minúsculo, sem espaços) + IP | `login`: 5 falhas, 60s |
| `IpAttemptLimiter` | IP, inclusive para e-mails que não existem | `ip-lockout`: 20 falhas, 60s, janela de 15 min |
| `RegistrationAttemptLimiter` | IP, conta toda tentativa de cadastro | `registration-limit`: 10 tentativas, 15 min, janela de 1h |
| `RecoveryAttemptLimiter` | IP, conta todo pedido de esqueci a senha | `recovery-limit`: 10 pedidos, 15 min, janela de 1h |
| `TotpAttemptLimiter` | e-mail (minúsculo, sem espaços) + IP, só códigos TOTP | `totp.lockout`: 5 falhas, 60s |
| `TotpAccountAttemptLimiter` | `externalId` do usuário, sem o IP, só códigos TOTP | `totp.account-lockout`: 10 falhas, 15 min, janela de 24h |
| `PasswordChangeAttemptLimiter` | `externalId` do usuário logado, só senhas atuais erradas | `password-change`: 5 falhas, 60s |

- Só o IP, o cadastro, o esqueci a senha e o TOTP por conta têm `failure-window`; nos demais as falhas valem até um sucesso ou um bloqueio.
- O `AuthService.login` checa o IP e o par e-mail+IP **antes** de buscar o usuário e de gastar o BCrypt, então um par bloqueado leva `429` mesmo com a senha certa. Uma falha de credencial soma no par e no IP; um login bem-sucedido apaga só o do par. A conta `account-disabled` não conta como falha, porque a senha estava certa. O contador do TOTP é separado do de senha: uma senha certa não zera o do código. O `verifyTotpCode` confere o par e-mail+IP e então reserva uma tentativa da conta de forma atômica (`tryAcquire`, que recusa com `429` quando a conta está bloqueada ou quando falhas mais tentativas em andamento chegam ao máximo), para requisições paralelas não passarem do teto; cada código errado soma no par, na conta e no IP, e um código certo apaga o par e a conta. A janela da conta é de 24h porque a contagem zera quando passa a janela desde a última falha: com 15 min, quem espera 15 min entre rajadas nunca seria bloqueado, e o expurgo (retenção igual à janela, no mínimo 1h) só apaga a conta, e o histórico de bloqueios, depois dela. O reset do TOTP pelo administrador apaga o contador da conta, para o dono voltar a cadastrar o segundo fator. O limitador da conta existe porque o par e o IP juntos dão a quem tem a senha e vários endereços uma cota de palpites que cresce com os endereços; o preço é que quem tem a senha também pode trancar o dono por 15 min (dobrando a cada bloqueio).
- As propriedades são do `SecurityProperties` (`@ConfigurationProperties("web-budget.security")`, em `infrastructure/config/security/`) e vêm das variáveis `LOGIN_LOCKOUT_*`, `PASSWORD_CHANGE_LOCKOUT_*`, `IP_LOCKOUT_*`, `REGISTRATION_LIMIT_*`, `RECOVERY_LIMIT_*`, `TOTP_LOCKOUT_*`, `TOTP_ACCOUNT_LOCKOUT_*` e `CLIENT_IP_TRUSTED_PROXY_COUNT`.
- **O IP vem do `ClientIpResolver`**, e a configuração é um par que precisa ficar coerente. Com `trusted-proxy-count: 0` (padrão) o IP é o `remoteAddr` e o `X-Forwarded-For` é ignorado, porque o cliente o forja. Com `N > 0` o resolver lê todas as linhas do `X-Forwarded-For`, acrescenta o `remoteAddr` e toma a entrada `N` contando de trás para a frente (a que o proxy mais externo de confiança anexou); cadeia mais curta que `N`, ou entrada que não parece um IP, cai no `remoteAddr`. **Não deixe o Tomcat e o resolver tirarem proxies da mesma cadeia**: o perfil `prod` liga o `RemoteIpValve` com `remote-ip-header: X-Real-IP`, e então o valve já troca o `remoteAddr` pelo IP real e o resolver fica em `0`. Se o proxy só anexa ao `X-Forwarded-For`, aponte o `remote-ip-header` para um header que ele não manda e use `CLIENT_IP_TRUSTED_PROXY_COUNT` com o número de proxies. O valve só confia em proxies de rede privada por padrão; um proxy fora dela exige `server.tomcat.remoteip.internal-proxies`, ou todo mundo vira o mesmo IP e se bloqueia junto.

### O que a sessão guarda e o que o banco decide

O principal da sessão (`CurrentUser`, com `externalId`, `status`, `credentialsVersion` e as roles) é só uma foto do login. As autoridades dela alimentam apenas as regras de caminho do `SecurityConfiguration`, que são a primeira barreira: uma role **acrescentada** vale no próximo login, e uma role **removida** continua passando por essa barreira até a sessão acabar. Por isso o que decide de verdade é a leitura viva:

- **`CurrentUserProvider.getCurrentUser()`** (implementação `SecurityContextCurrentUserProvider`) relê o usuário no banco **por `externalId`**, a cada chamada, e recarrega as roles dos grants. Por `externalId`, e não por e-mail, porque um e-mail apagado e cadastrado de novo é outra conta. Falhas: sem sessão `401` `unauthenticated`; conta apagada, inativa ou com `credentials_version` diferente `401` `session-revoked` (e o entry point invalida a sessão); `status` diferente de `APPROVED` `403` `pending_approval`.
- **`getSessionUser()`** faz as mesmas checagens menos a de aprovação. É o que o `GET /auth/session` usa, para que um usuário pendente ou bloqueado ainda consiga ler o próprio status.
- **Toda rota de negócio leva `@RequiresRole(Role.X)`**, no controller ou no método. A anotação é um `@PreAuthorize("@roleGuard.hasRole('{role}')")` (meta-anotação com `AnnotationTemplateExpressionDefaults`), e o `RoleGuard` consulta o `CurrentUserProvider`: sem a role responde `403` `forbidden`. Um controller novo sem `@RequiresRole` só tem a barreira cacheada do caminho, que **não enxerga bloqueio, remoção de role nem troca de senha**.
- **O `RequiresRoleCoverageTest` garante a regra**: ele varre os handlers do `RequestMappingHandlerMapping` e falha se uma rota sob `/private/{version}` não tiver `@RequiresRole` no método nem na classe. Ficam de fora só `auth/**`, `accounts/**` e o `error-probe` de teste; uma rota pública nova entra na lista do teste, de propósito.
- **`credentials_version` sobe em toda troca de senha**, e isso mora no repositório: `UserRepository.updatePassword` é o único jeito de gravar a senha, e o `update` genérico nem escreve `password`. Assim o admin, a recuperação por e-mail, a troca da própria senha e qualquer fluxo futuro invalidam as outras sessões sem depender de lembrar de incrementar. Bloquear, desativar a conta pelo administrador (`active` de `true` para `false`) e vincular o Google também sobem a versão.

### Erros de segurança

O `ProblemDetailAuthenticationEntryPoint` (`401`) e o `ProblemDetailAccessDeniedHandler` (`403`) respondem `ProblemDetail` com a propriedade `error`: `unauthenticated`, `invalid-credentials`, `account-disabled`, `session-revoked`, `forbidden`, `invalid-csrf-token` e `pending_approval`. As exceções de `401` são `AuthenticationException` (`AuthenticationFailedException`) e a de aprovação é um `AccessDeniedException`: o `ExceptionHandlerAdvice` as relança, e é a cadeia do Spring Security que responde. Os códigos que o client compara pelo literal são snake_case (`pending_approval`, `too_many_login_attempts`, `invalid_totp_code`, `totp_already_enabled` e os outros dos limites e do TOTP, e o `demo_mode` do modo demonstração); os demais seguem o kebab-case do `ErrorCodes`.

### CSRF: ligado

**Decisão: o CSRF fica ligado**, com `CookieCsrfTokenRepository.withHttpOnlyFalse()` e o tratador de SPA do Spring Security, ligados pelo `spa()` do configurador Java (`http.csrf { csrf -> csrf.spa()... }`, fora do bloco do DSL do Kotlin, que não tem `spa()`). O investlog desliga, mas aqui o client e o server falam na mesma origem pelo proxy, o axios já devolve o cookie `XSRF-TOKEN` no header `X-XSRF-TOKEN`, e o token cobre o que o `SameSite=Lax` não cobre (irmãos do mesmo site, subdomínios). O contrato:

- Toda requisição que não é `GET`, `HEAD`, `OPTIONS` ou `TRACE` precisa do header `X-XSRF-TOKEN` igual ao cookie `XSRF-TOKEN`, **inclusive as anônimas** (login, cadastro, `/accounts/**`). Sem ele a resposta é `403` `invalid-csrf-token`, e isso acontece antes da autorização: um `POST` anônimo sem token dá `403`, não `401`.
- O cookie `XSRF-TOKEN` (`SameSite=Lax`, legível pelo JavaScript) sai em toda resposta enquanto o navegador não o tem, mesmo num `401`. O client o obtém com o primeiro `GET /private/v1/auth/session`, que ele já faz ao abrir a aplicação.
- O `RequestCache` é o `NullRequestCache`, para que um `401` anônimo não crie uma `HttpSession` à toa.

## Acesso a dados

Os dados são compartilhados entre todos os usuários: quem pode ver ou mudar o quê é decidido só pelas roles, uma por área (`ADMINISTRATION`, `REGISTRATION`, `FINANCIAL` e `DASHBOARDS`). As consultas não filtram por usuário, e as tabelas de negócio não têm dono.

## Migrations

O Liquibase cria e evolui o schema na subida da aplicação (no `bootRun` e nos testes). O master é `src/main/resources/db/changelog/db.changelog-master.xml`, e as tabelas de controle se chamam `database_changelog` e `database_changelog_lock`. Os changelogs vivem em `src/main/resources/db/changelog/changes/<ano>/<mês>/`, e o master os inclui em ordem cronológica. O schema nasceu dos changelogs `16-1000` a `16-1040` de 2026/11 (schemas, `administration`, `registration`, `financial` e roles), o schema final da v4 consolidado sem Investimentos, e evolui por um arquivo novo por mudança (`ls src/main/resources/db/changelog/changes/*/*`); o modelo financeiro atual vem do `21-1000-replace-financial-model.xml` em diante. As roles `DASHBOARDS`, `REGISTRATION`, `FINANCIAL` e `ADMINISTRATION` entram por changelog, com os mesmos `external_id` da v4.

O DDL é SQL puro em `<sql>`, uma tabela por changeset, com cada constraint nomeada explicitamente. O schema inicial reproduz o `pg_dump --schema-only` da v4, tirando o schema `investments`, inclusive nas esquisitices herdadas (a extensão `uuid-ossp` sem uso, o `UNIQUE (id)` redundante, o `UNIQUE (id, external_id)` duplicado nas duas tabelas de tentativas); depois do `21-1000`, o schema `financial` é o modelo novo e já não bate com a v4. Corrigir uma esquisitice herdada é mudança de modelo e entra num changelog novo. As constraints redundantes vão num `ALTER TABLE` depois do `CREATE TABLE`, porque o Postgres descarta em silêncio uma constraint declarada dentro do `CREATE TABLE` que repete outra. Os dados de teste não estão no changelog: ficam em `src/test/resources/sql/<módulo>/`.

**Nunca edite um changelog já integrado** em `src/main/resources/db/changelog/changes/**`, nem para acrescentar "só mais um changeset" a um arquivo recente. O Liquibase registra cada changeset aplicado por id, autor e checksum em `database_changelog`; editar um que já rodou quebra a subida (checksum diferente) ou pula o SQL novo em silêncio. Sempre crie um arquivo novo e inclua-o no master:

- O arquivo fica em `db/changelog/changes/<ano>/<mês>/<DD-HHMM>-<descrição>.xml`.
- O `<include>` vai no fim do master, com `relativeToChangelogFile="false"`, como o que já está lá.
- Os ids dos changesets são `<DD-HHMM>-<n>`, numerados a partir de 1 dentro do arquivo.
- Changesets escritos pelo Claude usam `author="${claude}"`, a propriedade definida no master.
- Cada changeset traz o seu `<rollback>`.

**Merge com o master em conflito.** Duas branches que criaram um changelog conflitam no fim do `db.changelog-master.xml`. Mantenha os dois `<include>`, em ordem cronológica do caminho completo (`<ano>/<mês>/<DD-HHMM>`; o prefixo `DD-HHMM` sozinho recomeça a cada mês), nunca renomeie um changelog que já está na `main` ou em outra branch, confira o fim do arquivo com `tail` e rode os testes do server, porque um changelog fora de ordem só falha ao subir o banco.

## Codegen do jOOQ

As classes do jOOQ são geradas no build, a partir do changelog, e nunca vão para o git. O `compileKotlin` depende do `jooqCodegen`, então **o `build` precisa do Docker ligado na primeira compilação e sempre que um changelog muda**, não só os testes e o `bootRun`:

- A tarefa `startJooqDb` sobe um `postgres:18-alpine` descartável pelo Testcontainers e aplica o `db/changelog/db.changelog-master.xml` com o Liquibase. O `jooqCodegen` gera o código com o `KotlinGenerator` a partir dos schemas `administration`, `registration` e `financial`, e a `stopJooqDb` derruba o contêiner.
- O código gerado fica em `build/generated-sources/jooq/main`, no pacote `br.com.webbudget.server.jooq` (por exemplo `br.com.webbudget.server.jooq.registration.tables.Wallets`), e está fora do git (pelo `build/` do `.gitignore`) e da cobertura do Kover.
- Um SHA-256 de todos os arquivos de `db/changelog` fica em `build/jooq-codegen-changelog.sha256`. Enquanto o digest não muda, `startJooqDb`, `jooqCodegen` e `stopJooqDb` são puladas e o Docker nem é tocado nessa etapa. Mudou um changelog, a geração roda de novo; um `./gradlew clean` apaga o marcador e também força a regeneração.
- O gerador avisa `Ambiguous key name` para `registration.fk_parent_on_cost_centers` (a FK de `cost_centers` para ela mesma, herdada da v4). É só um aviso das *implicit join paths*, e a geração termina normalmente.

## Testes e cobertura

- JUnit 5 (vem dos starters de teste do Spring Boot), `useJUnitPlatform()` e `maxParallelForks = 4`. O número de forks é limitado para evitar disputa no Docker quando vários forks sobem um contêiner do Testcontainers ao mesmo tempo.
- `TestcontainersConfiguration` registra um Postgres `postgres:18-alpine` como `@ServiceConnection`, e os testes de integração o recebem do `BaseIntegrationTest`, que já o importa. O Docker precisa estar ligado para rodar os testes.
- Os testes de integração rodam contra esse Postgres real, sem MockK nem outro framework de mock de objetos. O que na v4 era teste de controller com mock é teste de integração: a chamada passa pelo controller, pelo serviço e pelo repositório de verdade.
- **Todo teste de integração estende `BaseIntegrationTest`**: `@SpringBootTest` com servidor de verdade (`RANDOM_PORT`, porque o MockMvc não devolve nem reenvia o cookie de sessão), `@AutoConfigureRestTestClient`, perfil `test` e o `@Import` do `TestcontainersConfiguration`, do `MailTestConfiguration`, do `RestClientTestConfiguration` e do `QueryCounterConfiguration`. Antes de cada teste ele grava a configuração de e-mail ligada apontando para o GreenMail; um teste que precisa do e-mail sem servidor ou desligado chama `clearMailSettings()` ou `mailSettingsService.updateEnabled(false)` dentro dele, porque o `@Sql` roda antes do `@BeforeEach` da base. As classes compartilham o mesmo contexto (um contêiner Postgres por fork), então **não use `@DirtiesContext`** nem configuração própria por classe. As exceções são os contextos das anotações de teste `@TotpAndGoogleEnabled` (TOTP obrigatório, limites baixos de TOTP, de TOTP por conta e de IP e o Google ligado), que o `TotpAuthenticationTest` e o `GoogleAuthenticationTest` compartilham, cada um sobrescrevendo `loginBeforeEach()`, `@DemoModeEnabled` (modo demonstração e Google ligados), do `DemoModeTest`, que sobrescreve `saveGreenMailSettings()` porque o modo recusa gravar o servidor de e-mail, e o do `RailwayProxyHeadersTest` (perfis `prod,railway`, para conferir o IP do visitante pela cadeia de proxies do Railway).
- **Para conferir quantas consultas um fluxo faz, use o `queryCounter` da base** (um `ExecuteListener` do jOOQ, registrado pelo `QueryCounterConfiguration`): chame `reset()` logo antes da ação e leia `selectsOn(tabela)`, `selectsOn(tabela, without = coluna)` ou `updatesOn(tabela)` depois. Nunca um spy ou mock (`@MockitoSpyBean`, `@MockitoBean`): um bean sobrescrito cria um contexto próprio. É uma heurística sobre o texto do SQL: conta os comandos cujo `FROM` é a tabela, não joins nem CTEs.
- **O provedor do Google é simulado chamando o `GoogleLoginSuccessHandler` direto**, com um `OAuth2AuthenticationToken` sobre um `DefaultOAuth2User`. Nenhum teste fala com o Google nem usa credencial real. O `RestTestClient` fala com o Tomcat local, com a cadeia do Spring Security inteira, e as URLs são as reais, com `/private/v1` (o `Location` de um `201` leva a porta aleatória).
- **A autenticação dos testes é login real**, num helper só, no `BaseIntegrationTest`: cada teste começa logado como o admin da subida (todas as roles, senha `test-admin-password`, do `application-test.yaml`). `authenticateWithRoles(...)` entra com um usuário só com as roles pedidas, criado e apagado pelo teste (com as quatro, entra como o admin), `authenticateAnonymously()` fica só com o cookie `XSRF-TOKEN`, `authenticateAs(email, senha)` troca a sessão e `login(email, senha)` devolve o cabeçalho `Cookie` de uma sessão nova sem trocar a do teste. O `RestClientTestConfiguration` põe no `RestTestClient` um interceptor que reenvia o cookie da sessão atual e copia o `XSRF-TOKEN` para o header `X-XSRF-TOKEN` das escritas; o header `X-Test-Skip-Csrf-Token` desliga só essa cópia, para testar o `403` de CSRF.
- **Testes de limite de tentativa**: o contexto é compartilhado e todo teste chega de `127.0.0.1`, então um limite estourado nesse IP derrubaria os testes seguintes do fork. O perfil `test` põe os limites em 1000 e `client-ip.trusted-proxy-count: 1`, e cada teste de limite manda o próprio `X-Forwarded-For` (faixas de documentação, `203.0.113.x` e `198.51.100.x`, um IP por teste) e planta as falhas direto nos limitadores, lendo o máximo do `SecurityProperties` em vez de fixar o número. O que depende do tempo (janela, bloqueio progressivo, expurgo, validade de token) é teste unitário com o `MutableClock` de `src/test/kotlin/.../utilities`, porque o contexto compartilhado não troca o `Clock`.
- **O e-mail dos testes** é um `GreenMail` com porta dinâmica (nunca fixa, por causa dos forks em paralelo), exposto como o bean `greenMail`. O `BaseIntegrationTest` limpa as caixas antes de cada teste, e o teste lê `greenMail.receivedMessages`.
- **Dados de teste são SQL em `src/test/resources/sql/<módulo>/`**, carregados com `@Sql`. O `clear-tables.sql` apaga só o que o teste cria e **preserva as quatro roles do changelog e o admin criado na subida**; as roles de teste (`ANY_ROLE` e afins) e os usuários de teste entram por `create-authorities.sql` e `create-user.sql`, referenciando as roles do changelog pelo nome, sem ids fixos de coluna de identidade. Um módulo novo traz os seus próprios arquivos e o seu `clear-tables.sql`. Os testes do `financial` criam as linhas de `registration` de que precisam em `sql/financial/create-registration-data.sql` (ids de 9101 em diante), e o `clear-tables.sql` do módulo roda antes **e depois** de cada teste (`executionPhase = AFTER_TEST_METHOD`), para que as chaves estrangeiras do `financial` não travem a limpeza de outro módulo; cada tabela nova do `financial` entra nesse arquivo, antes das linhas de `registration`. Os arquivos OFX de teste (`src/test/resources/ofx/`) são sintéticos.
- Um controller que só existe para os testes (como o `ErrorProbeController`, que exercita o `ExceptionHandlerAdvice`) fica em `src/test/kotlin`, no pacote que ele testa.

O Kover mede a suíte, e o `koverVerify` impõe pisos sobre ela em `kover.reports.verify`, no `build.gradle.kts`. Os filtros excluem `br.com.webbudget.server.Application`, `br.com.webbudget.server.ApplicationKt` e o pacote gerado `br.com.webbudget.server.jooq`, e valem igual para os relatórios XML e HTML e para o `koverVerify`.

**Os pisos de LINE, INSTRUCTION e BRANCH só sobem** (hoje 99, 99 e 92, no `build.gradle.kts`). Um PR pode subir um número até o que a suíte atinge, arredondado para baixo, e nunca baixá-lo: baixar um piso é a cara de uma regressão de cobertura num diff. Com os pisos no que a suíte atinge, um PR que traz código de produção sem teste fica vermelho, então os testes entram junto com a funcionalidade. O ramo de `totp.required = false` do vínculo com o Google não tem como ser exercido, porque o perfil de teste só liga o Google junto com o TOTP obrigatório.

## Manutenção deste arquivo

Um PR só acrescenta a este arquivo uma regra, uma armadilha ou uma convenção nova que vale para mais de um endpoint; a descrição de um endpoint (rota, campos, códigos de erro dele) fica na issue, no código e nos testes, nunca aqui. Um PR que muda uma regra daqui (um piso do Kover, uma classe ou um comando citado) atualiza a regra no mesmo PR. Uma descrição que o código desmentiu é apagada, não corrigida.
