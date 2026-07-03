import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabaseConfigured = !!(supabaseUrl && supabaseAnonKey && !supabaseUrl.includes("YOUR-PROJECT"));

export const supabase = createClient(
  supabaseUrl || "https://placeholder.supabase.co",
  supabaseAnonKey || "placeholder-key"
);

// Kept in sync with the active session so the storage layer (storage.js)
// can read/write rows scoped to the signed-in user without an extra
// network round-trip on every call. See App.jsx's auth listener.
export let currentUserId = null;
export function setCurrentUserId(id) {
  currentUserId = id;
}
