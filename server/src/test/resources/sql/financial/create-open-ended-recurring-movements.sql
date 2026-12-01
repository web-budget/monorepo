INSERT INTO financial.recurring_movements (id, external_id, version, created_on, last_update, name, type, value_kind, installments, first_installment, auto_launch, active, id_cost_center, id_classification, id_card)
VALUES (9221, 'c1d0e3b2-5d4f-4a6b-8c7d-0e1f2a3b4c21', 0, '2024-11-06 10:00:00', NULL, 'Loja Internacional Exemplo', 'EXPENSE', 'FIXED', NULL, 1, false, true, 9101, 9101, 9101),
       (9222, 'c1d0e3b2-5d4f-4a6b-8c7d-0e1f2a3b4c22', 0, '2024-11-07 10:00:00', NULL, 'Padaria São João & Café', 'EXPENSE', 'FIXED', NULL, 1, false, true, 9101, 9101, 9101);

INSERT INTO financial.recurring_values (id, external_id, version, created_on, last_update, id_recurring_movement, value, reason, valid_from)
VALUES (9221, 'd2d1f4c3-6e5a-4b7c-9d8e-1f2a3b4c5d21', 0, '2024-11-06 10:00:00', NULL, 9221, 100.00, NULL, '2024-11-06 10:00:00'),
       (9222, 'd2d1f4c3-6e5a-4b7c-9d8e-1f2a3b4c5d22', 0, '2024-11-07 10:00:00', NULL, 9222, 99.00, NULL, '2024-11-07 10:00:00');
