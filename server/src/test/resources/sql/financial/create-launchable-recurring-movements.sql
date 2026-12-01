INSERT INTO financial.recurring_movements (id, external_id, version, created_on, last_update, name, type, value_kind, installments, first_installment, auto_launch, active, id_cost_center, id_classification, id_card)
VALUES (9211, 'c1d0e3b2-5d4f-4a6b-8c7d-0e1f2a3b4c11', 0, '2024-11-06 10:00:00', NULL, 'Water bill', 'EXPENSE', 'FIXED', NULL, 1, false, true, 9101, 9101, NULL),
       (9212, 'c1d0e3b2-5d4f-4a6b-8c7d-0e1f2a3b4c12', 0, '2024-11-07 10:00:00', NULL, 'antenna rental', 'EXPENSE', 'FIXED', NULL, 1, false, true, 9101, 9101, NULL),
       (9213, 'c1d0e3b2-5d4f-4a6b-8c7d-0e1f2a3b4c13', 0, '2024-11-08 10:00:00', NULL, 'Other card plan', 'EXPENSE', 'FIXED', NULL, 1, false, true, 9101, 9101, 9102),
       (9214, 'c1d0e3b2-5d4f-4a6b-8c7d-0e1f2a3b4c14', 0, '2024-11-09 10:00:00', NULL, 'Inactive subscription', 'EXPENSE', 'FIXED', NULL, 1, false, false, 9101, 9101, NULL),
       (9215, 'c1d0e3b2-5d4f-4a6b-8c7d-0e1f2a3b4c15', 0, '2024-11-10 10:00:00', NULL, 'Ended plan', 'EXPENSE', 'FIXED', 1, 1, false, true, 9101, 9101, NULL),
       (9216, 'c1d0e3b2-5d4f-4a6b-8c7d-0e1f2a3b4c16', 0, '2024-11-11 10:00:00', NULL, 'Streaming Clone', 'EXPENSE', 'FIXED', 3, 1, false, true, 9101, 9101, NULL),
       (9217, 'c1d0e3b2-5d4f-4a6b-8c7d-0e1f2a3b4c17', 0, '2024-11-12 10:00:00', NULL, 'Gym Plan', 'EXPENSE', 'FIXED', 6, 2, false, true, 9101, 9101, NULL);

INSERT INTO financial.recurring_values (id, external_id, version, created_on, last_update, id_recurring_movement, value, reason, valid_from)
VALUES (9211, 'd2d1f4c3-6e5a-4b7c-9d8e-1f2a3b4c5d11', 0, '2024-11-06 10:00:00', NULL, 9211, 90.00, NULL, '2024-11-06 10:00:00'),
       (9212, 'd2d1f4c3-6e5a-4b7c-9d8e-1f2a3b4c5d12', 0, '2024-11-07 10:00:00', NULL, 9212, 60.00, NULL, '2024-11-07 10:00:00'),
       (9213, 'd2d1f4c3-6e5a-4b7c-9d8e-1f2a3b4c5d13', 0, '2024-11-08 10:00:00', NULL, 9213, 70.00, NULL, '2024-11-08 10:00:00'),
       (9214, 'd2d1f4c3-6e5a-4b7c-9d8e-1f2a3b4c5d14', 0, '2024-11-09 10:00:00', NULL, 9214, 20.00, NULL, '2024-11-09 10:00:00'),
       (9215, 'd2d1f4c3-6e5a-4b7c-9d8e-1f2a3b4c5d15', 0, '2024-11-10 10:00:00', NULL, 9215, 25.00, NULL, '2024-11-10 10:00:00'),
       (9216, 'd2d1f4c3-6e5a-4b7c-9d8e-1f2a3b4c5d16', 0, '2024-11-11 10:00:00', NULL, 9216, 39.90, NULL, '2024-11-11 10:00:00'),
       (9217, 'd2d1f4c3-6e5a-4b7c-9d8e-1f2a3b4c5d17', 0, '2024-11-12 10:00:00', NULL, 9217, 100.00, NULL, '2024-11-12 10:00:00');

INSERT INTO financial.movements (id, external_id, version, created_on, last_update, name, type, value, due_date, status, description, id_financial_period, id_classification, id_cost_center, id_invoice)
VALUES (9215, 'e1f2a3b4-c5d6-4e7f-8a9b-0c1d2e3f4a15', 0, current_timestamp, NULL, 'Ended plan 1/1', 'EXPENSE', 25.00, '2024-08-31', 'OPEN', NULL, 9103, 9101, 9101, NULL);

INSERT INTO financial.recurring_launches (id, external_id, version, created_on, last_update, id_recurring_movement, id_financial_period, installment, id_movement)
VALUES (9215, 'f1a2b3c4-d5e6-4f7a-8b9c-0d1e2f3a4b15', 0, current_timestamp, NULL, 9215, 9103, 1, 9215);
