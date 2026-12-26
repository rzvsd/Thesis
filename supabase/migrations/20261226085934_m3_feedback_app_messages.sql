-- M3: let user_feedback_queue hold a message from Settings > Report a problem (feedback_type 'app', DECISIONS D15).
-- Only widens the allowed list. Existing rows stay as they are.
-- Apply this BEFORE deploying the `api` code that writes the new value, or those messages are refused.

alter table app.user_feedback_queue
  drop constraint if exists user_feedback_queue_feedback_type_check,
  add constraint user_feedback_queue_feedback_type_check
    check (feedback_type in ('report', 'subscription', 'app'));
