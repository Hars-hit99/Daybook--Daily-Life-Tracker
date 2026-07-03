import { supabase } from "./supabaseClient";
import { currentUserId } from "./supabaseClient";

/*
 * Drop-in replacement for the Claude-artifact `window.storage` API.
 * Same shape (get/set, returns null on failure, never throws) so every
 * view component and the KV.get(key, ...)/KV.set(key, value, ...) call
 * sites elsewhere in the app work completely unchanged. The extra
 * "shared" argument from the artifact version is accepted but ignored —
 * every row here is already scoped to the signed-in user via the
 * Postgres Row Level Security policies in supabase-setup.sql, so there's
 * no separate "shared" concept to manage on the client.
 */
export const KV = {
  async get(key) {
    if (!currentUserId) return null;
    try {
      const { data, error } = await supabase
        .from("user_data")
        .select("value")
        .eq("user_id", currentUserId)
        .eq("key", key)
        .maybeSingle();
      if (error) {
        console.error("Daybook: storage read failed for", key, error);
        return null;
      }
      return data ? data.value : null;
    } catch (e) {
      console.error("Daybook: storage read failed for", key, e);
      return null;
    }
  },

  async set(key, value) {
    if (!currentUserId) return false;
    try {
      const { error } = await supabase
        .from("user_data")
        .upsert(
          { user_id: currentUserId, key, value, updated_at: new Date().toISOString() },
          { onConflict: "user_id,key" }
        );
      if (error) {
        console.error("Daybook: storage write failed for", key, error);
        return false;
      }
      return true;
    } catch (e) {
      console.error("Daybook: storage write failed for", key, e);
      return false;
    }
  },

  // Used by "delete my data" in Settings — removes every row for this user.
  async clearAll() {
    if (!currentUserId) return false;
    try {
      const { error } = await supabase.from("user_data").delete().eq("user_id", currentUserId);
      return !error;
    } catch (e) {
      return false;
    }
  },
};
