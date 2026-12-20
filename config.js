// Fill these in after creating your Supabase project (Project Settings -> API).
// The key is the PUBLIC "anon" / "publishable" key: it is safe in a website.
// The database only answers family members who joined with the family code, their name and PIN.
// Leave url and key empty to run in demo mode (data stays in your own browser, code: demo).
window.WISHLIST_CONFIG = {
  supabaseUrl: "https://ekaalesyxdfoqugujvnd.supabase.co",
  supabaseKey: "sb_publishable_Kq36V5ydOxamx7IPDUXfoQ_xIOzMvYl",
  familyName: "",          // e.g. "Durand" -> "Durand wishlist". Empty: "Our family wishlist"
  currency: "EUR",
  country: "fr",           // default country for shop links: fr, es, uk, de, it, be, nl, pt, ch, ca, us
  aiEnabled: false,        // true once the "recommend" edge function and ANTHROPIC_API_KEY are set up
  linkPreview: false       // set to true once deployed: reads shop pages through the "link-preview" edge function
};
