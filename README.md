# Family wishlist

A small website where the family adds gift ideas for themselves and for each other, and claims gifts without spoiling the surprise. Nobody needs an account: people open the link, type the family code once, and pick their name.

## How it keeps surprises

- You never see who claimed the gifts on your own list.
- Ideas other people add for you are hidden from you.
- If you remove something someone already claimed, it stays on their shopping list marked "Removed", so nobody buys it by mistake.

These rules run in the database (`supabase/schema.sql`), not just in the page. Note that people pick their own name, so it works on trust. Someone could pick another person's name to peek.

## Try it on your computer

```
node dev-server.js
```

Then open http://127.0.0.1:5173. With `config.js` empty it runs in demo mode: data stays in your browser and the code is `demo`.

## Put it online (GitHub Pages + Supabase)

1. **Create the database.** Make a free project at supabase.com. Open **SQL Editor → New query**, paste all of `supabase/schema.sql`, change `change-me` on the last line to your family code, and click **Run**.
2. **Connect the site.** In Supabase, open **Project Settings → API** and copy the Project URL and the `anon` (or `publishable`) key into `config.js`. This key is meant to be public. The family code is what protects the data, so never put the code in `config.js`.
3. **Publish.** Push this folder to a GitHub repository, then go to **Settings → Pages**, choose "Deploy from a branch", select `main` and `/ (root)`. The site appears at `https://<your-user>.github.io/<repo>/`.
4. **Share.** Send the family the link and the code in separate messages.

To change the family code later, run this in the SQL Editor:

```sql
update public.wl_config set value = 'new-code' where key = 'family_code';
```

Free Supabase projects pause after a week without visits. If the site says it can't reach the wishlist, open the Supabase dashboard and click **Restore**.
