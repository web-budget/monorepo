INSERT INTO financial.movements (id, external_id, version, created_on, last_update, name, type, value, due_date, status, description, id_financial_period, id_classification, id_cost_center)
VALUES (9104, '5b8e1c2d-7a3f-4e90-b6d1-2c4a8f0e9b01', 0, current_timestamp, NULL,
        'Water bill', 'EXPENSE', 120.00, '2024-12-10', 'OPEN', NULL, 9101, 9101, 9102),
       (9105, '5b8e1c2d-7a3f-4e90-b6d1-2c4a8f0e9b02', 0, current_timestamp, NULL,
        'Freelance job', 'INCOME', 400.00, '2024-12-12', 'OPEN', NULL, 9101, 9102, 9101),
       (9106, '5b8e1c2d-7a3f-4e90-b6d1-2c4a8f0e9b03', 0, current_timestamp, NULL,
        'Store refund', 'INCOME', 75.25, '2024-12-14', 'OPEN', NULL, 9101, 9102, 9101),
       (9107, '5b8e1c2d-7a3f-4e90-b6d1-2c4a8f0e9b04', 0, current_timestamp, NULL,
        'August bill', 'EXPENSE', 50.00, '2024-08-20', 'OPEN', NULL, 9103, 9101, 9102);
