-- SOLO PARA UNA BASE DE PRUEBAS.
-- Elimina pagos, recibos y rendiciones, y reinicia sus numeraciones.
-- Conserva socios, usuarios y cuotas anuales.
-- Esta operación es irreversible una vez confirmado el COMMIT.

BEGIN;

DELETE FROM rendicion_pagos;
DELETE FROM rendiciones;
DELETE FROM recibo_periodos;
DELETE FROM pagos;
DELETE FROM recibos;

ALTER TABLE rendiciones ALTER COLUMN numero RESTART WITH 1;
ALTER TABLE recibos ALTER COLUMN numero RESTART WITH 1;

COMMIT;
