// Fill these in from your Supabase project's Settings -> API page and the
// Daily Challenge leaderboard goes live automatically. Leave them blank and
// the rest of the site (Path Finder, Free Play, and the daily puzzle itself)
// still works fine -- you just won't see a leaderboard.
//
// Use the "anon public" key here, never the "service_role" key -- the
// service_role key can bypass Row Level Security and must never ship in
// client-side code.
window.LEADERBOARD_CONFIG = {
  supabaseUrl: "",     // e.g. "https://xxxxxxxxxxxx.supabase.co"
  supabaseAnonKey: ""  // e.g. "eyJhbGciOi..."
};
