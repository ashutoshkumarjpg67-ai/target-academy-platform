// push — Supabase Edge Function (Deno)
// Web Push for the Target Academy app.
//   { action: "config" }  -> { publicKey }            (any signed-in user)
//   { action: "send", user_ids, title, body }         (staff only)
//     -> encrypts + delivers a phone push to every enabled device of
//        those users; dead subscriptions (404/410) are pruned.
// VAPID keys are generated once and stored in public.push_config,
// which only the service role can read (no RLS policies on purpose).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    };
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

      const te = (s: string) => new TextEncoder().encode(s);
      const concat = (...arrs: Uint8Array[]) => {
        const out = new Uint8Array(arrs.reduce((n, a) => n + a.length, 0));
          let o = 0;
            for (const a of arrs) { out.set(a, o); o += a.length; }
              return out;
              };
              const b64e = (buf: ArrayBuffer | Uint8Array) => {
                const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
                  let bin = "";
                    bytes.forEach((b) => (bin += String.fromCharCode(b)));
                      return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
                      };
                      const b64d = (s: string) => {
                        const pad = s.length % 4 ? "=".repeat(4 - (s.length % 4)) : "";
                          const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
                            const out = new Uint8Array(bin.length);
                              for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
                                return out;
                                };

                                // deno-lint-ignore no-explicit-any
                                type Admin = any;

                                async function getVapid(admin: Admin) {
                                  const { data } = await admin.from("push_config").select("key, value")
                                      .in("key", ["vapid_public", "vapid_private_jwk"]);
                                        let pub = (data || []).find((r: { key: string }) => r.key === "vapid_public")?.value as string | undefined;
                                          let jwkJson = (data || []).find((r: { key: string }) => r.key === "vapid_private_jwk")?.value as string | undefined;
                                            if (!pub || !jwkJson) {
                                                const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
                                                    const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
                                                        const rawPub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
                                                            pub = b64e(rawPub);
                                                                jwkJson = JSON.stringify(jwk);
                                                                    await admin.from("push_config").insert([
                                                                          { key: "vapid_public", value: pub },
                                                                                { key: "vapid_private_jwk", value: jwkJson },
                                                                                    ]);
                                                                                      }
                                                                                        return { pub, jwk: JSON.parse(jwkJson) as JsonWebKey };
                                                                                        }

                                                                                        async function vapidJwt(endpoint: string, jwk: JsonWebKey) {
                                                                                          const aud = new URL(endpoint).origin;
                                                                                            const input = `${b64e(te(JSON.stringify({ typ: "JWT", alg: "ES256" })))}.` +
                                                                                                b64e(te(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "mailto:ashutoshkumarjpg67@gmail.com" })));
                                                                                                  const priv = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
                                                                                                    const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, priv, te(input));
                                                                                                      return `${input}.${b64e(sig)}`;
                                                                                                      }

                                                                                                      async function hmac(key: Uint8Array, data: Uint8Array) {
                                                                                                        const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
                                                                                                          return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
                                                                                                          }

                                                                                                          // RFC 8291 (aes128gcm) payload encryption for one subscription.
                                                                                                          async function encryptPayload(p256dh: string, auth: string, plaintext: string) {
                                                                                                            const uaPub = b64d(p256dh);
                                                                                                              const authSecret = b64d(auth);
                                                                                                                const asKp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
                                                                                                                  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", asKp.publicKey));
                                                                                                                    const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
                                                                                                                      const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, asKp.privateKey, 256));
                                                                                                                        const salt = crypto.getRandomValues(new Uint8Array(16));
                                                                                                                          const expand = async (prk: Uint8Array, info: Uint8Array, len: number) =>
                                                                                                                              (await hmac(prk, concat(info, new Uint8Array([1])))).slice(0, len);

                                                                                                                                const ikm = await expand(await hmac(authSecret, ecdh), concat(te("WebPush: info"), new Uint8Array([0]), uaPub, asPub), 32);
                                                                                                                                  const prk = await hmac(salt, ikm);
                                                                                                                                    const cek = await expand(prk, concat(te("Content-Encoding: aes128gcm"), new Uint8Array([0])), 16);
                                                                                                                                      const nonce = await expand(prk, concat(te("Content-Encoding: nonce"), new Uint8Array([0])), 12);

                                                                                                                                        const cekKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
                                                                                                                                          const ct = new Uint8Array(await crypto.subtle.encrypt(
                                                                                                                                              { name: "AES-GCM", iv: nonce }, cekKey, concat(te(plaintext), new Uint8Array([2]))));
                                                                                                                                                const rs = new Uint8Array(4);
                                                                                                                                                  new DataView(rs.buffer).setUint32(0, 4096, false);
                                                                                                                                                    return concat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
                                                                                                                                                    }

                                                                                                                                                    Deno.serve(async (req) => {
                                                                                                                                                      if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
                                                                                                                                                        try {
                                                                                                                                                            const authHeader = req.headers.get("Authorization") || "";
                                                                                                                                                                if (!authHeader) return json({ error: "login required" }, 401);
                                                                                                                                                                    const userClient = createClient(
                                                                                                                                                                          Deno.env.get("SUPABASE_URL")!,
                                                                                                                                                                                Deno.env.get("SUPABASE_ANON_KEY")!,
                                                                                                                                                                                      { global: { headers: { Authorization: authHeader } } },
                                                                                                                                                                                          );
                                                                                                                                                                                              const { data: userData, error: userErr } = await userClient.auth.getUser();
                                                                                                                                                                                                  if (userErr || !userData?.user) return json({ error: "login required" }, 401);

                                                                                                                                                                                                      const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
                                                                                                                                                                                                          const vapid = await getVapid(admin);
                                                                                                                                                                                                              const body = await req.json().catch(() => ({}));

                                                                                                                                                                                                                  if (body.action === "config") return json({ publicKey: vapid.pub });

                                                                                                                                                                                                                      if (body.action === "send") {
                                                                                                                                                                                                                            const { data: prof } = await userClient.from("profiles").select("role").eq("id", userData.user.id).single();
                                                                                                                                                                                                                                  if (!prof || !["admin", "teacher"].includes(prof.role)) return json({ error: "staff only" }, 403);
                                                                                                                                                                                                                                        const ids = [...new Set((body.user_ids || []).filter((x: unknown) => typeof x === "string"))] as string[];
                                                                                                                                                                                                                                              const title = String(body.title || "Target Academy").slice(0, 120);
                                                                                                                                                                                                                                                    const text = String(body.body || "").slice(0, 300);
                                                                                                                                                                                                                                                          if (!ids.length) return json({ sent: 0, note: "no users" });
      const limit = await admin.rpc("ta_consume_ai_quota", { p_actor: userData.user.id, p_feature: "push" });
      if (limit.error) return json({ error: "Push usage check is unavailable" }, 503);
      if (!limit.data) return json({ error: "Daily push limit reached" }, 429);
                                                                                                                                                                                                                                                                const { data: subs } = await admin.from("push_subscriptions").select("*").in("user_id", ids);
                                                                                                                                                                                                                                                                      let sent = 0, pruned = 0;
                                                                                                                                                                                                                                                                            const payload = JSON.stringify({
                                                                                                                                                                                                                                                                                    title, body: text,
                                                                                                                                                                                                                                                                                            url: "https://ashutoshkumarjpg67-ai.github.io/target-academy-platform/",
                                                                                                                                                                                                                                                                                                  });
                                                                                                                                                                                                                                                                                                        for (const s of subs || []) {
                                                                                                                                                                                                                                                                                                                try {
                                                                                                                                                                                                                                                                                                                          const jwt = await vapidJwt(s.endpoint, vapid.jwk);
                                                                                                                                                                                                                                                                                                                                    const encrypted = await encryptPayload(s.p256dh, s.auth, payload);
                                                                                                                                                                                                                                                                                                                                              const resp = await fetch(s.endpoint, {
                                                                                                                                                                                                                                                                                                                                                          method: "POST",
                                                                                                                                                                                                                                                                                                                                                                      headers: {
                                                                                                                                                                                                                                                                                                                                                                                    "Authorization": `vapid t=${jwt}, k=${vapid.pub}`,
                                                                                                                                                                                                                                                                                                                                                                                                  "Content-Encoding": "aes128gcm",
                                                                                                                                                                                                                                                                                                                                                                                                                "Content-Type": "application/octet-stream",
                                                                                                                                                                                                                                                                                                                                                                                                                              "TTL": "86400",
                                                                                                                                                                                                                                                                                                                                                                                                                                          },
                                                                                                                                                                                                                                                                                                                                                                                                                                                      body: encrypted,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                });
                                                                                                                                                                                                                                                                                                                                                                                                                                                                          await resp.text();
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    if (resp.status === 404 || resp.status === 410) {
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                await admin.from("push_subscriptions").delete().eq("id", s.id);
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            pruned++;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      } else if (resp.ok || resp.status === 201) sent++;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              } catch (_) { /* one bad device must not stop the rest */ }
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    }
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          return json({ sent, pruned, devices: (subs || []).length });
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              }
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  return json({ error: "unknown action" }, 400);
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    } catch (e) {
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        return json({ error: String(e) }, 500);
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          }
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          });
