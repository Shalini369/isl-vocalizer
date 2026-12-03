/* ==========================================================================
   Browser Supabase Client Helper
   Uses /api/supabase-config (from .env.local) when served by Express,
   or falls back to the public Supabase URL + publishable key on static hosts.
   ========================================================================== */
(function () {
  const DEFAULT_SUPABASE_URL = "https://pqapaodqsuufixozngkl.supabase.co";
  const DEFAULT_SUPABASE_KEY =
    "sb_publishable_2L2jp5S0HuhP4BFRyC4XzA_McTtS4cN";

  window.createSupabaseClient = async function createSupabaseClient() {
    if (!window.supabase || typeof window.supabase.createClient !== "function") {
      return null;
    }

    let url = DEFAULT_SUPABASE_URL;
    let key = DEFAULT_SUPABASE_KEY;

    try {
      const res = await fetch("/api/supabase-config", { cache: "no-store" });
      if (res.ok) {
        const cfg = await res.json();
        if (cfg.url && cfg.publishableKey) {
          url = cfg.url;
          key = cfg.publishableKey;
        }
      }
    } catch {
      // Static host (e.g., Vercel) without /api/supabase-config
    }

    return window.supabase.createClient(url, key, {
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  };
})();
