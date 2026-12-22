-- Run this after deploying the send-coil-notifications function.
-- Store project_url and cron_secret in Supabase Vault first.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'send-coil-notifications-hourly',
  '0 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/send-coil-notifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
