-- Cadastro inicial do webBudget (registrations.sql): 14 centros de custo (regra 50/30/20) e 41 classificações.
-- Só cadastros, todos ativos e sem descrição; os centros de custo ficam sem orçamento.
-- NÃO é idempotente: rodar de novo falha no nome das classificações e, como a carga é uma transação só, não grava nada.
\set ON_ERROR_STOP on

BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM administration.users WHERE email = 'admin@webbudget.com.br') THEN
        RAISE EXCEPTION 'admin@webbudget.com.br não encontrado — suba o server e espere as migrações terminarem antes de carregar os dados';
    END IF;
END $$;

-- A hora do app é a de São Paulo; sem isto um carregamento no container (UTC) grava created_on adiantado.
SET LOCAL TIME ZONE 'America/Sao_Paulo';

\ir registrations.sql

COMMIT;
