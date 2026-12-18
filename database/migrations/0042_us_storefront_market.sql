-- Register the US reference market without enabling it on any store.
BEGIN;

INSERT INTO commerce_markets
  (code, name, currency_code, default_locale, timezone_name, enabled)
VALUES ('US', 'United States', 'USD', 'en-US', 'America/New_York', false)
ON CONFLICT (code) DO NOTHING;

COMMIT;
