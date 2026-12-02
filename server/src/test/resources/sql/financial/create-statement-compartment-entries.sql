INSERT INTO registration.compartments (id, external_id, version, created_on, last_update, name, type, balance, description, target_value, target_date, id_wallet)
VALUES (9301, 'c0a1e9a0-0000-4000-8000-000000009301', 0, '2024-11-01 10:00:00', NULL, 'Holiday', 'RESERVE', 150.00, NULL, NULL, NULL, 9101);

INSERT INTO financial.compartment_movements (id, external_id, version, created_on, last_update, direction, value, note, previous_balance, resulting_balance, id_compartment)
VALUES (9301, 'c0a1e9a0-1111-4000-8000-000000009301', 0, '2024-12-03 09:00:00', NULL, 'DEPOSIT', 200.00, NULL, 0.00, 200.00, 9301),
       (9302, 'c0a1e9a0-1111-4000-8000-000000009302', 0, '2024-12-04 09:00:00', NULL, 'WITHDRAWAL', 50.00, NULL, 200.00, 150.00, 9301);

INSERT INTO financial.wallet_entries (id, external_id, version, created_on, last_update, name, direction, origin, value, previous_balance, resulting_balance, id_wallet, id_movement, id_financial_period, id_transfer, id_compartment_movement)
VALUES (9301, 'c0a1e9a0-2222-4000-8000-000000009301', 0, '2024-12-01 10:00:00', NULL, 'Deposit', 'CREDIT', 'INCOME', 1000.00, 0.00, 1000.00, 9101, NULL, 9101, NULL, NULL),
       (9302, 'c0a1e9a0-2222-4000-8000-000000009302', 0, '2024-12-02 11:30:00', NULL, 'Rent', 'DEBIT', 'EXPENSE', 400.00, 1000.00, 600.00, 9101, NULL, 9101, NULL, NULL),
       (9303, 'c0a1e9a0-2222-4000-8000-000000009303', 0, '2024-12-03 09:00:00', NULL, 'Holiday', 'DEBIT', 'COMPARTMENT', 200.00, 600.00, 400.00, 9101, NULL, NULL, NULL, 9301),
       (9304, 'c0a1e9a0-2222-4000-8000-000000009304', 0, '2024-12-04 09:00:00', NULL, 'Holiday', 'CREDIT', 'COMPARTMENT', 50.00, 400.00, 450.00, 9101, NULL, NULL, NULL, 9302);

UPDATE registration.wallets SET current_balance = 450.00 WHERE id = 9101;
