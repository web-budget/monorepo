\set ON_ERROR_STOP on

BEGIN;

SET LOCAL TIME ZONE 'America/Sao_Paulo';

TRUNCATE TABLE
    financial.import_name_memories,
    financial.import_lines,
    financial.imports,
    financial.period_results,
    financial.recurring_launches,
    financial.recurring_values,
    financial.recurring_movements,
    financial.card_purchases,
    financial.wallet_reconciliations,
    financial.wallet_entries,
    financial.compartment_movements,
    financial.payments,
    financial.movements,
    financial.transfers,
    financial.invoices,
    registration.cards,
    registration.compartments,
    registration.wallets,
    registration.cost_centers,
    registration.classifications,
    registration.financial_periods
RESTART IDENTITY CASCADE;

DELETE FROM administration.trusted_devices;
DELETE FROM administration.password_recover_attempts;
DELETE FROM administration.account_activation_attempt;

DELETE FROM administration.mail_settings;
INSERT INTO administration.mail_settings (id, enabled, last_update) VALUES (1, FALSE, now());

DELETE FROM administration.instance_settings;

DELETE FROM administration.grants
WHERE id_user IN (SELECT id FROM administration.users WHERE email <> 'admin@webbudget.com.br');
DELETE FROM administration.users WHERE email <> 'admin@webbudget.com.br';

UPDATE administration.users
SET name = 'Administrador',
    active = TRUE,
    status = 'APPROVED',
    default_language = 'PT_BR',
    due_date_notices = TRUE,
    totp_secret = NULL,
    totp_enabled = FALSE,
    google_sub = NULL,
    last_update = now()
WHERE email = 'admin@webbudget.com.br';

INSERT INTO administration.grants (external_id, version, created_on, id_user, id_role)
SELECT gen_random_uuid(), 0, now(), users.id, roles.id
FROM administration.users AS users
CROSS JOIN administration.roles AS roles
WHERE users.email = 'admin@webbudget.com.br'
  AND NOT EXISTS (
      SELECT 1 FROM administration.grants AS grants WHERE grants.id_user = users.id AND grants.id_role = roles.id
  );

\ir registrations.sql
\ir demo-data.sql

COMMIT;
