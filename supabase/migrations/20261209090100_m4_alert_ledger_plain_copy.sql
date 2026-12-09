-- M4: rewrite alert rows stored before the plain-copy fix (PR 145) in the new words, so old and new rows read
-- the same in the Inbox. Copy only (title, body, reason_text); ids, dates, state and context are unchanged.
-- Each update matches only the old wording, so it is safe to apply twice.

update app.alert_ledger set
  title = regexp_replace(title, '^Freshness decay: (\S+)$', 'Your \1 Deep Dive is out of date'),
  body = 'Run a new Deep Dive to bring it up to date.',
  reason_text = 'You get this when a Deep Dive is over 45 days old or 3 new events arrive after it.'
where notification_type = 'freshness_decay' and title ~ '^Freshness decay: \S+$';

update app.alert_ledger set
  body = regexp_replace(title, '^Kill-switch alert: (\S+)$', 'The evidence behind your \1 thesis can’t be confirmed.'),
  title = regexp_replace(title, '^Kill-switch alert: (\S+)$', '\1 kill switch fired'),
  reason_text = 'The evidence is too old or too thin to confirm the thesis.'
where notification_type = 'kill_switch' and title ~ '^Kill-switch alert: \S+$'
  and body like '%monitor state becomes weakened or unresolved%';

update app.alert_ledger set
  title = regexp_replace(body, '^(\S+) needs review this morning\..*$', '\1 needs a review'),
  body = regexp_replace(body, '^(\S+) needs review this morning\..*$', 'Check what changed for \1 since your last Deep Dive.'),
  reason_text = 'Sent with each Pulse issue for the names you follow.'
where notification_type = 'morning_exception_briefing' and body ~ '^\S+ needs review this morning\.';

update app.alert_ledger set
  title = 'Your Pulse is ready',
  body = 'Here is what moved since the last issue.',
  reason_text = 'Your latest Pulse is ready with the market regime and the biggest movers.'
where notification_type = 'market_pulse_ready' and body = 'Your Morning Pulse is ready. Here is what moved overnight.';

update app.alert_ledger set
  body = case
    when body ~ ' 1 watchlist names matter this week\. No watchlist earnings are due soon\.$'
      then 'You follow 1 name. None of them report earnings in the next 7 days.'
    else regexp_replace(body, '^.* (\d+) watchlist names matter this week\. No watchlist earnings are due soon\.$',
      'You follow \1 names. None of them report earnings in the next 7 days.')
  end,
  reason_text = 'Your weekly summary of the names you follow.'
where notification_type = 'weekly_digest' and body like 'Macro Stress: %'
  and body ~ ' \d+ watchlist names matter this week\. No watchlist earnings are due soon\.$';
