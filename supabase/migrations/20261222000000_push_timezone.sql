-- Lets the notification function respect the night of each device.
alter table public.push_subscriptions
  add column if not exists timezone text;
