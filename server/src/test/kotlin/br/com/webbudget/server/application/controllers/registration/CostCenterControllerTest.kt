package br.com.webbudget.server.application.controllers.registration

import br.com.webbudget.server.BaseIntegrationTest
import br.com.webbudget.server.domain.entities.registration.CostCenter
import br.com.webbudget.server.domain.exceptions.DomainException
import br.com.webbudget.server.domain.services.registration.CostCenterService
import br.com.webbudget.server.infrastructure.repository.registration.CostCenterRepository
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Timeout
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.data.domain.PageRequest
import org.springframework.http.MediaType
import org.springframework.test.context.jdbc.Sql
import org.springframework.transaction.support.TransactionTemplate
import java.util.UUID
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

@Sql("/sql/registration/clear-tables.sql", "/sql/registration/create-cost-centers.sql")
class CostCenterControllerTest : BaseIntegrationTest() {

    @Autowired
    private lateinit var costCenterRepository: CostCenterRepository

    @Autowired
    private lateinit var costCenterService: CostCenterService

    @Autowired
    private lateinit var transactionTemplate: TransactionTemplate

    @Autowired
    private lateinit var dsl: DSLContext

    @Test
    fun `should require authentication`() {

        authenticateAnonymously()

        restTestClient.get()
            .uri(ENDPOINT_URL)
            .exchange()
            .expectStatus().isUnauthorized
    }

    @Test
    fun `should require the registration role`() {

        authenticateWithRoles("FINANCIAL")

        restTestClient.get()
            .uri(ENDPOINT_URL)
            .exchange()
            .expectStatus().isForbidden
    }

