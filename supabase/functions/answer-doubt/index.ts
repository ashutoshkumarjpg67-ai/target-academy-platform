// answer-doubt — Supabase Edge Function (Deno)
// v125 AI Turbo Engine:
// - Single reused admin client + parallel DB preflight (profiles + live-test
//   guard + doubt read in ONE Promise.all; subject lookup + quota in parallel).
// - Lite-first fast model order + lastGoodModel memory (no cold-start model
//   list round-trip on hot path; discovery is fallback only).
// - Disables hidden thinking tokens (thinkingBudget: 0) & tight 12s timeout.
// - 24h CORS preflight caching (Access-Control-Max-Age: 86400).

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const FAST_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
];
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

let lastGoodModel: string | null = null;
let cachedDiscovered: string[] | null = null;
let cachedAt = 0;
const MODEL_CACHE_TTL_MS = 10 * 60_000;

async function discoverStableFlashModels(key: string): Promise<string[]> {
  if (cachedDiscovered && Date.now() - cachedAt < MODEL_CACHE_TTL_MS) return cachedDiscovered;
  try {
    const lr = await fetch("https://generativelanguage.googleapis.com/v1beta/models", {
      headers: { "x-goog-api-key": key },
      signal: AbortSignal.timeout(6_000),
    });
    if (lr.ok) {
      const lj = await lr.json();
      const found = (lj.models || [])
        .filter((m: { supportedGenerationMethods?: string[] }) =>
          (m.supportedGenerationMethods || []).includes("generateContent"))
        .map((m: { name?: string }) => (m.name || "").replace("models/", ""))
        .filter((n: string) =>
          n.includes("flash") &&
          !n.includes("image") && !n.includes("tts") && !n.includes("audio") && !n.includes("embedding") &&
          !n.includes("preview") && !n.includes("omni") && !n.includes("exp") && !n.includes("thinking"));
      if (found.length) {
        const score = (n: string) => (n.includes("lite") ? 0 : 10);
        found.sort((a: string, b: string) => score(a) - score(b) || b.localeCompare(a));
        cachedDiscovered = [...new Set(found)].slice(0, 5);
        cachedAt = Date.now();
        return cachedDiscovered;
      }
    }
  } catch (_) { /* fall back */ }
  return [];
}

function buildGenConfig(model: string, allowThinkingOff: boolean): Record<string, unknown> {
  const cfg: Record<string, unknown> = { temperature: 0.4, maxOutputTokens: 700 };
  if (allowThinkingOff && /^gemini-(2\.5|3\.)/.test(model)) {
    cfg.thinkingConfig = { thinkingBudget: 0 };
  }
  return cfg;
}

async function generateFast(key: string, models: string[], prompt: string, errs: string[]): Promise<string> {
  for (const model of models) {
    try {
      const send = (withThinkingOff: boolean) =>
        fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          signal: AbortSignal.timeout(12_000),
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: buildGenConfig(model, withThinkingOff),
          }),
        });
      let resp = await send(true);
      if (!resp.ok && resp.status === 400) {
        const txt = await resp.text().catch(() => "");
        if (/thinking/i.test(txt)) resp = await send(false);
        else { errs.push(`${model} -> HTTP 400`); continue; }
      }
      if (!resp.ok) { errs.push(`${model} -> HTTP ${resp.status}`); await resp.text().catch(() => {}); continue; }
      const data = await resp.json();
      const ans = (data?.candidates?.[0]?.content?.parts || []).map((p: { text?: string }) => p.text || "").join("").trim();
      if (ans) { lastGoodModel = model; return ans; }
      errs.push(`${model} -> empty answer`);
    } catch (err) {
      errs.push(`${model} -> ${err instanceof Error ? err.name : "error"}`);
    }
  }
  return "";
}

