// tts — Supabase Edge Function (Deno)
// v125 AI Turbo Engine:
// - Natural human-like voice for AI Tutor & Doubts using Gemini TTS.
// - Per-model try/catch + 14s timeout so a slow/hung primary model fails over
//   cleanly instead of throwing an uncaught 500 TimeoutError.
// - Reused admin client, lastGoodModel memory, optional GEMINI_API_KEY_2 backup,
//   and 24h CORS preflight caching (Access-Control-Max-Age: 86400).
// Body: { text: string, voice?: string } -> { audio: <base64 PCM16 mono>, sampleRate: 24000 }
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://ashutoshkumarjpg67-ai.github.io",
  "http://localhost:3000",
  "http://localhost:5173",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
]);
const corsFor = (req: Request) => {
  const origin = req.headers.get("Origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://ashutoshkumarjpg67-ai.github.io",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
};
const VOICES = ["Kore", "Puck", "Charon", "Aoede", "Leda", "Zephyr", "Fenrir"];
const TTS_MODELS = ["gemini-2.5-flash-preview-tts", "gemini-2.5-flash-tts"];

let _adminClient: SupabaseClient | null = null;
function getAdminClient(): SupabaseClient {
  if (!_adminClient) {
    _adminClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );
  }
  return _adminClient;
}
let lastGoodTtsModel: string | null = null;

Deno.serve(async (req) => {
  const cors = corsFor(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader) return json({ error: "login required" }, 401);
    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const [{ data: u, error: ue }, body] = await Promise.all([
      userClient.auth.getUser(),
      req.json().catch(() => ({})),
    ]);
    if (ue || !u?.user) return json({ error: "login required" }, 401);

    const { text, voice } = body as { text?: unknown; voice?: unknown };
    const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, 800);
    if (!clean) return json({ error: "text required" }, 400);
    const key = Deno.env.get("GEMINI_API_KEY");
    if (!key) return json({ error: "AI key not configured" }, 500);
    const key2 = Deno.env.get("GEMINI_API_KEY_2") || Deno.env.get("GEMINI_API_KEY_02") || "";

    const admin = getAdminClient();
    const limit = await admin.rpc("ta_consume_ai_quota", { p_actor: u.user.id, p_feature: "tts" });
    if (limit.error) return json({ error: "AI usage check is unavailable" }, 503);
    if (!limit.data) return json({ error: "Daily AI limit reached. Please try again tomorrow." }, 429);
    const voiceName = VOICES.includes(String(voice)) ? String(voice) : "Kore";

    const tryModel = async (apiKey: string, model: string): Promise<string | null> => {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            signal: AbortSignal.timeout(14_000),
            body: JSON.stringify({
              contents: [{ parts: [{ text: "Say in a warm, clear, friendly teacher's voice: " + clean }] }],
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
              },
            }),
          },
        );
        if (!resp.ok) { await resp.text().catch(() => {}); return null; }
        const data = await resp.json();
        const part = (data?.candidates?.[0]?.content?.parts || []).find((p: { inlineData?: { data?: string } }) => p.inlineData?.data);
        return part?.inlineData?.data || null;
      } catch (_) {
        return null;
      }
    };

    const ordered = [...new Set(lastGoodTtsModel ? [lastGoodTtsModel, ...TTS_MODELS] : TTS_MODELS)];
    const keys = key2 ? [key, key2] : [key];
    for (const apiKey of keys) {
      for (const model of ordered) {
        const audio = await tryModel(apiKey, model);
        if (audio) {
          lastGoodTtsModel = model;
          return json({ audio, sampleRate: 24000 });
        }
      }
    }
    return json({ error: "TTS model unavailable" }, 502);
  } catch (e) {
    console.error("[tts] error:", e);
    return json({ error: "Internal server error" }, 500);
  }
});
