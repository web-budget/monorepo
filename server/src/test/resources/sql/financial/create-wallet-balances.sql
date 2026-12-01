INSERT INTO registration.wallets (id, external_id, version, created_on, last_update, name, type, current_balance, active, description, bank, agency, number)
VALUES (9104, '7e1b6f3a-2c4d-4b8e-9a10-5d3f0c9b7a06', 0, current_timestamp, NULL, 'Financial test zeroed wallet', 'PERSONAL', 0, false, NULL, NULL, NULL, NULL);

UPDATE registration.wallets SET current_balance = 100.00 WHERE id = 9101;
UPDATE registration.wallets SET current_balance = 200.00 WHERE id = 9102;

INSERT INTO registration.compartments (id, external_id, version, created_on, last_update, name, type, balance, description, target_value, target_date, id_wallet)
VALUES (9101, 'c0a1e9a0-3333-4000-8000-000000009101', 0, '2024-11-01 10:00:00', NULL, 'Balance reserve', 'RESERVE', 1000.00, NULL, NULL, NULL, 9101),
       (9102, 'c0a1e9a0-3333-4000-8000-000000009102', 0, '2024-11-02 10:00:00', NULL, 'Balance frozen reserve', 'RESERVE', 500.00, NULL, NULL, NULL, 9102);

INSERT INTO registration.cards (id, external_id, version, created_on, last_update, active, name, last_four_digits, invoice_payment_day, flag, id_wallet)
VALUES (9101, '3c9a7e52-1f4b-4d0a-8e6c-2b7d9f1a0c01', 0, current_timestamp, NULL, true, 'Balance card closed', '9101', 15, NULL, 9101),
       (9102, '3c9a7e52-1f4b-4d0a-8e6c-2b7d9f1a0c02', 0, current_timestamp, NULL, true, 'Balance card far', '9102', 21, NULL, 9101),
       (9103, '3c9a7e52-1f4b-4d0a-8e6c-2b7d9f1a0c03', 0, current_timestamp, NULL, true, 'Balance card paid', '9103', 12, NULL, 9101),
       (9104, '3c9a7e52-1f4b-4d0a-8e6c-2b7d9f1a0c04', 0, current_timestamp, NULL, true, 'Balance card overdue', '9104', 10, NULL, 9101),
       (9105, '3c9a7e52-1f4b-4d0a-8e6c-2b7d9f1a0c05', 0, current_timestamp, NULL, true, 'Balance card with payment', '9105', 25, NULL, 9101),
       (9106, '3c9a7e52-1f4b-4d0a-8e6c-2b7d9f1a0c06', 0, current_timestamp, NULL, false, 'Balance card inactive', '9106', 15, NULL, 9101),
       (9107, '3c9a7e52-1f4b-4d0a-8e6c-2b7d9f1a0c07', 0, current_timestamp, NULL, true, 'Balance card other wallet', '9107', 15, NULL, 9103),
       (9108, '3c9a7e52-1f4b-4d0a-8e6c-2b7d9f1a0c08', 0, current_timestamp, NULL, true, 'Balance card covered', '9108', 15, NULL, 9102);

INSERT INTO financial.invoices (id, external_id, version, created_on, last_update, status, id_card, id_financial_period)
VALUES (9101, '8f1d2b3c-4a5e-4c6d-9e7f-0a1b2c3d4f01', 0, current_timestamp, NULL, 'CLOSED', 9101, 9101),
       (9102, '8f1d2b3c-4a5e-4c6d-9e7f-0a1b2c3d4f02', 0, current_timestamp, NULL, 'OPEN', 9102, 9101),
       (9103, '8f1d2b3c-4a5e-4c6d-9e7f-0a1b2c3d4f03', 0, current_timestamp, NULL, 'PAID', 9103, 9101),
       (9104, '8f1d2b3c-4a5e-4c6d-9e7f-0a1b2c3d4f04', 0, current_timestamp, NULL, 'CLOSED', 9104, 9103),
       (9105, '8f1d2b3c-4a5e-4c6d-9e7f-0a1b2c3d4f05', 0, current_timestamp, NULL, 'CLOSED', 9105, 9101),
       (9106, '8f1d2b3c-4a5e-4c6d-9e7f-0a1b2c3d4f06', 0, current_timestamp, NULL, 'CLOSED', 9106, 9101),
       (9107, '8f1d2b3c-4a5e-4c6d-9e7f-0a1b2c3d4f07', 0, current_timestamp, NULL, 'CLOSED', 9107, 9101),
       (9108, '8f1d2b3c-4a5e-4c6d-9e7f-0a1b2c3d4f08', 0, current_timestamp, NULL, 'CLOSED', 9108, 9101);

INSERT INTO financial.card_purchases (id, external_id, version, created_on, last_update, name, purchased_on, value, id_invoice, id_classification, id_cost_center, id_movement)
VALUES (9101, '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4d01', 0, current_timestamp, NULL, 'Balance purchase 1', '2024-12-05', 150.00, 9101, 9101, 9101, NULL),
       (9102, '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4d02', 0, current_timestamp, NULL, 'Balance purchase 2', '2024-12-05', 70.00, 9102, 9101, 9101, NULL),
       (9103, '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4d03', 0, current_timestamp, NULL, 'Balance purchase 3', '2024-12-05', 90.00, 9103, 9101, 9101, NULL),
       (9104, '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4d04', 0, current_timestamp, NULL, 'Balance purchase 4', '2024-08-05', 60.00, 9104, 9101, 9101, NULL),
       (9105, '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4d05', 0, current_timestamp, NULL, 'Balance purchase 5', '2024-12-05', 40.00, 9105, 9101, 9101, NULL),
       (9106, '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4d06', 0, current_timestamp, NULL, 'Balance purchase 6', '2024-12-05', 25.00, 9106, 9101, 9101, NULL),
       (9107, '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4d07', 0, current_timestamp, NULL, 'Balance purchase 7', '2024-12-05', 500.00, 9107, 9101, 9101, NULL),
       (9108, '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4d08', 0, current_timestamp, NULL, 'Balance purchase 8', '2024-12-05', 30.00, 9108, 9101, 9101, NULL);

INSERT INTO financial.movements (id, external_id, version, created_on, last_update, name, type, value, due_date, status, description, id_financial_period, id_classification, id_cost_center, id_invoice)
VALUES (9101, 'e1f2a3b4-c5d6-4e7f-8a9b-0c1d2e3f4b01', 0, current_timestamp, NULL, 'Pagamento de fatura, Balance card with payment', 'EXPENSE', 40.00, '2025-01-12', 'OPEN', NULL, 9101, NULL, NULL, 9105);
