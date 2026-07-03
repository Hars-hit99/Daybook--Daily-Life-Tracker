# Daybook

A calm, ledger-styled app to organize your day: calendar, daily/weekly/monthly
to-dos, habit streaks, a gym log, water & calorie tracking, and a journal.
Each person who uses it gets their own private account — nothing is shared
unless you build that in yourself later.

This version is fully independent of Claude — it's a normal React app backed
by [Supabase](https://supabase.com) (free tier is plenty for you and a group
of friends). You can run it on your own machine or deploy it anywhere that
serves static sites.

## 1. Create your database (5 minutes)

1. Go to [supabase.com](https://supabase.com), sign up, and create a new project (pick any name/region; save the database password somewhere).
2. Once it's ready, open the **SQL Editor** (left sidebar) → **New query**.
3. Paste in the entire contents of `supabase-setup.sql` (included in this folder) and click **Run**.
   This creates the two tables the app needs and locks them down so every account can only ever see its own data.
4. Go to **Project Settings → API**. You'll need two values from this page in a minute:
   - **Project URL**
   - **anon public** key

By default, Supabase requires people to confirm their email before signing in.
That's good for a real launch. For quick local testing, you can turn it off
under **Authentication → Providers → Email → "Confirm email"** — flip it off,
and new accounts can sign in immediately.

## 2. Configure the app

```bash
cp .env.example .env
```

Open `.env` and paste in your Project URL and anon key:

```
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key
```

The anon key is safe to expose in a frontend app — it's designed for that;
Row Level Security (set up by the SQL script) is what actually protects
everyone's data, not the secrecy of this key.

## 3. Run it locally

Requires [Node.js](https://nodejs.org) 18+.

```bash
npm install
npm run dev
```

Open the URL it prints (usually `http://localhost:5173`). Create an account,
pick a name and avatar, and you're in.

## 4. Deploy it somewhere real

Easiest option is **Vercel** or **Netlify** — both have generous free tiers
and deploy static/Vite sites in a couple of clicks:

**Vercel**
1. Push this folder to a GitHub repo.
2. On [vercel.com](https://vercel.com), "Add New Project" → import that repo. It auto-detects Vite.
3. Under **Environment Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` with the same values from your `.env`.
4. Deploy. You'll get a `.vercel.app` link you can send to friends.

**Netlify** works the same way — import the repo, set the same two
environment variables, build command `npm run build`, publish directory `dist`.

Once it's deployed, add that URL under **Supabase → Authentication → URL
Configuration → Site URL** so email confirmation links redirect back to the
right place.

## 5. Share it with friends

Send them the deployed link. Each person creates their own account (email +
password) — everyone's to-dos, habits, gym log, meals, and journal are
private to their own account, enforced by the database itself, not just the
app's UI.

## Notes

- **Forgot password:** not wired up yet. Supabase supports it
  (`supabase.auth.resetPasswordForEmail`) if you want to add a "forgot
  password" link later — ask and I can add it.
- **Deleting an account entirely:** the in-app "Delete my data" button wipes
  a user's to-dos/habits/logs/journal but doesn't remove their login itself
  (Supabase requires admin privileges for that, as most auth providers do).
  You can remove someone's login from **Supabase → Authentication → Users**.
- **Costs:** Supabase's free tier covers a small group comfortably. If you
  outgrow it, their next tier is a flat monthly fee, not per-seat.
 