package br.com.webbudget.server.infrastructure.repository.registration

import br.com.webbudget.server.domain.entities.registration.CostCenter
import br.com.webbudget.server.domain.exceptions.ResourceNotFoundException
import br.com.webbudget.server.infrastructure.repository.concurrentUpdate
import br.com.webbudget.server.infrastructure.repository.containsIgnoringAccents
import br.com.webbudget.server.infrastructure.repository.excluding
import br.com.webbudget.server.infrastructure.repository.pagedModelOf
import br.com.webbudget.server.infrastructure.repository.toOrderBy
import br.com.webbudget.server.jooq.registration.tables.CostCenters
import br.com.webbudget.server.jooq.registration.tables.records.CostCentersRecord
import br.com.webbudget.server.jooq.registration.tables.references.COST_CENTERS
import br.com.webbudget.server.jooq.registration.tables.references.COST_CENTER_TREE
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.data.domain.Pageable
import org.springframework.data.web.PagedModel
import org.springframework.stereotype.Repository
import java.time.LocalDateTime
import java.util.UUID

@Repository
class CostCenterRepository(
    private val dsl: DSLContext
) {

    private val costCenterTree = COST_CENTER_TREE.`as`("cost_center_tree")

    fun findByExternalId(externalId: UUID): CostCenter? {

        val costCenters = COST_CENTERS.`as`("cost_centers")
        val parents = COST_CENTERS.`as`("parents")

        val record = dsl.select()
            .from(costCenters)
            .leftJoin(parents).on(parents.ID.eq(costCenters.ID_PARENT))
            .where(costCenters.EXTERNAL_ID.eq(externalId))
            .fetchOne() ?: return null

        val parent = record.get(parents.ID)?.let { record.into(parents).toCostCenter() }

        return record.into(costCenters).toCostCenter(parent)
    }

    fun findParentId(id: Long): Long? = dsl.select(COST_CENTERS.ID_PARENT)
        .from(COST_CENTERS)
        .where(COST_CENTERS.ID.eq(id))
        .fetchOne(COST_CENTERS.ID_PARENT)

    fun findAncestorIds(id: Long): Set<Long> = dsl.select(costCenterTree.ID_ANCESTOR)
        .from(costCenterTree)
        .where(costCenterTree.ID_COST_CENTER.eq(id))
        .fetchSet { record -> record.value1()!! }

    private fun findDescendantIds(id: Long): Set<Long> = dsl.select(costCenterTree.ID_COST_CENTER)
        .from(costCenterTree)
        .where(costCenterTree.ID_ANCESTOR.eq(id))
        .and(costCenterTree.DEPTH.gt(0))
        .fetchSet { record -> record.value1()!! }

    fun lockHierarchy(costCenterId: Long, parentId: Long) {

        var lockedIds = emptySet<Long>()

        while (true) {
            val ids = findAncestorIds(parentId) + costCenterId + findDescendantIds(costCenterId)

            if (lockedIds.containsAll(ids)) {
                return
            }

            dsl.select(COST_CENTERS.ID)
                .from(COST_CENTERS)
                .where(COST_CENTERS.ID.`in`(ids))
                .orderBy(COST_CENTERS.ID)
                .forNoKeyUpdate()
                .fetch()

            lockedIds = lockedIds + ids
        }
    }

    fun lockAndFindDescendants(parent: CostCenter): List<CostCenter> {

        var lockedIds = emptySet<Long>()

        while (true) {
            val records = lockDescendants(parent.id!!)
            val ids = records.map { it.id!! }

            if (lockedIds.containsAll(ids)) {
                return records.toDescendantsOf(parent)
            }

            lockedIds = lockedIds + ids
        }
    }

    private fun lockDescendants(parentId: Long): List<CostCentersRecord> {

        val costCenters = COST_CENTERS.`as`("cost_centers")

        return dsl.select(costCenters.asterisk())
            .from(costCenters)
            .join(costCenterTree).on(costCenterTree.ID_COST_CENTER.eq(costCenters.ID))
            .where(costCenterTree.ID_ANCESTOR.eq(parentId))
            .and(costCenterTree.DEPTH.gt(0))
            .orderBy(costCenterTree.DEPTH, costCenters.ID)
            .forNoKeyUpdate()
            .of(costCenters)
            .fetch { record -> record.into(costCenters) }
    }

    private fun List<CostCentersRecord>.toDescendantsOf(parent: CostCenter): List<CostCenter> {

        val costCentersById = mutableMapOf(parent.id!! to parent)

        return map { record ->
            record.toCostCenter(costCentersById.getValue(record.idParent!!))
                .also { costCentersById[it.id!!] = it }
        }
    }

    fun lockAndFindFullName(id: Long): String = dsl.select(COST_CENTERS.FULL_NAME)
        .from(COST_CENTERS)
        .where(COST_CENTERS.ID.eq(id))
        .forShare()
        .fetchOne(COST_CENTERS.FULL_NAME) ?: throw ResourceNotFoundException()

    fun findAll(filter: String?, active: Boolean?, pageable: Pageable): PagedModel<CostCenter> {

        val costCenters = COST_CENTERS.`as`("cost_centers")

        val condition = filterCondition(costCenters, filter, active)

        val sortable = mapOf(
            "name" to costCenters.NAME,
            "fullName" to costCenters.FULL_NAME,
            "active" to costCenters.ACTIVE,
            "description" to costCenters.DESCRIPTION,
            "incomeBudget" to costCenters.INCOME_BUDGET,
            "expenseBudget" to costCenters.EXPENSE_BUDGET,
            "createdOn" to costCenters.CREATED_ON
        )

        val content = dsl.selectFrom(costCenters)
            .where(condition)
            .orderBy(pageable.toOrderBy(sortable, costCenters.CREATED_ON, costCenters.ID))
            .limit(pageable.pageSize)
            .offset(pageable.offset)
            .fetch { record -> record.toCostCenter() }

        val total = dsl.fetchCount(costCenters, condition)

        return pagedModelOf(content, pageable, total.toLong())
    }

    fun countByActive(filter: String?): Map<Boolean, Int> {

        val costCenters = COST_CENTERS.`as`("cost_centers")

        return dsl.select(costCenters.ACTIVE, DSL.count())
            .from(costCenters)
            .where(filterCondition(costCenters, filter, null))
            .groupBy(costCenters.ACTIVE)
            .fetch()
            .associate { record -> record.value1()!! to record.value2()!! }
    }

    private fun filterCondition(costCenters: CostCenters, filter: String?, active: Boolean?): Condition {

        val textCondition = filter?.let { text ->
            DSL.or(
                costCenters.NAME.containsIgnoringAccents(text),
                costCenters.FULL_NAME.containsIgnoringAccents(text),
                costCenters.DESCRIPTION.containsIgnoringAccents(text)
            )
        }

        return DSL.and(listOfNotNull(active?.let { costCenters.ACTIVE.eq(it) }, textCondition))
    }

    fun existsByName(name: String, excludingExternalId: UUID? = null): Boolean = dsl.fetchExists(
        dsl.selectOne().from(COST_CENTERS)
            .where(COST_CENTERS.NAME.equalIgnoreCase(name))
            .and(COST_CENTERS.EXTERNAL_ID.excluding(excludingExternalId))
    )

    fun existsByFullName(fullName: String, excludingExternalId: UUID? = null): Boolean = dsl.fetchExists(
        dsl.selectOne().from(COST_CENTERS)
            .where(COST_CENTERS.FULL_NAME.equalIgnoreCase(fullName))
            .and(COST_CENTERS.EXTERNAL_ID.excluding(excludingExternalId))
    )

    fun insert(costCenter: CostCenter): CostCenter {

        val now = LocalDateTime.now()

        val record = dsl.insertInto(COST_CENTERS)
            .set(COST_CENTERS.EXTERNAL_ID, UUID.randomUUID())
            .set(COST_CENTERS.VERSION, 0)
            .set(COST_CENTERS.CREATED_ON, now)
            .set(COST_CENTERS.LAST_UPDATE, now)
            .set(COST_CENTERS.ACTIVE, costCenter.active)
            .set(COST_CENTERS.NAME, costCenter.name)
            .set(COST_CENTERS.FULL_NAME, costCenter.fullName)
            .set(COST_CENTERS.DESCRIPTION, costCenter.description)
            .set(COST_CENTERS.INCOME_BUDGET, costCenter.incomeBudget)
            .set(COST_CENTERS.EXPENSE_BUDGET, costCenter.expenseBudget)
            .set(COST_CENTERS.ID_PARENT, costCenter.parent?.id)
            .returning()
            .fetchSingle()

        costCenter.restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
        return costCenter
    }

    fun update(costCenter: CostCenter): CostCenter {
        val record = updateStatement(costCenter)
            .returning()
            .fetchOne() ?: throw concurrentUpdate()

        costCenter.restore(record.id, record.externalId, record.version, record.createdOn, record.lastUpdate)
        return costCenter
    }

    fun updateAll(costCenters: List<CostCenter>) {

        if (costCenters.isEmpty()) {
            return
        }

        val updatedRows = dsl.batch(costCenters.map { updateStatement(it) }).execute()

        if (0 in updatedRows) {
            throw concurrentUpdate()
        }
    }

    private fun updateStatement(costCenter: CostCenter) = dsl.update(COST_CENTERS)
        .set(COST_CENTERS.ACTIVE, costCenter.active)
        .set(COST_CENTERS.NAME, costCenter.name)
        .set(COST_CENTERS.FULL_NAME, costCenter.fullName)
        .set(COST_CENTERS.DESCRIPTION, costCenter.description)
        .set(COST_CENTERS.INCOME_BUDGET, costCenter.incomeBudget)
        .set(COST_CENTERS.EXPENSE_BUDGET, costCenter.expenseBudget)
        .set(COST_CENTERS.ID_PARENT, costCenter.parent?.id)
        .set(COST_CENTERS.VERSION, COST_CENTERS.VERSION.plus(1))
        .set(COST_CENTERS.LAST_UPDATE, LocalDateTime.now())
        .where(COST_CENTERS.ID.eq(costCenter.id))
        .and(COST_CENTERS.VERSION.eq(costCenter.version))

    fun delete(costCenter: CostCenter) {
        dsl.deleteFrom(COST_CENTERS)
            .where(COST_CENTERS.ID.eq(costCenter.id))
            .execute()
    }
}