    @Test
    fun `should list the cost centers paged and sorted`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL?page=0&size=2&sort=fullName,desc")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.content.length()").isEqualTo(2)
            .jsonPath("$.content[0].fullName").isEqualTo("Outros")
            .jsonPath("$.content[1].fullName").isEqualTo("Carro > Impostos")
            .jsonPath("$.page.totalElements").isEqualTo(3)
            .jsonPath("$.page.totalPages").isEqualTo(2)
    }

    @Test
    fun `should filter by name, full name and description ignoring case`() {

        listOf("outros" to 1, "carro >" to 1, "carro" to 2, "do carro" to 1, "geral" to 1).forEach { (filter, total) ->
            restTestClient.get()
                .uri("$ENDPOINT_URL?filter={filter}", filter)
                .exchange()
                .expectStatus().isOk
                .expectBody()
                .jsonPath("$.page.totalElements").isEqualTo(total)
        }
    }

    @Test
    fun `should filter by the status`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL?status=INACTIVE")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.page.totalElements").isEqualTo(1)
            .jsonPath("$.content[0].name").isEqualTo("Impostos")

        restTestClient.get()
            .uri("$ENDPOINT_URL?status=ACTIVE&filter=carro")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.page.totalElements").isEqualTo(1)
    }

    @Test
    fun `should find a root cost center`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/$OTHERS_ID")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.id").isEqualTo(OTHERS_ID)
            .jsonPath("$.name").isEqualTo("Outros")
            .jsonPath("$.description").isEqualTo("Centro de custo geral")
            .jsonPath("$.incomeBudget").isEqualTo(10)
            .jsonPath("$.expenseBudget").isEqualTo(10)
            .jsonPath("$.parentCostCenter").doesNotExist()
    }

    @Test
    fun `should find a child with its parent`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/$TAXES_ID")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.name").isEqualTo("Impostos")
            .jsonPath("$.parentCostCenter.id").isEqualTo(CAR_ID)
            .jsonPath("$.parentCostCenter.name").isEqualTo("Carro")
            .jsonPath("$.parentCostCenter.fullName").isEqualTo("Carro")
    }

    @Test
    fun `should answer not found when the cost center does not exist`() {

        restTestClient.get()
            .uri("$ENDPOINT_URL/${UUID.randomUUID()}")
            .exchange()
            .expectStatus().isNotFound
    }

    @Test
    fun `should create a root cost center`() {

        restTestClient.post()
            .uri(ENDPOINT_URL)
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "House", "description": "Home", "incomeBudget": 5, "expenseBudget": 6}""")
            .exchange()
            .expectStatus().isCreated
            .expectHeader().value("Location") { location ->
                assertThat(location)
                    .matches("http://localhost:[0-9]+/private/v1/registration/cost-centers/[0-9a-f-]{36}")
            }

        val created = costCenterRepository.findAll("House", null, PageRequest.of(0, 1)).content.single()

        assertThat(created.fullName).isEqualTo("House")
        assertThat(created.active).isTrue()
        assertThat(created.lastUpdate).isNotNull
        assertThat(created.version).isEqualTo(0.toShort())
    }

    @Test
    fun `should create a child with the full name built from its parent`() {

        restTestClient.post()
            .uri(ENDPOINT_URL)
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "Insurance", "parentCostCenter": "$TAXES_ID"}""")
            .exchange()
            .expectStatus().isCreated

        val created = costCenterRepository.findAll("Insurance", null, PageRequest.of(0, 1)).content.single()

        assertThat(created.fullName).isEqualTo("Carro > Impostos > Insurance")
    }

    @Test
    fun `should answer unprocessable content when the required fields are missing`() {

        restTestClient.post()
            .uri(ENDPOINT_URL)
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": ""}""")
            .exchange()
            .expectStatus().isEqualTo(422)
            .expectBody()
            .jsonPath("$.parameters.name").isEqualTo("is-null-or-blank")
    }

    @Test
    fun `should answer conflict when a root name is already used by any cost center`() {

        listOf("outros", "Impostos").forEach { name ->
            restTestClient.post()
                .uri(ENDPOINT_URL)
                .contentType(MediaType.APPLICATION_JSON)
                .body("""{"name": "$name"}""")
                .exchange()
                .expectStatus().isEqualTo(409)
                .expectBody()
                .jsonPath("$.parameters['cost-center.name']").isEqualTo(name)
        }
    }

    @Test
    fun `should answer conflict when the full name of a child is already used`() {

        restTestClient.post()
            .uri(ENDPOINT_URL)
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "impostos", "parentCostCenter": "$CAR_ID"}""")
            .exchange()
            .expectStatus().isEqualTo(409)
    }

    @Test
    fun `should accept the same child name under another parent`() {

        restTestClient.post()
            .uri(ENDPOINT_URL)
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "Impostos", "parentCostCenter": "$OTHERS_ID"}""")
            .exchange()
            .expectStatus().isCreated
    }

    @Test
    fun `should answer not found when the parent does not exist`() {

        restTestClient.post()
            .uri(ENDPOINT_URL)
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "Orphan", "parentCostCenter": "${UUID.randomUUID()}"}""")
            .exchange()
            .expectStatus().isNotFound
    }

    @Test
    fun `should update the cost center`() {

        restTestClient.put()
            .uri("$ENDPOINT_URL/$OTHERS_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "Outros", "active": false, "description": "Changed", "incomeBudget": 1, "expenseBudget": 2}""")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.active").isEqualTo(false)
            .jsonPath("$.description").isEqualTo("Changed")
            .jsonPath("$.incomeBudget").isEqualTo(1)
            .jsonPath("$.expenseBudget").isEqualTo(2)

        val updated = costCenterRepository.findByExternalId(UUID.fromString(OTHERS_ID))!!

        assertThat(updated.version).isEqualTo(1.toShort())
    }

    @Test
    fun `should rename the children and grandchildren when the parent is renamed`() {

        restTestClient.post()
            .uri(ENDPOINT_URL)
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "Insurance", "parentCostCenter": "$TAXES_ID"}""")
            .exchange()
            .expectStatus().isCreated

        restTestClient.put()
            .uri("$ENDPOINT_URL/$CAR_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "Vehicle", "active": true}""")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.name").isEqualTo("Vehicle")

        assertThat(costCenterRepository.findByExternalId(UUID.fromString(TAXES_ID))!!.fullName)
            .isEqualTo("Vehicle > Impostos")
        assertThat(costCenterRepository.findAll("Insurance", null, PageRequest.of(0, 1)).content.single().fullName)
            .isEqualTo("Vehicle > Impostos > Insurance")
    }

    @Test
    fun `should create and rename a tree of three levels with names at the limit`() {

        val names = listOf("a", "b", "c").map { it.repeat(150) }
        val ids = names.fold(emptyList<String>()) { created, name -> created + createCostCenter(name, created.lastOrNull()) }

        assertThat(fullNameOf(ids.last())).isEqualTo(names.joinToString(" > "))

        val renamed = "d".repeat(150)

        restTestClient.put()
            .uri("$ENDPOINT_URL/${ids.first()}")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "$renamed", "active": true}""")
            .exchange()
            .expectStatus().isOk

        assertThat(fullNameOf(ids.last())).isEqualTo(listOf(renamed, names[1], names[2]).joinToString(" > "))
    }

    private fun createCostCenter(name: String, parentId: String?): String {

        val parent = parentId?.let { """, "parentCostCenter": "$it"""" }.orEmpty()

        return restTestClient.post()
            .uri(ENDPOINT_URL)
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "$name"$parent}""")
            .exchange()
            .expectStatus().isCreated
            .returnResult()
            .responseHeaders
            .location!!
            .path
            .substringAfterLast('/')
    }

    private fun fullNameOf(id: String): String = costCenterRepository.findByExternalId(UUID.fromString(id))!!.fullName

    @Test
    fun `should move a cost center to another parent and to the root`() {

        restTestClient.put()
            .uri("$ENDPOINT_URL/$TAXES_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "Impostos", "active": true, "parentCostCenter": "$OTHERS_ID"}""")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.parentCostCenter.fullName").isEqualTo("Outros")

        assertThat(costCenterRepository.findByExternalId(UUID.fromString(TAXES_ID))!!.fullName)
            .isEqualTo("Outros > Impostos")

        restTestClient.put()
            .uri("$ENDPOINT_URL/$TAXES_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "Taxes", "active": true}""")
            .exchange()
            .expectStatus().isOk
            .expectBody()
            .jsonPath("$.parentCostCenter").doesNotExist()

        assertThat(costCenterRepository.findByExternalId(UUID.fromString(TAXES_ID))!!.fullName).isEqualTo("Taxes")
    }

    @Test
    fun `should refuse a parent that is the cost center itself or one of its descendants`() {

        restTestClient.put()
            .uri("$ENDPOINT_URL/$CAR_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "Carro", "active": true, "parentCostCenter": "$CAR_ID"}""")
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("invalid-parent-cost-center")

        restTestClient.put()
            .uri("$ENDPOINT_URL/$CAR_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "Carro", "active": true, "parentCostCenter": "$TAXES_ID"}""")
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("invalid-parent-cost-center")
    }

    @Test
    fun `should answer conflict when updating to the name of another cost center`() {

        restTestClient.put()
            .uri("$ENDPOINT_URL/$CAR_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "OUTROS", "active": true}""")
            .exchange()
            .expectStatus().isEqualTo(409)

        restTestClient.put()
            .uri("$ENDPOINT_URL/$TAXES_ID")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "Impostos", "active": true, "parentCostCenter": "$CAR_ID"}""")
            .exchange()
            .expectStatus().isOk
    }

    @Test
    fun `should answer not found when updating an unknown cost center`() {

        restTestClient.put()
            .uri("$ENDPOINT_URL/${UUID.randomUUID()}")
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"name": "Name", "active": true}""")
            .exchange()
            .expectStatus().isNotFound
    }

    @Test
    fun `should delete the cost center`() {

        restTestClient.delete()
            .uri("$ENDPOINT_URL/$TAXES_ID")
            .exchange()
            .expectStatus().isOk

        assertThat(costCenterRepository.findByExternalId(UUID.fromString(TAXES_ID))).isNull()
    }

    @Test
    fun `should refuse to delete a cost center that has children`() {

        restTestClient.delete()
            .uri("$ENDPOINT_URL/$CAR_ID")
            .exchange()
            .expectStatus().isBadRequest
            .expectBody()
            .jsonPath("$.error").isEqualTo("data-integrity-violation")
    }

    @Test
    fun `should answer not found when deleting an unknown cost center`() {

        restTestClient.delete()
            .uri("$ENDPOINT_URL/${UUID.randomUUID()}")
            .exchange()
            .expectStatus().isNotFound
    }

    @Test
    fun `should commit only one of two concurrent opposite re-parentings`() {

        val othersId = UUID.fromString(OTHERS_ID)
        val carId = UUID.fromString(CAR_ID)

        val reachedCommit = CountDownLatch(2)
        val pool = Executors.newFixedThreadPool(2)

        val outcomes = listOf(othersId to carId, carId to othersId).map { (editedId, newParentId) ->
            val edited = costCenterRepository.findByExternalId(editedId)!!
            edited.parent = costCenterRepository.findByExternalId(newParentId)!!
            pool.submit<Result<Unit>> {
                runCatching {
                    transactionTemplate.execute {
                        costCenterService.update(edited)
                        reachedCommit.countDown()
                        reachedCommit.await(LATCH_TIMEOUT_SECONDS, TimeUnit.SECONDS)
                    }
                    Unit
                }
            }
        }.map { it.get(FUTURE_TIMEOUT_SECONDS, TimeUnit.SECONDS) }

        pool.shutdownNow()

        val failures = outcomes.mapNotNull { it.exceptionOrNull() }

        assertThat(outcomes.count { it.isSuccess }).isEqualTo(1)
        assertThat(failures).singleElement().isInstanceOfSatisfying(DomainException::class.java) { exception ->
            assertThat(exception.error).isEqualTo("invalid-parent-cost-center")
        }

        val parents = listOf(othersId, carId).map { costCenterRepository.findByExternalId(it)!!.parent }

        assertThat(parents.count { it != null }).isEqualTo(1)
    }

    @Test
    fun `should build the full name from the parent renamed while a cost center is moved under it`() {

        val carId = UUID.fromString(CAR_ID)
        val othersId = UUID.fromString(OTHERS_ID)

        val moved = costCenterRepository.findByExternalId(othersId)!!
        moved.parent = costCenterRepository.findByExternalId(carId)!!

        val renamedParent = costCenterRepository.findByExternalId(carId)!!.apply { name = "Auto" }

        runWhileOtherTransactionHolds({ costCenterService.update(renamedParent) }) { costCenterService.update(moved) }

        assertThat(costCenterRepository.findByExternalId(othersId)!!.fullName).isEqualTo("Auto > Outros")
        assertThat(costCenterRepository.findByExternalId(UUID.fromString(TAXES_ID))!!.fullName)
            .isEqualTo("Auto > Impostos")
    }

    @Test
    fun `should build the full name from the parent renamed while a cost center is created under it`() {

        val carId = UUID.fromString(CAR_ID)

        val created = CostCenter(name = "Pecas", fullName = "Pecas", parent = costCenterRepository.findByExternalId(carId))

        val renamedParent = costCenterRepository.findByExternalId(carId)!!.apply { name = "Auto" }

        val createdId = runWhileOtherTransactionHolds({ costCenterService.update(renamedParent) }) { costCenterService.create(created) }

        assertThat(costCenterRepository.findByExternalId(createdId)!!.fullName).isEqualTo("Auto > Pecas")
    }

    @Test
    fun `should rebuild the full name of a cost center created under a child while the root is renamed`() {

        val taxes = findCostCenter(TAXES_ID)
        val created = CostCenter(name = "Ipva", fullName = "Ipva", parent = taxes)
        val renamedRoot = findCostCenter(CAR_ID).apply { name = "Auto" }

        runWhileOtherTransactionHolds({ costCenterService.create(created) }) { costCenterService.update(renamedRoot) }

        assertThat(fullNameOf(created.externalId.toString())).isEqualTo("Auto > Impostos > Ipva")
    }

    @Test
    fun `should rename the root while a descendant with a lower id than its parent is edited`() {

        val tires = createCostCenter("Pneus", null)
        val wheels = createCostCenter("Rodas", CAR_ID)
        costCenterService.update(findCostCenter(tires).apply { parent = findCostCenter(wheels) })

        val wheelsId = findCostCenter(wheels).id!!
        val editedTires = findCostCenter(tires).apply { description = "Aro 16" }
        val renamedRoot = findCostCenter(CAR_ID).apply { name = "Auto" }

        runWhileOtherTransactionHolds(
            write = { costCenterRepository.lockAndFindFullName(wheelsId) },
            writeBeforeCommit = { costCenterService.update(editedTires) }
        ) { costCenterService.update(renamedRoot) }

        assertThat(fullNameOf(tires)).isEqualTo("Auto > Rodas > Pneus")
    }

    @Test
    fun `should rename a cost center with the same number of statements for any number of descendants`() {

        val withOneDescendant = statementsToUpdate(CAR_ID) { it.name = "Auto" }

        val wheels = createCostCenter("Rodas", TAXES_ID)
        val tires = createCostCenter("Pneus", wheels)
        createCostCenter("Seguro", CAR_ID)

        assertThat(statementsToUpdate(CAR_ID) { it.name = "Veiculo" }).isEqualTo(withOneDescendant)
        assertThat(fullNameOf(tires)).isEqualTo("Veiculo > Impostos > Rodas > Pneus")
    }

    @Test
    fun `should move a cost center with the same number of statements for any depth of the new parent`() {

        val wheels = createCostCenter("Rodas", TAXES_ID)
        val tires = createCostCenter("Pneus", wheels)
        val insurance = createCostCenter("Seguro", null)
        createCostCenter("Franquia", insurance)
        val fees = createCostCenter("Taxas", null)
        createCostCenter("Multas", fees)

        val underRoot = statementsToUpdate(insurance) { it.parent = findCostCenter(OTHERS_ID) }
        val underLeaf = statementsToUpdate(fees) { it.parent = findCostCenter(tires) }

        assertThat(underLeaf).isEqualTo(underRoot)
    }

    @Test
    @Timeout(value = 30, threadMode = Timeout.ThreadMode.SEPARATE_THREAD)
    fun `should finish the cost center tree over a cycle already stored and not repeat rows`() {

        dsl.execute(
            "UPDATE registration.cost_centers SET id_parent = (SELECT id FROM registration.cost_centers WHERE external_id = ?::uuid) " +
                "WHERE external_id = ?::uuid",
            TAXES_ID,
            CAR_ID
        )

        val rows = try {
            dsl.fetch(
                "SELECT id_cost_center, id_ancestor FROM registration.cost_center_tree " +
                    "WHERE id_cost_center IN (SELECT id FROM registration.cost_centers WHERE external_id IN (?::uuid, ?::uuid)) " +
                    "LIMIT 1000",
                CAR_ID,
                TAXES_ID
            ).map { it.get(0, Long::class.java) to it.get(1, Long::class.java) }
        } finally {
            dsl.execute("UPDATE registration.cost_centers SET id_parent = NULL WHERE external_id = ?::uuid", CAR_ID)
        }

        assertThat(rows).hasSize(4).doesNotHaveDuplicates()
    }

    private fun findCostCenter(id: String): CostCenter = costCenterRepository.findByExternalId(UUID.fromString(id))!!

    private fun statementsToUpdate(id: String, change: (CostCenter) -> Unit): Int {

        val costCenter = findCostCenter(id).also(change)

        queryCounter.reset()
        costCenterService.update(costCenter)

        return queryCounter.total()
    }

    private fun <T> runWhileOtherTransactionHolds(
        write: () -> Unit,
        writeBeforeCommit: () -> Unit = {},
        action: () -> T
    ): T {

        val written = CountDownLatch(1)
        val release = CountDownLatch(1)
        val writingPid = AtomicInteger()
        val outcome = CompletableFuture<T>()
        val pool = Executors.newFixedThreadPool(2)

        try {
            val writing = pool.submit {
                transactionTemplate.execute {
                    write()
                    writingPid.set(dsl.fetchOne("SELECT pg_backend_pid()")!!.get(0, Int::class.java))
                    written.countDown()
                    release.await(FUTURE_TIMEOUT_SECONDS, TimeUnit.SECONDS)
                    writeBeforeCommit()
                }
            }

            assertThat(written.await(LATCH_TIMEOUT_SECONDS, TimeUnit.SECONDS)).isTrue()

            pool.submit { runCatching(action).onSuccess(outcome::complete).onFailure(outcome::completeExceptionally) }

            awaitUntil { outcome.isDone || isBlockedBy(writingPid.get()) }
            release.countDown()

            writing.get(FUTURE_TIMEOUT_SECONDS, TimeUnit.SECONDS)
            return outcome.get(FUTURE_TIMEOUT_SECONDS, TimeUnit.SECONDS)
        } finally {
            release.countDown()
            pool.shutdownNow()
        }
    }

    private fun isBlockedBy(pid: Int): Boolean = dsl.fetchExists(
        dsl.selectOne().from("pg_stat_activity").where("? = ANY(pg_blocking_pids(pid))", pid)
    )

    private fun awaitUntil(condition: () -> Boolean) {
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(LATCH_TIMEOUT_SECONDS)
        while (!condition() && System.nanoTime() < deadline) {
            Thread.sleep(POLL_INTERVAL_MILLIS)
        }
    }

    companion object {
        private const val ENDPOINT_URL = "/private/v1/registration/cost-centers"
        private const val OTHERS_ID = "52e3456b-1b0d-42c5-8be0-07ddaecce441"
        private const val CAR_ID = "3cb5732d-2551-4eb9-8b41-f5d312ba7aac"
        private const val TAXES_ID = "99a9e2df-0980-4724-b9a4-bba7d8c12120"
        private const val LATCH_TIMEOUT_SECONDS = 3L
        private const val FUTURE_TIMEOUT_SECONDS = 30L
        private const val POLL_INTERVAL_MILLIS = 20L
    }
}
