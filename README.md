# Family wishlist

A small website where the family keeps gift lists, for themselves and for each other, without spoiling surprises. People type the family code once per device, pick their name, and enter their own 4-digit PIN. No email and no Claude account. Search engines are asked not to list the site.

## What it does

- **Lists for everyone.** Gifts have a link, photo, price, how much it's wanted, an occasion, where to buy it and interests.
- **Surprises stay secret.** You never see who claimed or chipped in on your gifts, nor ideas others added for you, until the gift is given.
- **Private or visible.** Each idea has a switch. For someone else, private hides it from them; visible lets them see it, but never who is getting it. On your own list or among open ideas, private means only you see it.
- **Book and comic series.** One card per series, with a progress bar for volumes owned and ordered. Family members can reserve a missing volume; the collector never sees it until it is given.
- **Series look-up.** A button fills in the author, number of volumes and cover from free catalogues (BnF, AniList, Open Library). Only the series name and author are sent.
- **Quick add.** Paste notes or shop links, check the drafts, and add them all at once. It follows fixed rules, without AI or cost.
- **Group gifts.** Several people chip in on one gift, with a progress bar.
- **Occasions and countdown.** Christmas, anniversaries and everyone's birthday (from their profile), with a countdown in the header.
- **History.** Given gifts move to a shared history, and you can add gifts from past years. Adding something too close to a past gift shows a warning.
- **Open ideas and matching.** Add ideas that aren't for anyone yet. The app suggests who they suit best, based on profiles. "Give to" turns the idea into a surprise for that person.
- **Recommendations.** A built-in bank of about 100 ideas, scored on interests, age, budget and season, skipping past gifts. An optional "Ask AI" button asks Claude for 6 tailored ideas, with local shop searches in the person's city.
- **Where to buy.** The family picks its shops (Amazon, Etsy, Fnac, Vinted, Decathlon, Leboncoin…) and cities (Paris, Barcelona…). Each gift gets quick search links, with the country picked from the city. "Shops in Paris" opens Google Maps.
- **Photos and link reading.** Upload a photo, or paste a shop link to fill in the name, price and picture.
- **Seasonal themes.** Christmas & winter, spring, summer and autumn, each with its own colours and illustrated header. It picks the season by date, or you choose one.
- **English and French.**
- **Family members who don't sign in.** Kids or grandparents can be added as members the family looks after. They can join later by picking their name and choosing a PIN.
- **Forgotten PIN.** Any member can reset one under **Family**. That signs the person out everywhere and they choose a new PIN.

## Try it on your computer

```
node dev-server.js
```

Open http://127.0.0.1:5173. With `config.js` left empty it runs in **demo mode**. Sample family data stays in your browser, the family code is `demo` and every PIN is `1234`. Once Supabase is connected, add `?demo` to the address to open the demo. The AI button and link reading need the real setup below.

## Put it online

### 1. Database (Supabase, free)

1. Create a project at supabase.com.
2. Open **SQL Editor → New query**. Paste all of `supabase/schema.sql`, replace `change-me` on the last line with your family code, and click **Run**.
3. Open **Authentication → Sign In / Providers**, turn on **Allow anonymous sign-ins** and save. Each device gets an anonymous session; it sees nothing until the family code, a name and its PIN unlock it.
4. Open **Project Settings → API**. Copy the Project URL and the `anon` / `publishable` key into `config.js`. That key is meant to be public. The family code and the PINs protect the data.

Pick a family code that is hard to guess, such as three unrelated words: the site address is public, so the code is what keeps strangers out. Capitals don't matter. After 10 wrong codes a session is blocked for an hour, and after 5 wrong PINs a name is blocked for 15 minutes.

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

Only people who joined the family can use it. IKEA, Amazon and many brand sites can be read. Shops that refuse automated readers (Fnac, Etsy, Decathlon, Cultura, Sephora…) still get a name guessed from the link.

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

## Install it as an app

The site works on phones and can be added to the home screen, where it opens full screen with its own icon:

- **iPhone / iPad (Safari):** Share button → *Add to Home Screen*.
- **Android (Chrome):** menu ⋮ → *Install app* (or *Add to Home screen*).
- **Computer (Chrome / Edge):** the install icon at the right of the address bar.

The installed app always loads the latest version when online, and shows the last copy when offline. On iPhone the app keeps its own sign-in, so you type the family code, your name and PIN once more inside it.

## Groups

The family is the first group. Bugs and ideas can be sent from the Groups page; the admins of the first group read and answer them there. Anyone can create more groups (friends, colleagues), each with its own code and invite link (Groups tab → Invite). You only see the people you share a group with. Each person chooses, group by group, whether that group sees their list, and each idea can be limited to some groups. The creator of a group decides whether every member or only admins can add people.
