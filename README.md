# Daybook

A calm, ledger-styled app to organize your day: calendar, daily/weekly/monthly
to-dos, habit streaks, a gym log, water & calorie tracking, and a journal.
Each person who uses it gets their own private account — nothing is shared

It's a normal React app backed
by [Supabase](https://supabase.com) 



## Notes

- **Forgot password:** not wired up yet. Supabase supports it
  (`supabase.auth.resetPasswordForEmail`) 
- **Deleting an account entirely:** the in-app "Delete my data" button wipes
  a user's to-dos/habits/logs/journal but doesn't remove their login itself
  (Supabase requires admin privileges for that, as most auth providers do).
  You can remove someone's login from **Supabase → Authentication → Users**.
- **Costs:** Supabase's free tier covers a small group comfortably. 
 