Deno.serve(async (req) => {
  const cors = corsFor(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader) return json({ error: "login required" }, 401);
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const [{ data: userData, error: userErr }, body] = await Promise.all([
      userClient.auth.getUser(),
      req.json().catch(() => ({})),
    ]);
    if (userErr || !userData?.user) return json({ error: "login required" }, 401);
    const doubt_id = (body as { doubt_id?: unknown }).doubt_id;
    if (!doubt_id) return json({ error: "doubt_id required" }, 400);

    // Parallel pre-flight: role + active 24h test guard + RLS-checked doubt read in ONE round-trip.
    const admin = getAdminClient();
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const [{ data: prof }, { data: live }, { data: doubt, error: readErr }] = await Promise.all([
      admin.from("profiles").select("role").eq("id", userData.user.id).maybeSingle(),
      admin.from("test_attempts").select("id")
        .eq("student_id", userData.user.id).eq("status", "in_progress")
        .gte("started_at", since).limit(1),
      userClient.from("doubts").select("id, question_text, subject_id, ai_answer").eq("id", doubt_id).single(),
    ]);
    if (prof?.role === "student" && live && live.length) {
      return json({ error: "Test ke dauran AI madad band hai — pehle test submit karo, phir puchho." }, 403);
    }
    if (readErr || !doubt) return json({ error: "doubt not found or not allowed" }, 404);
    if (doubt.ai_answer) return json({ ai_answer: doubt.ai_answer, cached: true });

    const key = Deno.env.get("GEMINI_API_KEY");
    if (!key) return json({ error: "AI key not configured" }, 500);
    const key2 = Deno.env.get("GEMINI_API_KEY_2") || Deno.env.get("GEMINI_API_KEY_02") || "";

    // Subject lookup + quota check in parallel.
    const [subjRes, limit] = await Promise.all([
      doubt.subject_id
        ? userClient.from("subjects").select("name").eq("id", doubt.subject_id).maybeSingle()
        : Promise.resolve({ data: null }),
      admin.rpc("ta_consume_ai_quota", { p_actor: userData.user.id, p_feature: "answer-doubt" }),
    ]);
    if (limit.error) return json({ error: "AI usage check is unavailable" }, 503);
    if (!limit.data) return json({ error: "Daily AI limit reached. Please try again tomorrow." }, 429);
    const subjectName = (subjRes.data as { name?: string } | null)?.name || "";

    const prompt =
      `तुम Target Academy Coaching Centre (Bihar) के एक अनुभवी और प्यारे शिक्षक हो। ` +
      `एक school student ने doubt पूछा है। जवाब आसान हिंदी (Devanagari script) में दो, बिल्कुल जैसे class में समझाते हैं। ` +
      `ज़रूरत हो तो छोटा-सा उदाहरण, formula या रोज़मर्रा की मिसाल दो। जवाब सवाल के हिसाब से छोटा और साफ़ रखो — आसान सवाल 1–4 वाक्यों में, कठिन सवाल चरणबद्ध; शब्द पूरे करने के लिए जवाब लंबा मत करो। सीधा और सटीक (on-the-point) जवाब दो, फ़ालतू बातें नहीं। ` +
      `FORMAT के नियम (बहुत ज़रूरी): कच्चे symbols कभी मत दिखाओ — कोई LaTeX, कोई $ चिह्न, कोई \\rightarrow जैसी चीज़ नहीं। Formula हमेशा plain Unicode में लिखो: subscript के लिए छोटे अंक (CO₂, H₂O, C₆H₁₂O₆), power के लिए ² ³ (x², 10⁻³), तीर के लिए →, गुणा के लिए ×, root के लिए √, degree के लिए °, pi के लिए π। सूची हो तो हर बिंदु "• " से शुरू करो; ख़ास शब्द **bold** कर सकते हो। ` +
      `कोई भूमिका या "ज़रूर" जैसी शुरुआत नहीं — सीधे समझाना शुरू करो।\n\n` +
      (subjectName ? `Subject: ${subjectName}\n` : "") +
      `Student का सवाल: ${doubt.question_text}`;

    const errs: string[] = [];
    const ordered = [...new Set(lastGoodModel ? [lastGoodModel, ...FAST_MODELS] : FAST_MODELS)];
    let answer = await generateFast(key, ordered, prompt, errs);
    if (!answer && key2) answer = await generateFast(key2, ordered, prompt, errs);
    if (!answer) {
      const discovered = await discoverStableFlashModels(key);
      const extra = discovered.filter((m) => !FAST_MODELS.includes(m));
      if (extra.length) answer = await generateFast(key, extra, prompt, errs);
    }
    if (!answer) {
      console.error("[answer-doubt] all models failed:", errs.join(" | "));
      return json({ error: "AI service is temporarily unavailable. Please try again." }, 502);
    }

    const { error: upErr } = await admin
      .from("doubts")
      .update({ ai_answer: answer, ai_answered_at: new Date().toISOString() })
      .eq("id", doubt_id);
    if (upErr) {
      console.error("[answer-doubt] update error:", upErr);
      return json({ error: "Could not save AI answer" }, 500);
    }
    return json({ ai_answer: answer });
  } catch (e) {
    console.error("[answer-doubt] error:", e);
    return json({ error: "Internal server error" }, 500);
  }
});
