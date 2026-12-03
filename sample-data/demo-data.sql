-- Dados de demonstração do webBudget: 8 períodos mensais ancorados no mês corrente na hora da carga.
-- 6 fechados (M-6 a M-1, como o fechamento do app os deixa), o atual (M, aberto) e o próximo (M+1, aberto).
-- Pressupõe a base migrada, o admin criado e os cadastros de registrations.sql carregados, sem períodos.
-- Sem BEGIN/COMMIT: roda dentro da transação do reset. A variação vem de um hash fixo, então o conteúdo é o mesmo a cada carga.

CREATE OR REPLACE FUNCTION pg_temp.demo_unit(seed text) RETURNS numeric
LANGUAGE sql IMMUTABLE AS
$$ SELECT (hashtextextended(seed, 42) & 2147483647)::numeric / 2147483648 $$;

DO $demo$
DECLARE
    reference_today date;
    current_month date;
    history_start date;
    registered_on timestamp;
    month_names text[] := ARRAY[
        'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
        'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
    ];
    plan_row record;
    invoice_row record;
    transfer_row record;
    compartment_row record;
    movement_id bigint;
    occurred_at timestamp;
    movement_version integer;
    invoice_total numeric(15, 2);
    payment_due date;
    month_start date;
    same_month_due date;
    next_month_start date;
    previous_balance numeric(15, 2);
    resulting_balance numeric(15, 2);
    transfer_id bigint;
    compartment_movement_id bigint;
    last_payment_at timestamp;
    import_id bigint;
    saved_at timestamp;
