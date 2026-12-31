// =====================================================================
// SCANDROP SIGNUP HANDLER (runs on Cloudflare, not in the visitor's browser)
//
// The website form sends an email here. This file adds it to Beehiiv.
// Your Beehiiv API key stays private on Cloudflare. NEVER paste it in
// index.html or in this file: your GitHub repo is public.
//
// SET THESE TWO in Cloudflare: Workers & Pages > your project > Settings >
// Variables and Secrets > Add. Choose "Encrypt" for the key, then redeploy.
//   BEEHIIV_API_KEY
//   BEEHIIV_PUBLICATION_ID   (starts with pub_)
//
// Find both in Beehiiv: Settings > API (under Workspace Settings).
// =====================================================================

const reply = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

// Keep tracking values short and plain text.
const clean = (value) => (typeof value === "string" ? value.trim().slice(0, 120) : "");

export async function onRequestPost({ request, env }) {
  // Only accept signups that come from this website.
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return reply(403, { ok: false });

  let data;
  try {
    data = await request.json();
  } catch {
    return reply(400, { ok: false });
  }
  if (!data || typeof data !== "object") return reply(400, { ok: false });

  // Honeypot: people never see this field, spam bots fill it in.
  if (data.confirm_site) return reply(400, { ok: false });

  const email = String(data.email || "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return reply(400, { ok: false });

  if (!env.BEEHIIV_API_KEY || !env.BEEHIIV_PUBLICATION_ID) {
    console.error("Signup failed: BEEHIIV_API_KEY or BEEHIIV_PUBLICATION_ID is not set.");
    return reply(500, { ok: false });
  }

  const signup = {
    email,
    reactivate_existing: true, // someone who left and signs up again is let back in
    send_welcome_email: true,
    utm_source: clean(data.utm_source) || "scanca.io",
    utm_medium: clean(data.utm_medium) || "website",
    utm_campaign: clean(data.utm_campaign) || "waitlist",
    referring_site: new URL(request.url).origin,
  };
  const ref = clean(data.ref);
  if (ref) signup.referral_code = ref;

  try {
    const res = await fetch(
      `https://api.beehiiv.com/v2/publications/${env.BEEHIIV_PUBLICATION_ID}/subscriptions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.BEEHIIV_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(signup),
      }
    );
    if (!res.ok) {
      // Shows up in Cloudflare's logs. 401 = wrong key, 404 = wrong publication ID.
      console.error("Beehiiv refused the signup. Status:", res.status);
      return reply(502, { ok: false });
    }
    return reply(200, { ok: true });
  } catch {
    console.error("Could not reach Beehiiv.");
    return reply(502, { ok: false });
  }
}
