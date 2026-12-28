package br.com.webbudget.server.application.mappers.financial

import br.com.webbudget.server.application.payloads.financial.CompositionClassificationView
import br.com.webbudget.server.application.payloads.financial.CompositionCostCenterView
import br.com.webbudget.server.application.payloads.financial.CompositionIncomeSourceView
import br.com.webbudget.server.application.payloads.financial.CompositionSeasonalityView
import br.com.webbudget.server.application.payloads.financial.CompositionView
import br.com.webbudget.server.domain.entities.financial.Composition
import org.springframework.stereotype.Component

@Component
class CompositionMapper {

    fun mapToView(composition: Composition, cut: String): CompositionView = CompositionView(
        cut = cut,
        years = composition.years,
        expenses = composition.expenses,
        revenues = composition.revenues,
        costCenters = composition.costCenters.map { costCenter ->
            CompositionCostCenterView(
                id = costCenter.id,
                name = costCenter.name,
                parent = costCenter.parent,
                value = costCenter.value
            )
        },
        classifications = composition.classifications.map { classification ->
            CompositionClassificationView(
                id = classification.id,
                name = classification.name,
                costCenter = classification.costCenter,
                value = classification.value
            )
        },
        seasonality = composition.seasonality.map { seasonality ->
            CompositionSeasonalityView(id = seasonality.id, name = seasonality.name, months = seasonality.months)
        },
        incomeSources = composition.incomeSources.map { source ->
            CompositionIncomeSourceView(id = source.id, name = source.name, value = source.value)
        }
    )
}
