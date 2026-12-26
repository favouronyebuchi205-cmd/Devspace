import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";

// These are Supabase's public client connection values, not server secrets.
// Never place a service_role or secret key in a mobile app.
const supabaseUrl =
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? "https://nkwgtbesbcgyyawaqyik.supabase.co";
const supabasePublishableKey =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  "sb_publishable_9Sp9vOh8iMXZJH7NFZX0hQ_BL9One_N";

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;