BEGIN
    SET LOCAL TIME ZONE 'America/Sao_Paulo';
    SET LOCAL client_min_messages TO warning;
    PERFORM setseed(0.42);

    reference_today := current_date;
    current_month := date_trunc('month', reference_today)::date;

    IF NOT EXISTS (SELECT 1 FROM administration.users WHERE email = 'admin@webbudget.com.br') THEN
        RAISE EXCEPTION 'admin@webbudget.com.br não encontrado: suba o server e espere as migrações terminarem antes de carregar os dados';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM registration.cost_centers) OR NOT EXISTS (SELECT 1 FROM registration.classifications) THEN
        RAISE EXCEPTION 'cadastros não encontrados: carregue registrations.sql antes do gerador';
    END IF;

    IF EXISTS (SELECT 1 FROM registration.financial_periods) OR EXISTS (SELECT 1 FROM registration.wallets) THEN
        RAISE EXCEPTION 'a base já tem períodos ou carteiras: o gerador pressupõe uma base limpa';
    END IF;

    DROP TABLE IF EXISTS demo_periods, demo_instruments, demo_recurring, demo_templates, demo_plan,
        demo_purchase_templates, demo_installment_plans, demo_ledger, demo_reconciliations, demo_transfers,
        demo_compartment_events, demo_import_purchases;

    CREATE TEMP TABLE demo_periods (
        period_offset integer PRIMARY KEY,
        id bigint NOT NULL,
        starting_at date NOT NULL,
        ending_at date NOT NULL,
        name text NOT NULL,
        created_on timestamp NOT NULL,
        closed boolean NOT NULL
    );

    CREATE TEMP TABLE demo_instruments (
        code text PRIMARY KEY,
        id_wallet bigint,
        id_card bigint
    );

    CREATE TEMP TABLE demo_ledger (
        seq integer GENERATED ALWAYS AS IDENTITY,
        id_wallet bigint NOT NULL,
        occurred_at timestamp NOT NULL,
        direction text NOT NULL,
        origin text NOT NULL,
        value numeric(15, 2) NOT NULL,
        name text NOT NULL,
        id_movement bigint,
        id_financial_period bigint,
        id_transfer bigint,
        id_compartment_movement bigint
    );

    WITH months AS (
        SELECT offsets AS period_offset, (current_month + make_interval(months => offsets))::date AS starting_at
        FROM generate_series(-6, 1) AS offsets
    ),
    inserted AS (
        INSERT INTO registration.financial_periods (
            external_id, version, created_on, name, starting_at, ending_at, status, expenses_goal, revenues_goal
        )
        SELECT
            gen_random_uuid(),
            0,
            LEAST(months.starting_at::timestamp - interval '2 days' + interval '9 hours', localtimestamp),
            month_names[extract(month FROM months.starting_at)::integer] || '/' || extract(year FROM months.starting_at)::integer,
            months.starting_at,
            (months.starting_at + interval '1 month' - interval '1 day')::date,
            'OPEN',
            round(9300 + pg_temp.demo_unit('expenses-goal-' || months.period_offset) * 1500, -1),
            10500
        FROM months
        ORDER BY months.period_offset
        RETURNING id, name, starting_at, ending_at, created_on
    )
    INSERT INTO demo_periods (period_offset, id, starting_at, ending_at, name, created_on, closed)
    SELECT months.period_offset, inserted.id, inserted.starting_at, inserted.ending_at, inserted.name, inserted.created_on,
           months.period_offset < 0
    FROM inserted
    JOIN months ON months.starting_at = inserted.starting_at;

    history_start := (SELECT min(starting_at) FROM demo_periods);
    registered_on := history_start::timestamp - interval '30 days' + interval '10 hours';

    INSERT INTO registration.wallets (
        external_id, version, created_on, name, type, current_balance, active, description, bank, agency, number
    )
    VALUES
        (gen_random_uuid(), 0, registered_on, 'Conta Corrente Aurora', 'BANK_ACCOUNT', 9500.00, TRUE, NULL, 'Banco Aurora', '0001', '12345-6'),
        (gen_random_uuid(), 0, registered_on, 'Conta Digital Horizonte', 'BANK_ACCOUNT', 3200.00, TRUE, NULL, 'Banco Horizonte', '0231', '67890-1'),
        (gen_random_uuid(), 0, registered_on, 'Reserva Financeira', 'BANK_ACCOUNT', 12000.00, TRUE, NULL, 'Banco Aurora', '0001', '98765-4'),
        (gen_random_uuid(), 0, registered_on, 'Carteira de Investimentos', 'INVESTMENT', 5000.00, TRUE, NULL, 'Corretora Demo', '0001', '55501-2'),
        (gen_random_uuid(), 0, registered_on, 'Dinheiro em Espécie', 'PERSONAL', 150.00, TRUE, NULL, NULL, NULL, NULL);

    INSERT INTO demo_instruments (code, id_wallet)
    SELECT codes.code, wallets.id
    FROM (VALUES
        ('MAIN', 'Conta Corrente Aurora'),
        ('SECONDARY', 'Conta Digital Horizonte'),
        ('RESERVE', 'Reserva Financeira'),
        ('INVEST', 'Carteira de Investimentos'),
        ('CASH', 'Dinheiro em Espécie')
    ) AS codes (code, wallet_name)
    JOIN registration.wallets AS wallets ON wallets.name = codes.wallet_name;

    INSERT INTO registration.compartments (
        external_id, version, created_on, name, type, balance, description, target_value, target_date, id_wallet
    )
    SELECT
        gen_random_uuid(), 0, registered_on, compartments.name, compartments.type, 0, compartments.description,
        compartments.target_value, compartments.target_date,
        (SELECT id_wallet FROM demo_instruments WHERE code = 'RESERVE')
    FROM (VALUES
        ('Reserva de emergência', 'RESERVE', NULL::varchar, NULL::numeric, NULL::date),
        ('Viagem', 'GOAL', 'Viagem de fim de ano', 6000.00, (current_month + interval '9 months')::date)
    ) AS compartments (name, type, description, target_value, target_date);

    WITH inserted AS (
        INSERT INTO registration.cards (
            external_id, version, created_on, active, name, last_four_digits, invoice_payment_day, flag, id_wallet
        )
        VALUES
            (gen_random_uuid(), 0, registered_on, TRUE, 'Cartão Aurora Platinum', '4821', 10, 'Mastercard',
                (SELECT id_wallet FROM demo_instruments WHERE code = 'MAIN')),
            (gen_random_uuid(), 0, registered_on, TRUE, 'Cartão Horizonte Gold', '7305', 20, 'Visa',
                (SELECT id_wallet FROM demo_instruments WHERE code = 'SECONDARY'))
        RETURNING id, last_four_digits
    )
    INSERT INTO demo_instruments (code, id_card)
    SELECT CASE inserted.last_four_digits WHEN '4821' THEN 'CARD_A' ELSE 'CARD_B' END, inserted.id
    FROM inserted;

    INSERT INTO financial.invoices (external_id, version, created_on, status, id_card, id_financial_period, closed_automatically)
    SELECT gen_random_uuid(), 0, periods.created_on, 'OPEN', instruments.id_card, periods.id, FALSE
    FROM demo_periods AS periods
    CROSS JOIN demo_instruments AS instruments
    WHERE instruments.id_card IS NOT NULL
    ORDER BY periods.period_offset, instruments.code;

    CREATE TEMP TABLE demo_recurring (
        key text PRIMARY KEY,
        id bigint,
        name text NOT NULL,
        type text NOT NULL,
        value_kind text NOT NULL,
        base_value numeric(15, 2) NOT NULL,
        changed_value numeric(15, 2),
        change_offset integer,
        change_reason text,
        installments integer,
        cost_center_name text NOT NULL,
        classification_name text NOT NULL,
        due_day integer NOT NULL,
        instrument text NOT NULL,
        forgotten boolean NOT NULL DEFAULT FALSE
    );

    INSERT INTO demo_recurring (
        key, name, type, value_kind, base_value, changed_value, change_offset, change_reason, installments,
        cost_center_name, classification_name, due_day, instrument, forgotten
    )
    VALUES
        ('salary', 'Salário', 'INCOME', 'FIXED', 9800.00, NULL, NULL, NULL, NULL, 'Renda', 'Salário', 5, 'MAIN', FALSE),
        ('rent', 'Aluguel', 'EXPENSE', 'FIXED', 1750.00, 1850.00, -2, 'Reajuste anual do contrato', NULL,
            'Essenciais > Moradia', 'Aluguel ou prestação', 5, 'MAIN', FALSE),
        ('condominium', 'Condomínio', 'EXPENSE', 'FIXED', 520.00, NULL, NULL, NULL, NULL,
            'Essenciais > Moradia', 'Condomínio', 10, 'MAIN', FALSE),
        ('energy', 'Conta de energia', 'EXPENSE', 'VARIABLE', 210.00, NULL, NULL, NULL, NULL,
            'Essenciais > Moradia', 'Energia', 15, 'MAIN', FALSE),
        ('internet', 'Internet fibra', 'EXPENSE', 'FIXED', 119.90, NULL, NULL, NULL, NULL,
            'Essenciais > Moradia', 'Internet e telefone', 3, 'MAIN', TRUE),
        ('streaming', 'Streaming de vídeo e música', 'EXPENSE', 'FIXED', 55.90, NULL, NULL, NULL, NULL,
            'Estilo de vida > Lazer', 'Streaming e assinaturas', 12, 'CARD_A', FALSE),
        ('gym', 'Academia', 'EXPENSE', 'FIXED', 129.90, NULL, NULL, NULL, NULL,
            'Estilo de vida > Pessoal', 'Academia e esportes', 7, 'MAIN', FALSE),
        ('health', 'Plano de saúde', 'EXPENSE', 'FIXED', 640.00, 672.00, -1, 'Reajuste anual da operadora', NULL,
            'Essenciais > Saúde', 'Plano de saúde', 10, 'MAIN', FALSE),
        ('renovation', 'Reforma do banheiro', 'EXPENSE', 'FIXED', 480.00, NULL, NULL, NULL, 10,
            'Essenciais > Moradia', 'Manutenção da casa', 20, 'MAIN', FALSE);

    WITH inserted AS (
        INSERT INTO financial.recurring_movements (
            external_id, version, created_on, name, type, value_kind, installments, first_installment, auto_launch, active,
            id_cost_center, id_classification, id_card
        )
        SELECT
            gen_random_uuid(), 0, history_start::timestamp - interval '5 days' + interval '9 hours', recurring.name,
            recurring.type, recurring.value_kind, recurring.installments, 1, TRUE, TRUE, cost_centers.id, classifications.id,
            CASE WHEN recurring.instrument = 'CARD_A' THEN (SELECT id_card FROM demo_instruments WHERE code = 'CARD_A') END
        FROM demo_recurring AS recurring
        JOIN registration.cost_centers AS cost_centers ON cost_centers.full_name = recurring.cost_center_name
        JOIN registration.classifications AS classifications ON classifications.name = recurring.classification_name
        ORDER BY recurring.key
        RETURNING id, name
    )
    UPDATE demo_recurring
    SET id = inserted.id
    FROM inserted
    WHERE demo_recurring.name = inserted.name;

    INSERT INTO financial.recurring_values (external_id, version, created_on, id_recurring_movement, value, reason, valid_from)
    SELECT gen_random_uuid(), 0, history_start::timestamp - interval '5 days' + interval '9 hours', recurring.id,
           recurring.base_value, 'Valor inicial', history_start::timestamp - interval '5 days' + interval '9 hours'
    FROM demo_recurring AS recurring
    UNION ALL
    SELECT gen_random_uuid(), 0, periods.starting_at::timestamp + interval '8 hours 30 minutes', recurring.id,
           recurring.changed_value, recurring.change_reason, periods.starting_at::timestamp + interval '8 hours 30 minutes'
    FROM demo_recurring AS recurring
    JOIN demo_periods AS periods ON periods.period_offset = recurring.change_offset
    WHERE recurring.changed_value IS NOT NULL;

    CREATE TEMP TABLE demo_templates (
        code text PRIMARY KEY,
        type text NOT NULL,
        names text[] NOT NULL,
        cost_center_name text NOT NULL,
        classification_name text NOT NULL,
        occurrences integer NOT NULL,
        min_value numeric NOT NULL,
        max_value numeric NOT NULL,
        instrument text NOT NULL,
        first_day integer NOT NULL,
        last_day integer NOT NULL,
        every integer NOT NULL DEFAULT 1,
        discounted boolean NOT NULL DEFAULT FALSE
    );

    INSERT INTO demo_templates (
        code, type, names, cost_center_name, classification_name, occurrences, min_value, max_value, instrument,
        first_day, last_day, every, discounted
    )
    VALUES
        ('groceries', 'EXPENSE', ARRAY['Mercado Bom Preço', 'Supermercado Central', 'Hortifruti do Bairro', 'Mercado Aurora'],
            'Essenciais > Alimentação', 'Mercado', 5, 140, 420, 'MAIN', 2, 28, 1, TRUE),
        ('restaurants', 'EXPENSE', ARRAY['Restaurante Sabor Caseiro', 'Pizzaria Napoli', 'Padaria Pão Quente', 'Café da Praça'],
            'Essenciais > Alimentação', 'Refeições fora', 3, 45, 130, 'CARD_A', 3, 27, 1, FALSE),
        ('delivery', 'EXPENSE', ARRAY['Delivery Pizza Express', 'Hamburgueria Brasa', 'Marmitaria Dona Rosa'],
            'Essenciais > Alimentação', 'Delivery', 3, 38, 85, 'CARD_A', 4, 26, 1, FALSE),
        ('fuel', 'EXPENSE', ARRAY['Posto Estrela', 'Posto Rota 7'],
            'Essenciais > Transporte', 'Combustível ou recarga', 3, 120, 210, 'CARD_B', 3, 27, 1, FALSE),
        ('rides', 'EXPENSE', ARRAY['Corrida de aplicativo', 'Recarga do bilhete único'],
            'Essenciais > Transporte', 'Transporte público e apps', 3, 18, 55, 'CASH', 2, 28, 1, FALSE),
        ('parking', 'EXPENSE', ARRAY['Estacionamento Centro', 'Pedágio Rodovia'],
            'Essenciais > Transporte', 'Estacionamento e pedágio', 2, 12, 48, 'CASH', 5, 25, 1, FALSE),
        ('pharmacy', 'EXPENSE', ARRAY['Farmácia Saúde Total', 'Drogaria Vida'],
            'Essenciais > Saúde', 'Farmácia', 2, 35, 140, 'MAIN', 4, 26, 1, FALSE),
        ('checkups', 'EXPENSE', ARRAY['Consulta dermatológica', 'Exames de rotina', 'Consulta odontológica'],
            'Essenciais > Saúde', 'Consultas e exames', 1, 150, 380, 'MAIN', 6, 24, 1, FALSE),
        ('water', 'EXPENSE', ARRAY['Conta de água'],
            'Essenciais > Moradia', 'Água', 1, 78, 112, 'MAIN', 2, 2, 1, FALSE),
        ('maintenance', 'EXPENSE', ARRAY['Eletricista residencial', 'Material de construção', 'Encanador'],
            'Essenciais > Moradia', 'Manutenção da casa', 1, 90, 340, 'MAIN', 8, 24, 1, FALSE),
        ('courses', 'EXPENSE', ARRAY['Livraria Página Viva', 'Curso de inglês online'],
            'Essenciais > Educação', 'Cursos e livros', 1, 50, 190, 'CARD_A', 5, 25, 1, FALSE),
        ('personal-care', 'EXPENSE', ARRAY['Barbearia Corte Fino', 'Salão Estilo', 'Perfumaria Essência'],
            'Estilo de vida > Pessoal', 'Cuidados pessoais', 2, 45, 160, 'CARD_B', 3, 27, 1, FALSE),
        ('clothing', 'EXPENSE', ARRAY['Loja Moda Urbana', 'Calçados Passo Certo'],
            'Estilo de vida > Pessoal', 'Vestuário', 1, 120, 380, 'CARD_B', 6, 26, 1, FALSE),
        ('pets', 'EXPENSE', ARRAY['Pet Shop Amigo Fiel', 'Clínica Veterinária Patinhas'],
            'Estilo de vida > Pessoal', 'Pets', 2, 60, 260, 'MAIN', 4, 27, 1, FALSE),
        ('gifts', 'EXPENSE', ARRAY['Presente de aniversário', 'Doação para instituição'],
            'Estilo de vida > Pessoal', 'Presentes e doações', 1, 60, 200, 'MAIN', 10, 24, 1, FALSE),
        ('leisure', 'EXPENSE', ARRAY['Cinema Multiplex', 'Show na Praça', 'Parque Aquático', 'Teatro Municipal'],
            'Estilo de vida > Lazer', 'Passeios e eventos', 2, 60, 220, 'CARD_A', 5, 28, 1, FALSE),
        ('reserve-yield', 'INCOME', ARRAY['Rendimentos da reserva'],
            'Renda', 'Rendimentos', 1, 62, 95, 'RESERVE', 28, 28, 1, FALSE),
        ('invest-yield', 'INCOME', ARRAY['Rendimentos da carteira'],
            'Renda', 'Rendimentos', 1, 40, 90, 'INVEST', 27, 27, 1, FALSE),
        ('freelance', 'INCOME', ARRAY['Projeto freelance'],
            'Renda', 'Renda extra e serviços', 1, 900, 2200, 'MAIN', 15, 25, 2, FALSE),
        ('refund', 'INCOME', ARRAY['Reembolso do plano de saúde'],
            'Renda', 'Reembolsos', 1, 180, 420, 'MAIN', 12, 20, 3, FALSE);

    CREATE TEMP TABLE demo_plan (
        plan_id integer GENERATED ALWAYS AS IDENTITY,
        period_offset integer NOT NULL,
        due_date date NOT NULL,
        due_edited boolean NOT NULL,
        name text NOT NULL,
        type text NOT NULL,
        value numeric(15, 2) NOT NULL,
        cost_center_name text NOT NULL,
        classification_name text NOT NULL,
        instrument text NOT NULL,
        recurring_key text,
        installment integer,
        forgotten boolean NOT NULL DEFAULT FALSE,
        discount numeric(15, 2) NOT NULL DEFAULT 0,
        paid_on date
    );

    INSERT INTO demo_plan (
        period_offset, due_date, due_edited, name, type, value, cost_center_name, classification_name, instrument,
        recurring_key, installment, forgotten
    )
    SELECT
        periods.period_offset,
        LEAST(periods.starting_at + (recurring.due_day - 1), periods.ending_at),
        LEAST(periods.starting_at + (recurring.due_day - 1), periods.ending_at) <> periods.ending_at,
        CASE WHEN recurring.installments IS NULL THEN recurring.name
             ELSE recurring.name || ' ' || (periods.period_offset + 7) || '/' || recurring.installments END,
        recurring.type,
        CASE
            WHEN recurring.value_kind = 'VARIABLE'
                THEN round(170 + pg_temp.demo_unit(recurring.key || '-' || periods.period_offset) * 120, 2)
            WHEN recurring.changed_value IS NOT NULL AND periods.period_offset >= recurring.change_offset
                THEN recurring.changed_value
            ELSE recurring.base_value
        END,
        recurring.cost_center_name,
        recurring.classification_name,
        recurring.instrument,
        recurring.key,
        periods.period_offset + 7,
        recurring.forgotten
    FROM demo_periods AS periods
    CROSS JOIN demo_recurring AS recurring
    WHERE recurring.installments IS NULL OR periods.period_offset + 7 <= recurring.installments
    ORDER BY periods.period_offset, recurring.key;

    INSERT INTO demo_plan (
        period_offset, due_date, due_edited, name, type, value, cost_center_name, classification_name, instrument,
        recurring_key, installment, forgotten, discount
    )
    SELECT
        generated.period_offset, generated.due_date, FALSE, generated.name, generated.type, generated.value,
        generated.cost_center_name, generated.classification_name, generated.instrument, NULL, NULL,
        generated.code = 'water' AND generated.occurrence = 1,
        CASE WHEN generated.discounted AND pg_temp.demo_unit(generated.seed || '-discount') > 0.85
             THEN round(generated.value * 0.05, 2) ELSE 0 END
    FROM (
        SELECT
            periods.period_offset,
            templates.code,
            occurrences.occurrence,
            templates.code || '-' || periods.period_offset || '-' || occurrences.occurrence AS seed,
            LEAST(
                periods.starting_at + (templates.first_day - 1
                    + floor(pg_temp.demo_unit(templates.code || '-' || periods.period_offset || '-' || occurrences.occurrence || '-day')
                        * (templates.last_day - templates.first_day + 1))::integer),
                periods.ending_at
            ) AS due_date,
            templates.names[1 + floor(pg_temp.demo_unit(templates.code || '-' || periods.period_offset || '-' || occurrences.occurrence || '-name')
                * array_length(templates.names, 1))::integer] AS name,
            templates.type,
            round(templates.min_value + pg_temp.demo_unit(templates.code || '-' || periods.period_offset || '-' || occurrences.occurrence || '-value')
                * (templates.max_value - templates.min_value), 2) AS value,
            templates.cost_center_name,
            templates.classification_name,
            CASE WHEN templates.instrument = 'CARD_B' AND periods.period_offset = -6 THEN 'MAIN' ELSE templates.instrument END AS instrument,
            templates.discounted
        FROM demo_periods AS periods
        CROSS JOIN demo_templates AS templates
        CROSS JOIN LATERAL generate_series(1, templates.occurrences) AS occurrences (occurrence)
        WHERE periods.period_offset % templates.every = 0
    ) AS generated
    ORDER BY generated.period_offset, generated.due_date, generated.name, generated.seed;

    UPDATE demo_plan
    SET paid_on = CASE
        WHEN period_offset < 0 THEN due_date - floor(pg_temp.demo_unit('paid-on-' || plan_id) * 3)::integer
        WHEN period_offset = 0 AND due_date <= reference_today AND NOT forgotten THEN due_date
    END;

    FOR plan_row IN
        SELECT
            plan.*,
            periods.id AS id_financial_period,
            periods.created_on AS period_created_on,
            instruments.id_wallet,
            instruments.id_card,
            cost_centers.id AS id_cost_center,
            classifications.id AS id_classification,
            recurring.id AS id_recurring_movement
        FROM demo_plan AS plan
        JOIN demo_periods AS periods ON periods.period_offset = plan.period_offset
        JOIN demo_instruments AS instruments ON instruments.code = plan.instrument
        JOIN registration.cost_centers AS cost_centers ON cost_centers.full_name = plan.cost_center_name
        JOIN registration.classifications AS classifications ON classifications.name = plan.classification_name
        LEFT JOIN demo_recurring AS recurring ON recurring.key = plan.recurring_key
        ORDER BY plan.plan_id
    LOOP
        movement_version := plan_row.due_edited::integer + (plan_row.paid_on IS NOT NULL)::integer;

        IF plan_row.paid_on IS NOT NULL THEN
            occurred_at := LEAST(
                plan_row.paid_on::timestamp + interval '8 hours'
                    + make_interval(mins => floor(pg_temp.demo_unit('paid-at-' || plan_row.plan_id) * 600)::integer),
                localtimestamp - interval '1 minute'
            );
        END IF;

        INSERT INTO financial.movements (
            external_id, version, created_on, last_update, name, type, value, due_date, status,
            id_financial_period, id_classification, id_cost_center
        )
        VALUES (
            gen_random_uuid(),
            movement_version,
            CASE WHEN plan_row.recurring_key IS NOT NULL THEN plan_row.period_created_on
                 ELSE LEAST(GREATEST(plan_row.due_date::timestamp - interval '1 day' + interval '18 hours', plan_row.period_created_on),
                            localtimestamp - interval '1 hour') END,
            CASE WHEN movement_version > 0
                 THEN COALESCE(occurred_at, LEAST(plan_row.period_created_on + interval '1 hour', localtimestamp)) END,
            plan_row.name,
            plan_row.type,
            plan_row.value,
            plan_row.due_date,
            CASE WHEN plan_row.paid_on IS NULL THEN 'OPEN' ELSE 'PAID' END,
            plan_row.id_financial_period,
            plan_row.id_classification,
            plan_row.id_cost_center
        )
        RETURNING id INTO movement_id;

        IF plan_row.id_recurring_movement IS NOT NULL THEN
            INSERT INTO financial.recurring_launches (
                external_id, version, created_on, id_recurring_movement, id_financial_period, installment, id_movement
            )
            VALUES (
                gen_random_uuid(), 0, plan_row.period_created_on, plan_row.id_recurring_movement,
                plan_row.id_financial_period, plan_row.installment, movement_id
            );
        END IF;

        IF plan_row.paid_on IS NOT NULL THEN
            INSERT INTO financial.payments (
                external_id, version, created_on, method, paid_on, value, discount, value_paid, id_movement, id_wallet, id_card
            )
            VALUES (
                gen_random_uuid(), 0, occurred_at,
                CASE WHEN plan_row.id_card IS NULL THEN 'WALLET' ELSE 'CARD' END,
                plan_row.paid_on, plan_row.value, plan_row.discount, plan_row.value - plan_row.discount,
                movement_id, plan_row.id_wallet, plan_row.id_card
            );

            IF plan_row.id_card IS NOT NULL THEN
                INSERT INTO financial.card_purchases (
                    external_id, version, created_on, name, purchased_on, value, id_invoice,
                    id_classification, id_cost_center, id_movement
                )
                SELECT gen_random_uuid(), 0, occurred_at, plan_row.name, plan_row.paid_on, plan_row.value - plan_row.discount,
                       invoices.id, plan_row.id_classification, plan_row.id_cost_center, movement_id
                FROM financial.invoices AS invoices
                WHERE invoices.id_card = plan_row.id_card AND invoices.id_financial_period = plan_row.id_financial_period;
            ELSE
                INSERT INTO demo_ledger (
                    id_wallet, occurred_at, direction, origin, value, name, id_movement, id_financial_period
                )
                VALUES (
                    plan_row.id_wallet, occurred_at,
                    CASE plan_row.type WHEN 'INCOME' THEN 'CREDIT' ELSE 'DEBIT' END,
                    plan_row.type,
                    plan_row.value - plan_row.discount, plan_row.name, movement_id, plan_row.id_financial_period
                );
            END IF;
        END IF;
    END LOOP;

    CREATE TEMP TABLE demo_purchase_templates (
        code text PRIMARY KEY,
        instrument text NOT NULL,
        names text[] NOT NULL,
        cost_center_name text NOT NULL,
        classification_name text NOT NULL,
        occurrences integer NOT NULL,
        min_value numeric NOT NULL,
        max_value numeric NOT NULL,
        first_offset integer NOT NULL
    );

    INSERT INTO demo_purchase_templates (
        code, instrument, names, cost_center_name, classification_name, occurrences, min_value, max_value, first_offset
    )
    VALUES
        ('a-groceries', 'CARD_A', ARRAY['Supermercado Central', 'Mercado Aurora'],
            'Essenciais > Alimentação', 'Mercado', 2, 110, 290, -6),
        ('a-fuel', 'CARD_A', ARRAY['Posto Estrela'],
            'Essenciais > Transporte', 'Combustível ou recarga', 1, 140, 200, -6),
        ('a-subscription', 'CARD_A', ARRAY['Assinatura de jornal digital'],
            'Estilo de vida > Lazer', 'Streaming e assinaturas', 1, 29.90, 29.90, -6),
        ('a-department', 'CARD_A', ARRAY['Loja de departamentos Central'],
            'Estilo de vida > Pessoal', 'Vestuário', 1, 90, 260, -6),
        ('b-groceries', 'CARD_B', ARRAY['Hortifruti do Bairro', 'Mercado Bom Preço'],
            'Essenciais > Alimentação', 'Mercado', 2, 70, 180, -5),
        ('b-books', 'CARD_B', ARRAY['Livraria Página Viva'],
            'Essenciais > Educação', 'Cursos e livros', 1, 45, 140, -5),
        ('b-restaurants', 'CARD_B', ARRAY['Restaurante Sabor Caseiro', 'Pizzaria Napoli'],
            'Essenciais > Alimentação', 'Refeições fora', 2, 60, 150, -5),
        ('b-pharmacy', 'CARD_B', ARRAY['Farmácia Saúde Total'],
            'Essenciais > Saúde', 'Farmácia', 1, 40, 120, -5);

    INSERT INTO financial.card_purchases (
        external_id, version, created_on, name, purchased_on, value, id_invoice, id_classification, id_cost_center
    )
    SELECT
        gen_random_uuid(), 0,
        LEAST(generated.purchased_on::timestamp + interval '12 hours'
            + make_interval(mins => floor(pg_temp.demo_unit(generated.seed || '-at') * 360)::integer), localtimestamp - interval '1 minute'),
        generated.name, generated.purchased_on, generated.value, invoices.id, classifications.id, cost_centers.id
    FROM (
        SELECT
            periods.id AS id_financial_period,
            templates.instrument,
            templates.cost_center_name,
            templates.classification_name,
            templates.code || '-' || periods.period_offset || '-' || occurrences.occurrence AS seed,
            templates.names[1 + floor(pg_temp.demo_unit(templates.code || '-' || periods.period_offset || '-' || occurrences.occurrence || '-name')
                * array_length(templates.names, 1))::integer] AS name,
            periods.starting_at + floor(pg_temp.demo_unit(templates.code || '-' || periods.period_offset || '-' || occurrences.occurrence || '-day')
                * 27)::integer AS purchased_on,
            round(templates.min_value + pg_temp.demo_unit(templates.code || '-' || periods.period_offset || '-' || occurrences.occurrence || '-value')
                * (templates.max_value - templates.min_value), 2) AS value
        FROM demo_periods AS periods
        JOIN demo_purchase_templates AS templates ON periods.period_offset >= templates.first_offset
        CROSS JOIN LATERAL generate_series(1, templates.occurrences) AS occurrences (occurrence)
        WHERE periods.period_offset <= 0
    ) AS generated
    JOIN demo_instruments AS instruments ON instruments.code = generated.instrument
    JOIN financial.invoices AS invoices
        ON invoices.id_card = instruments.id_card AND invoices.id_financial_period = generated.id_financial_period
    JOIN registration.cost_centers AS cost_centers ON cost_centers.full_name = generated.cost_center_name
    JOIN registration.classifications AS classifications ON classifications.name = generated.classification_name
    WHERE generated.purchased_on <= reference_today
    ORDER BY generated.purchased_on, generated.seed;

    CREATE TEMP TABLE demo_installment_plans (
        name text PRIMARY KEY,
        instrument text NOT NULL,
        installment_value numeric(15, 2) NOT NULL,
        installments integer NOT NULL,
        first_offset integer NOT NULL,
        purchase_day integer NOT NULL,
        cost_center_name text NOT NULL,
        classification_name text NOT NULL
    );

    INSERT INTO demo_installment_plans (
        name, instrument, installment_value, installments, first_offset, purchase_day, cost_center_name, classification_name
    )
    VALUES
        ('Notebook Lumen', 'CARD_A', 389.90, 10, -4, 12, 'Essenciais > Educação', 'Cursos e livros'),
        ('Geladeira Polar', 'CARD_B', 289.90, 12, -5, 8, 'Essenciais > Moradia', 'Móveis e eletrodomésticos'),
        ('Tênis de corrida', 'CARD_A', 166.33, 3, -1, 18, 'Estilo de vida > Pessoal', 'Vestuário');

    INSERT INTO financial.card_purchases (
        external_id, version, created_on, name, purchased_on, value, id_invoice, id_classification, id_cost_center
    )
    SELECT
        gen_random_uuid(), 0,
        LEAST(plans.first_date::timestamp + interval '14 hours', localtimestamp - interval '1 minute'),
        plans.name || ' ' || (periods.period_offset - plans.first_offset + 1) || '/' || plans.installments,
        LEAST(periods.starting_at + (plans.purchase_day - 1), CASE WHEN periods.period_offset = 0 THEN reference_today
                                                              ELSE periods.ending_at END),
        plans.installment_value, invoices.id, classifications.id, cost_centers.id
    FROM (
        SELECT installment_plans.*, first_period.starting_at + (installment_plans.purchase_day - 1) AS first_date
        FROM demo_installment_plans AS installment_plans
        JOIN demo_periods AS first_period ON first_period.period_offset = installment_plans.first_offset
    ) AS plans
    JOIN demo_periods AS periods
        ON periods.period_offset BETWEEN plans.first_offset AND LEAST(plans.first_offset + plans.installments - 1, 1)
    JOIN demo_instruments AS instruments ON instruments.code = plans.instrument
    JOIN financial.invoices AS invoices
        ON invoices.id_card = instruments.id_card AND invoices.id_financial_period = periods.id
    JOIN registration.cost_centers AS cost_centers ON cost_centers.full_name = plans.cost_center_name
    JOIN registration.classifications AS classifications ON classifications.name = plans.classification_name
    ORDER BY periods.period_offset, plans.name;

    FOR invoice_row IN
        SELECT
            invoices.id AS id_invoice,
            invoices.id_financial_period,
            periods.period_offset,
            periods.starting_at,
            periods.ending_at,
            periods.created_on AS period_created_on,
            cards.id AS id_card,
            cards.name AS card_name,
            cards.invoice_payment_day,
            cards.id_wallet
        FROM financial.invoices AS invoices
        JOIN demo_periods AS periods ON periods.id = invoices.id_financial_period
        JOIN registration.cards AS cards ON cards.id = invoices.id_card
        WHERE periods.closed
        ORDER BY periods.period_offset, cards.id
    LOOP
        SELECT COALESCE(sum(purchases.value), 0)
        INTO invoice_total
        FROM financial.card_purchases AS purchases
        WHERE purchases.id_invoice = invoice_row.id_invoice;

        IF invoice_total = 0 THEN
            UPDATE financial.invoices
            SET status = 'PAID', closed_automatically = TRUE, version = 1,
                last_update = LEAST(invoice_row.ending_at::timestamp + interval '1 day' + interval '8 hours', localtimestamp)
            WHERE id = invoice_row.id_invoice;
            CONTINUE;
        END IF;

        month_start := date_trunc('month', invoice_row.ending_at)::date;
        same_month_due := month_start + (LEAST(invoice_row.invoice_payment_day,
            extract(day FROM (month_start + interval '1 month' - interval '1 day'))::integer) - 1);
        next_month_start := (month_start + interval '1 month')::date;

        IF same_month_due > invoice_row.ending_at THEN
            payment_due := same_month_due;
        ELSE
            payment_due := next_month_start + (LEAST(invoice_row.invoice_payment_day,
                extract(day FROM (next_month_start + interval '1 month' - interval '1 day'))::integer) - 1);
        END IF;

        occurred_at := LEAST(
            LEAST(payment_due, reference_today)::timestamp + interval '10 hours',
            localtimestamp - interval '1 minute'
        );

        INSERT INTO financial.movements (
            external_id, version, created_on, last_update, name, type, value, due_date, status,
            id_financial_period, id_invoice
        )
        VALUES (
            gen_random_uuid(), 1,
            LEAST(invoice_row.ending_at::timestamp + interval '1 day' + interval '8 hours', occurred_at),
            occurred_at,
            left('Pagamento de fatura, ' || invoice_row.card_name, 150),
            'EXPENSE', invoice_total, payment_due, 'PAID', invoice_row.id_financial_period, invoice_row.id_invoice
        )
        RETURNING id INTO movement_id;

        INSERT INTO financial.payments (
            external_id, version, created_on, method, paid_on, value, discount, value_paid, id_movement, id_wallet
        )
        VALUES (
            gen_random_uuid(), 0, occurred_at, 'WALLET', LEAST(payment_due, reference_today), invoice_total, 0, invoice_total,
            movement_id, invoice_row.id_wallet
        );

        INSERT INTO demo_ledger (id_wallet, occurred_at, direction, origin, value, name, id_movement, id_financial_period)
        VALUES (
            invoice_row.id_wallet, occurred_at, 'DEBIT', 'INVOICE_PAYMENT', invoice_total,
            'Fatura ' || invoice_row.card_name || ', ' || lower(month_names[extract(month FROM invoice_row.starting_at)::integer]),
            movement_id, invoice_row.id_financial_period
        );

        UPDATE financial.invoices
        SET status = 'PAID', version = 2, last_update = occurred_at
        WHERE id = invoice_row.id_invoice;
    END LOOP;

    CREATE TEMP TABLE demo_transfers (
        from_code text NOT NULL,
        to_code text NOT NULL,
        description text NOT NULL,
        transfer_value numeric(15, 2) NOT NULL,
        transfer_day integer NOT NULL
    );

    INSERT INTO demo_transfers (from_code, to_code, description, transfer_value, transfer_day)
    VALUES
        ('MAIN', 'SECONDARY', 'Reforço da conta do cartão', 1100.00, 6),
        ('MAIN', 'RESERVE', 'Aporte mensal para a reserva', 700.00, 7),
        ('MAIN', 'INVEST', 'Aporte mensal em investimentos', 500.00, 8),
        ('MAIN', 'CASH', 'Saque para despesas em dinheiro', 300.00, 2);

    FOR transfer_row IN
        SELECT
            transfers.*,
            periods.period_offset,
            LEAST(periods.starting_at + (transfers.transfer_day - 1), periods.ending_at) AS transfer_date,
            from_instruments.id_wallet AS id_from_wallet,
            to_instruments.id_wallet AS id_to_wallet,
            from_wallets.name AS from_name,
            to_wallets.name AS to_name
        FROM demo_transfers AS transfers
        CROSS JOIN demo_periods AS periods
        JOIN demo_instruments AS from_instruments ON from_instruments.code = transfers.from_code
        JOIN demo_instruments AS to_instruments ON to_instruments.code = transfers.to_code
        JOIN registration.wallets AS from_wallets ON from_wallets.id = from_instruments.id_wallet
        JOIN registration.wallets AS to_wallets ON to_wallets.id = to_instruments.id_wallet
        WHERE periods.period_offset <= 0
          AND LEAST(periods.starting_at + (transfers.transfer_day - 1), periods.ending_at) <= reference_today
        ORDER BY periods.period_offset, transfers.transfer_day, transfers.from_code, transfers.to_code
    LOOP
        occurred_at := LEAST(transfer_row.transfer_date::timestamp + interval '9 hours 30 minutes', localtimestamp - interval '1 minute');

        INSERT INTO financial.transfers (
            external_id, version, created_on, value, description, id_from_wallet, id_to_wallet
        )
        VALUES (
            gen_random_uuid(), 0, occurred_at, transfer_row.transfer_value, transfer_row.description,
            transfer_row.id_from_wallet, transfer_row.id_to_wallet
        )
        RETURNING id INTO transfer_id;

        INSERT INTO demo_ledger (id_wallet, occurred_at, direction, origin, value, name, id_transfer)
        VALUES
            (transfer_row.id_from_wallet, occurred_at, 'DEBIT', 'TRANSFER', transfer_row.transfer_value, transfer_row.to_name, transfer_id),
            (transfer_row.id_to_wallet, occurred_at, 'CREDIT', 'TRANSFER', transfer_row.transfer_value, transfer_row.from_name, transfer_id);
    END LOOP;

    CREATE TEMP TABLE demo_compartment_events (
        seq integer GENERATED ALWAYS AS IDENTITY,
        compartment_name text NOT NULL,
        direction text NOT NULL,
        event_value numeric(15, 2) NOT NULL,
        note text NOT NULL,
        occurred_at timestamp NOT NULL
    );

    INSERT INTO demo_compartment_events (compartment_name, direction, event_value, note, occurred_at)
    VALUES ('Reserva de emergência', 'DEPOSIT', 9000.00, 'Saldo inicial da reserva de emergência', history_start::timestamp + interval '9 hours');

    INSERT INTO demo_compartment_events (compartment_name, direction, event_value, note, occurred_at)
    SELECT compartments.name, 'DEPOSIT', compartments.monthly_value, 'Aporte mensal',
           LEAST(periods.starting_at + 8, periods.ending_at)::timestamp + interval '9 hours 45 minutes'
    FROM demo_periods AS periods
    CROSS JOIN (VALUES ('Reserva de emergência', 500.00), ('Viagem', 200.00)) AS compartments (name, monthly_value)
    WHERE periods.period_offset <= 0
      AND LEAST(periods.starting_at + 8, periods.ending_at) <= reference_today;

    INSERT INTO demo_compartment_events (compartment_name, direction, event_value, note, occurred_at)
    SELECT 'Viagem', 'WITHDRAWAL', 650.00, 'Passagens aéreas da viagem', (periods.starting_at + 20)::timestamp + interval '15 hours'
    FROM demo_periods AS periods
    WHERE periods.period_offset = -3;

    FOR compartment_row IN
        SELECT
            events.*,
            compartments.id AS id_compartment,
            compartments.id_wallet
        FROM demo_compartment_events AS events
        JOIN registration.compartments AS compartments ON compartments.name = events.compartment_name
        ORDER BY events.occurred_at, events.seq
    LOOP
        UPDATE registration.compartments
        SET balance = balance + CASE compartment_row.direction WHEN 'DEPOSIT' THEN compartment_row.event_value
                                                               ELSE -compartment_row.event_value END
        WHERE id = compartment_row.id_compartment
        RETURNING balance INTO resulting_balance;

        previous_balance := resulting_balance - CASE compartment_row.direction WHEN 'DEPOSIT' THEN compartment_row.event_value
                                                                               ELSE -compartment_row.event_value END;

        INSERT INTO financial.compartment_movements (
            external_id, version, created_on, direction, value, note, previous_balance, resulting_balance, id_compartment
        )
        VALUES (
            gen_random_uuid(), 0, compartment_row.occurred_at, compartment_row.direction, compartment_row.event_value,
            compartment_row.note, previous_balance, resulting_balance, compartment_row.id_compartment
        )
        RETURNING id INTO compartment_movement_id;

        INSERT INTO demo_ledger (id_wallet, occurred_at, direction, origin, value, name, id_compartment_movement)
        VALUES (
            compartment_row.id_wallet, compartment_row.occurred_at,
            CASE compartment_row.direction WHEN 'DEPOSIT' THEN 'DEBIT' ELSE 'CREDIT' END,
            'COMPARTMENT', compartment_row.event_value, compartment_row.compartment_name, compartment_movement_id
        );
    END LOOP;

    CREATE TEMP TABLE demo_reconciliations (
        occurred_at timestamp NOT NULL,
        difference numeric(15, 2) NOT NULL,
        reason text NOT NULL
    );

    INSERT INTO demo_reconciliations (occurred_at, difference, reason)
    SELECT periods.ending_at::timestamp + interval '20 hours', adjustments.difference, adjustments.reason
    FROM demo_periods AS periods
    JOIN (VALUES
        (-6, -12.40, 'Tarifa de manutenção da conta'),
        (-5, 8.15, 'Rendimento creditado pelo banco'),
        (-4, -23.90, 'Compra no débito não registrada'),
        (-3, 5.00, 'Arredondamento de centavos'),
        (-2, -47.60, 'Cobrança duplicada estornada depois'),
        (-1, 15.35, 'Estorno de tarifa bancária')
    ) AS adjustments (period_offset, difference, reason) ON adjustments.period_offset = periods.period_offset;

    INSERT INTO demo_ledger (id_wallet, occurred_at, direction, origin, value, name)
    SELECT (SELECT id_wallet FROM demo_instruments WHERE code = 'MAIN'), reconciliations.occurred_at,
           CASE WHEN reconciliations.difference > 0 THEN 'CREDIT' ELSE 'DEBIT' END, 'ADJUSTMENT',
           abs(reconciliations.difference), reconciliations.reason
    FROM demo_reconciliations AS reconciliations;

    INSERT INTO financial.wallet_entries (
        external_id, version, created_on, name, direction, origin, value, previous_balance, resulting_balance,
        id_wallet, id_movement, id_financial_period, id_transfer, id_compartment_movement
    )
    SELECT
        gen_random_uuid(), 0, ordered.occurred_at, ordered.name, ordered.direction, ordered.origin, ordered.value,
        ordered.opening_balance + ordered.running_total - ordered.signed_value,
        ordered.opening_balance + ordered.running_total,
        ordered.id_wallet, ordered.id_movement, ordered.id_financial_period, ordered.id_transfer, ordered.id_compartment_movement
    FROM (
        SELECT
            ledger.*,
            wallets.current_balance AS opening_balance,
            sum(ledger.signed_value) OVER (PARTITION BY ledger.id_wallet ORDER BY ledger.occurred_at, ledger.seq) AS running_total
        FROM (
            SELECT demo_ledger.*, CASE demo_ledger.direction WHEN 'CREDIT' THEN demo_ledger.value ELSE -demo_ledger.value END AS signed_value
            FROM demo_ledger
        ) AS ledger
        JOIN registration.wallets AS wallets ON wallets.id = ledger.id_wallet
    ) AS ordered
    ORDER BY ordered.occurred_at, ordered.seq;

    UPDATE registration.wallets AS wallets
    SET current_balance = wallets.current_balance + totals.signed_total
    FROM (
        SELECT id_wallet, sum(CASE direction WHEN 'CREDIT' THEN value ELSE -value END) AS signed_total
        FROM demo_ledger
        GROUP BY id_wallet
    ) AS totals
    WHERE wallets.id = totals.id_wallet;

    INSERT INTO financial.wallet_reconciliations (
        external_id, version, created_on, informed_balance, wallet_balance, difference, reason, id_wallet, id_wallet_entry
    )
    SELECT
        gen_random_uuid(), 0, entries.created_on, entries.previous_balance + reconciliations.difference,
        entries.previous_balance, reconciliations.difference, reconciliations.reason, entries.id_wallet, entries.id
    FROM demo_reconciliations AS reconciliations
    JOIN financial.wallet_entries AS entries
        ON entries.created_on = reconciliations.occurred_at
       AND entries.origin = 'ADJUSTMENT'
       AND entries.name = reconciliations.reason
    ORDER BY entries.id;

    FOR plan_row IN
        SELECT periods.id, periods.ending_at
        FROM demo_periods AS periods
        WHERE periods.closed
        ORDER BY periods.period_offset
    LOOP
        SELECT COALESCE(max(movements.last_update), plan_row.ending_at::timestamp + interval '1 day' + interval '9 hours')
        INTO last_payment_at
        FROM financial.movements AS movements
        WHERE movements.id_financial_period = plan_row.id;

        INSERT INTO financial.period_results (
            external_id, version, created_on, id_financial_period, revenues, expenses, result
        )
        SELECT
            gen_random_uuid(), 0,
            LEAST(GREATEST(plan_row.ending_at::timestamp + interval '1 day' + interval '9 hours', last_payment_at + interval '5 minutes'),
                  localtimestamp),
            plan_row.id,
            COALESCE(sum(payments.value_paid) FILTER (WHERE movements.type = 'INCOME'), 0),
            COALESCE(sum(payments.value_paid) FILTER (WHERE movements.type = 'EXPENSE'), 0),
            COALESCE(sum(payments.value_paid) FILTER (WHERE movements.type = 'INCOME'), 0)
                - COALESCE(sum(payments.value_paid) FILTER (WHERE movements.type = 'EXPENSE'), 0)
        FROM financial.movements AS movements
        JOIN financial.payments AS payments ON payments.id_movement = movements.id
        WHERE movements.id_financial_period = plan_row.id AND payments.method = 'WALLET';
    END LOOP;

    UPDATE registration.financial_periods AS financial_periods
    SET status = 'CLOSED', version = 1, last_update = results.created_on
    FROM financial.period_results AS results
    WHERE results.id_financial_period = financial_periods.id;

    SELECT periods.ending_at::timestamp + interval '18 hours'
    INTO saved_at
    FROM demo_periods AS periods
    WHERE periods.period_offset = -1;

    INSERT INTO financial.imports (
        external_id, version, created_on, last_update, id_financial_period, target, id_card, file_type, file_name,
        starting_on, ending_on, ledger_balance, ledger_balance_on, status, saved_on
    )
    SELECT
        gen_random_uuid(), 2, saved_at - interval '10 minutes', saved_at, periods.id, 'CARD', instruments.id_card,
        'CREDIT_CARD', 'fatura-aurora-' || lower(month_names[extract(month FROM periods.starting_at)::integer]) || '.ofx',
        periods.starting_at, periods.ending_at,
        -(SELECT sum(purchases.value) FROM financial.card_purchases AS purchases
          JOIN financial.invoices AS invoices ON invoices.id = purchases.id_invoice
          WHERE invoices.id_card = instruments.id_card AND invoices.id_financial_period = periods.id),
        periods.ending_at, 'SAVED', saved_at
    FROM demo_periods AS periods
    JOIN demo_instruments AS instruments ON instruments.code = 'CARD_A'
    WHERE periods.period_offset = -1
    RETURNING id INTO import_id;

    CREATE TEMP TABLE demo_import_purchases AS
    SELECT
        purchases.id AS id_purchase,
        purchases.name,
        purchases.purchased_on,
        purchases.value,
        purchases.id_cost_center,
        purchases.id_classification,
        row_number() OVER (ORDER BY purchases.purchased_on, purchases.id)::integer AS line_position
    FROM financial.card_purchases AS purchases
    JOIN financial.invoices AS invoices ON invoices.id = purchases.id_invoice
    JOIN demo_periods AS periods ON periods.id = invoices.id_financial_period AND periods.period_offset = -1
    JOIN demo_instruments AS instruments ON instruments.id_card = invoices.id_card AND instruments.code = 'CARD_A'
    WHERE purchases.id_movement IS NULL AND purchases.name !~ ' [0-9]+/[0-9]+$'
    ORDER BY purchases.purchased_on, purchases.id
    LIMIT 6;

    INSERT INTO financial.import_lines (
        external_id, version, created_on, last_update, id_import, position, posted_on, value, fit_id, description, name,
        kind, action, already_imported, already_registered, from_memory, different_value,
        id_cost_center, id_classification, id_created_purchase
    )
    SELECT
        gen_random_uuid(), 1, saved_at - interval '10 minutes', saved_at, import_id, import_purchases.line_position,
        import_purchases.purchased_on, -import_purchases.value,
        'AURORA' || to_char(import_purchases.purchased_on, 'YYYYMMDD') || lpad(import_purchases.id_purchase::text, 6, '0'),
        upper(import_purchases.name) || ' ' || to_char(import_purchases.purchased_on, 'DD/MM'),
        import_purchases.name, 'REGULAR', 'CREATE', FALSE, FALSE, import_purchases.line_position % 2 = 1, FALSE,
        import_purchases.id_cost_center, import_purchases.id_classification, import_purchases.id_purchase
    FROM demo_import_purchases AS import_purchases
    ORDER BY import_purchases.line_position;

    UPDATE financial.card_purchases AS purchases
    SET created_on = saved_at
    FROM demo_import_purchases AS import_purchases
    WHERE purchases.id = import_purchases.id_purchase;

    INSERT INTO financial.import_name_memories (
        external_id, version, created_on, target, normalized_name, action, id_cost_center, id_classification
    )
    SELECT DISTINCT ON (normalized.normalized_name)
        gen_random_uuid(), 0, saved_at, 'CARD', normalized.normalized_name, 'CREATE',
        normalized.id_cost_center, normalized.id_classification
    FROM (
        SELECT
            trim(regexp_replace(lower(unaccent(import_purchases.name)), '[^a-z0-9]+', ' ', 'g')) AS normalized_name,
            import_purchases.id_cost_center,
            import_purchases.id_classification,
            import_purchases.line_position
        FROM demo_import_purchases AS import_purchases
    ) AS normalized
    ORDER BY normalized.normalized_name, normalized.line_position;

    INSERT INTO financial.imports (
        external_id, version, created_on, last_update, id_financial_period, target, id_card, file_type, file_name,
        starting_on, ending_on, ledger_balance, ledger_balance_on, status
    )
    SELECT
        gen_random_uuid(), 1,
        LEAST(reference_today::timestamp + interval '8 hours', localtimestamp - interval '5 minutes'),
        LEAST(reference_today::timestamp + interval '8 hours 1 minute', localtimestamp - interval '4 minutes'),
        periods.id, 'CARD', instruments.id_card, 'CREDIT_CARD',
        'fatura-horizonte-' || lower(month_names[extract(month FROM periods.starting_at)::integer]) || '.ofx',
        periods.starting_at, LEAST(reference_today, periods.ending_at), -543.35, LEAST(reference_today, periods.ending_at), 'READY'
    FROM demo_periods AS periods
    JOIN demo_instruments AS instruments ON instruments.code = 'CARD_B'
    WHERE periods.period_offset = 0
    RETURNING id INTO import_id;

    INSERT INTO financial.import_lines (
        external_id, version, created_on, id_import, position, posted_on, value, fit_id, description, name,
        kind, action, already_imported, already_registered, from_memory, different_value, id_cost_center, id_classification
    )
    SELECT
        gen_random_uuid(), 0,
        LEAST(reference_today::timestamp + interval '8 hours', localtimestamp - interval '5 minutes'),
        import_id, draft.line_position, LEAST(reference_today, current_month + (draft.line_position * 2 - 2)),
        draft.line_value, 'HORIZONTE' || to_char(current_month, 'YYYYMM') || lpad(draft.line_position::text, 6, '0'),
        draft.description, draft.name, 'REGULAR', 'CREATE', FALSE, FALSE, draft.from_memory, FALSE,
        cost_centers.id, classifications.id
    FROM (VALUES
        (1, 'Posto Rota 7', 'POSTO ROTA 7', -168.40, 'Essenciais > Transporte', 'Combustível ou recarga', TRUE),
        (2, 'Pet Shop Amigo Fiel', 'PET SHOP AMIGO FIEL', -132.90, 'Estilo de vida > Pessoal', 'Pets', TRUE),
        (3, 'Cinema Multiplex', 'CINEMA MULTIPLEX', -96.00, 'Estilo de vida > Lazer', 'Passeios e eventos', FALSE),
        (4, 'Drogaria Vida', 'DROGARIA VIDA FILIAL 02', -58.75, 'Essenciais > Saúde', 'Farmácia', FALSE),
        (5, 'Restaurante Sabor Caseiro', 'REST SABOR CASEIRO', -87.30, 'Essenciais > Alimentação', 'Refeições fora', TRUE)
    ) AS draft (line_position, name, description, line_value, cost_center_name, classification_name, from_memory)
    JOIN registration.cost_centers AS cost_centers ON cost_centers.full_name = draft.cost_center_name
    JOIN registration.classifications AS classifications ON classifications.name = draft.classification_name
    ORDER BY draft.line_position;

    DROP TABLE demo_periods, demo_instruments, demo_recurring, demo_templates, demo_plan,
        demo_purchase_templates, demo_installment_plans, demo_ledger, demo_reconciliations, demo_transfers,
        demo_compartment_events, demo_import_purchases;
END
$demo$;
