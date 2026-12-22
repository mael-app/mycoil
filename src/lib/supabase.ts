import { createClient } from '@supabase/supabase-js';
import * as env from '$app/env/public';

export const supabase = env.PUBLIC_SUPABASE_URL && env.PUBLIC_SUPABASE_ANON_KEY
  ? createClient(env.PUBLIC_SUPABASE_URL, env.PUBLIC_SUPABASE_ANON_KEY)
  : null;
