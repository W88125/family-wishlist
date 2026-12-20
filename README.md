# Family wishlist

A small website where the family keeps gift lists, for themselves and for each other, without spoiling surprises. People sign in with an email link (no password), type the family code once, and pick their name. Nobody needs a Claude account.

## What it does

- **Lists for everyone.** Gifts have a link, photo, price, how much it's wanted, an occasion, where to buy it and interests.
- **Surprises stay secret.** You never see who claimed or chipped in on your gifts, nor ideas others added for you, until the gift is given.
- **Group gifts.** Several people chip in on one gift, with a progress bar.
- **Occasions and countdown.** Christmas, anniversaries and everyone's birthday (from their profile), with a countdown in the header.
- **History.** Given gifts move to a shared history, and you can add gifts from past years. Adding something too close to a past gift shows a warning.
- **Open ideas and matching.** Add ideas that aren't for anyone yet. The app suggests who they suit best, based on profiles. "Give to" turns the idea into a surprise for that person.
- **Recommendations.** A built-in bank of about 100 ideas, scored on interests, age, budget and season, skipping past gifts. An optional "Ask AI" button asks Claude for 6 tailored ideas, with local shop searches in the person's city.
- **Where to buy.** The family picks its shops (Amazon, Etsy, Fnac, Vinted, Decathlon, Leboncoin…) and cities (Paris, Barcelona…). Each gift gets quick search links, with the country picked from the city. "Shops in Paris" opens Google Maps.
- **Photos and link reading.** Upload a photo, or paste a shop link to fill in the name, price and picture.
- **Seasonal themes.** Christmas & winter, spring, summer and autumn, each with its own colours and illustrated header. It picks the season by date, or you choose one.
- **English and French.**
- **Family members without email.** Kids or grandparents can be added as members the family looks after. They can claim their name later by joining.

## Try it on your computer

```
node dev-server.js
```

Open http://127.0.0.1:5173. With `config.js` left empty it runs in **demo mode**. Sample family data stays in your browser, and the family code is `demo`. The AI button and link reading need the real setup below.

## Put it online

### 1. Database (Supabase, free)

1. Create a project at supabase.com.
2. Open **SQL Editor → New query**. Paste all of `supabase/schema.sql`, replace `change-me` on the last line with your family code, and click **Run**.
3. Open **Authentication → URL Configuration**. Set **Site URL** to your site's address, e.g. `https://<your-user>.github.io/family-wishlist/`, and add the same address under **Redirect URLs**.
4. Open **Project Settings → API**. Copy the Project URL and the `anon` / `publishable` key into `config.js`. That key is meant to be public. The family code and the sign-in protect the data.

**Required before inviting the family: add your own email sender.** Supabase's built-in sender only emails members of your Supabase organization, and only 2 messages an hour. Everyone else gets "Email address not authorized". Create a free account with an email service (Brevo lets you verify a single sender address, without owning a domain), then enter its SMTP details under **Authentication → Emails → SMTP Settings**. Supabase then sends to any address, with a starting limit of 30 messages an hour.

### 2. Link reading and AI ideas (optional)

These are two small server functions in `supabase/functions/`. To deploy them:

```
npx supabase login
npx supabase functions deploy link-preview --project-ref <your-project-ref>
npx supabase functions deploy recommend --project-ref <your-project-ref>
npx supabase secrets set ANTHROPIC_API_KEY=<your key> --project-ref <your-project-ref>
```

Get the API key at console.anthropic.com, under API Keys, and add some credit. Then set `aiEnabled: true` in `config.js`.

Once `link-preview` is deployed, set `linkPreview: true` in `config.js`.

AI ideas use Claude Opus 5.5 at low effort. One request costs roughly 2 to 4 cents. Each person can ask 25 times a day; change that limit in `wl_ai_tick` in `schema.sql`.

### 3. Publish (GitHub Pages)

Push this folder to a GitHub repository. In the repository, go to **Settings → Pages → Deploy from a branch → main / (root)**. Send the family the link and the code, in separate messages.

### Changing things later

Change the family code (SQL Editor):

```sql
update public.wl_config set value = to_jsonb('new-code'::text) where key = 'family_code';
```

Free Supabase projects pause after a week without visits. If the site can't reach the wishlist, open the Supabase dashboard and click **Restore**.

## Files

- `index.html`, `style.css`, `config.js`: the page.
- `js/app.js`: screens and actions. `js/backend.js`: Supabase plus the demo. `js/i18n.js`: English and French text. `js/themes.js`: seasons and illustrations. `js/ideas.js`: interests and the idea bank. `js/platforms.js`: shops and search links.
- `supabase/schema.sql`: tables and the functions that apply the surprise rules.
- `supabase/functions/`: link reading and AI ideas.
