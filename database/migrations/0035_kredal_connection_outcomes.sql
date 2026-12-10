BEGIN;

ALTER TABLE commerce_payment_connections
  DROP CONSTRAINT commerce_payment_connections_status_check;

ALTER TABLE commerce_payment_connections
  ADD CONSTRAINT commerce_payment_connections_status_check
    CHECK (status IN ('pending', 'active', 'revoked', 'declined', 'expired'));

COMMIT;
