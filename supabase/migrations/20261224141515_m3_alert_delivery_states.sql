-- M3: let alert_ledger say that an alert was not pushed ("not_sent") or that every push failed ("failed").
-- Only widens the allowed list. Existing rows stay as they are.
-- Apply this BEFORE deploying the `api` code that writes the new values, or those inbox rows are refused.

alter table app.alert_ledger
  drop constraint if exists alert_ledger_delivery_state_check,
  add constraint alert_ledger_delivery_state_check
    check (delivery_state in ('sent', 'partial_failure', 'failed', 'not_sent'));
