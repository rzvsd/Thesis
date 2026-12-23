-- M4: mark a Pro plan granted by hand (seed_admin, bootstrap setProTier), audit YO-01.
-- RevenueCat writes (webhook, sync-tier) keep tier PRO while manual_pro is true, so a hand grant stays on
-- until it is revoked by hand. The RevenueCat upsert never writes this column.
-- Additive and safe to apply twice. Apply it before deploying api: setProTier writes the column.
alter table app.subscriptions add column if not exists manual_pro boolean not null default false;
