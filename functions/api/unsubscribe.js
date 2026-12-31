// =====================================================================
// UNSUBSCRIBE HANDLER (runs on Cloudflare, not in the visitor's browser)
//
// The form on unsubscribe.html sends an email address here, and this file
// tells Beehiiv to stop emailing it. It uses the same two private settings
// as subscribe.js: BEEHIIV_API_KEY and BEEHIIV_PUBLICATION_ID.
// Nothing new to set up.
// =====================================================================

const reply = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

export async function onRequestPost({ request, env }) {
  // Only accept requests that come from this website.
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return reply(403, { ok: false });

  let data;
  try {
    data = await request.json();
  } catch {
    return reply(400, { ok: false });
  }
  if (!data || typeof data !== "object") return reply(400, { ok: false });

  const email = String(data.email || "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return reply(400, { ok: false });

  if (!env.BEEHIIV_API_KEY || !env.BEEHIIV_PUBLICATION_ID) {
    console.error("Unsubscribe failed: BEEHIIV_API_KEY or BEEHIIV_PUBLICATION_ID is not set.");
    return reply(500, { ok: false });
  }

  try {
    const res = await fetch(
      `https://api.beehiiv.com/v2/publications/${env.BEEHIIV_PUBLICATION_ID}/subscriptions/by_email/${encodeURIComponent(email)}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${env.BEEHIIV_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ unsubscribe: true }),
      }
    );
    if (res.ok) return reply(200, { ok: true });

    // 404 can mean "not on the list" or "wrong publication ID". Check which,
    // so nobody is told they are off the list when nothing happened.
    if (res.status === 404) {
      const check = await fetch(
        `https://api.beehiiv.com/v2/publications/${env.BEEHIIV_PUBLICATION_ID}`,
        { headers: { Authorization: `Bearer ${env.BEEHIIV_API_KEY}` } }
      );
      // Same answer whether or not the address was listed, so strangers
      // can't use this form to find out who signed up.
      if (check.ok) return reply(200, { ok: true });
    }
    console.error("Beehiiv refused the unsubscribe. Status:", res.status);
    return reply(502, { ok: false });
  } catch {
    console.error("Could not reach Beehiiv.");
    return reply(502, { ok: false });
  }
}
