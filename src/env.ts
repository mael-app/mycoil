import { defineEnvVars } from '@sveltejs/kit/env';

// Every variable is optional: the app falls back to browser persistence without them.
const optional = (value: string | undefined) => value;

export const variables = defineEnvVars({
  PUBLIC_SUPABASE_URL: { public: true, schema: optional },
  PUBLIC_SUPABASE_ANON_KEY: { public: true, schema: optional },
  PUBLIC_VAPID_PUBLIC_KEY: { public: true, schema: optional }
});
