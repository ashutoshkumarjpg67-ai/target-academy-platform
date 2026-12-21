// answer-doubt — Supabase Edge Function (Deno)
// Called by the app right after a student posts a doubt.
// Reads the doubt with the CALLER's JWT (RLS decides access),
// asks Gemini for a simple Hindi explanation, and saves it into
// doubts.ai_answer using the service-role key (auto-provided).
// Secret needed: GEMINI_API_KEY (set in Edge Functions secrets).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const GEMINI_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.0-flash"];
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
    "Vary": "Origin",
  };
};

let cachedModels: string[] | null = null;
let cachedAt = 0;
const MODEL_CACHE_TTL_MS = 10 * 60_000;

async function discoverStableFlashModels(key: string): Promise<string[]> {
  if (cachedModels && Date.now() - cachedAt < MODEL_CACHE_TTL_MS) return cachedModels;
  try {
    const lr = await fetch("https://generativelanguage.googleapis.com/v1beta/models", {
      headers: { "x-goog-api-key": key },
      signal: AbortSignal.timeout(8_000),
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
          !n.includes("preview") && !n.includes("omni") && !n.includes("exp") && !n.includes("thinking"))
        .sort()
        .reverse();
      if (found.length) {
        const merged = [...GEMINI_MODELS.filter((m) => found.includes(m)), ...found];
        cachedModels = [...new Set(merged)].slice(0, 5);
        cachedAt = Date.now();
        return cachedModels;
      }
    }
  } catch (_) { /* fall back to the static list */ }
  return GEMINI_MODELS;
}

Deno.serve(async (req) => {
  const cors = corsFor(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { doubt_id } = await req.json();
    if (!doubt_id) return json({ error: "doubt_id required" }, 400);

    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader) return json({ error: "login required" }, 401);
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) return json({ error: "login required" }, 401);

    // Test chalte hue AI madad band (cheating rokna) — wahi guard jo
    // ask-tutor me hai. Student ka in_progress attempt pichhle 24 ghante
    // me shuru hua ho to jawab nahi, cached ai_answer bhi nahi.
    // Staff par ye rok nahi hai. Purana saved attempt (24h se purana) par
    // madad khuli rahegi taaki padhai na ruke.
    const usage0 = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data: prof } = await usage0.from("profiles").select("role").eq("id", userData.user.id).maybeSingle();
    if (prof?.role === "student") {
      const since = new Date(Date.now() - 24 * 3600_000).toISOString();
      const { data: live } = await usage0.from("test_attempts").select("id")
        .eq("student_id", userData.user.id).eq("status", "in_progress")
        .gte("started_at", since).limit(1);
      if (live && live.length) {
        return json({ error: "Test ke dauran AI madad band hai — pehle test submit karo, phir puchho." }, 403);
      }
    }

    const { data: doubt, error: readErr } = await userClient
      .from("doubts")
      .select("id, question_text, subject_id, ai_answer")
      .eq("id", doubt_id)
      .single();
    if (readErr || !doubt) return json({ error: "doubt not found or not allowed" }, 404);
    if (doubt.ai_answer) return json({ ai_answer: doubt.ai_answer, cached: true });

    let subjectName = "";
    if (doubt.subject_id) {
      const { data: s } = await userClient.from("subjects").select("name").eq("id", doubt.subject_id).single();
      subjectName = s?.name || "";
    }

    const key = Deno.env.get("GEMINI_API_KEY");
    if (!key) return json({ error: "AI key not configured" }, 500);
    const usage = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const limit = await usage.rpc("ta_consume_ai_quota", { p_actor: userData.user.id, p_feature: "answer-doubt" });
    if (limit.error) return json({ error: "AI usage check is unavailable" }, 503);
    if (!limit.data) return json({ error: "Daily AI limit reached. Please try again tomorrow." }, 429);

    const prompt =
      `तुम Target Academy Coaching Centre (Bihar) के एक अनुभवी और प्यारे शिक्षक हो। ` +
      `एक school student ने doubt पूछा है। जवाब आसान हिंदी (Devanagari script) में दो, बिल्कुल जैसे class में समझाते हैं। ` +
      `ज़रूरत हो तो छोटा-सा उदाहरण, formula या रोज़मर्रा की मिसाल दो। जवाब सवाल के हिसाब से छोटा और साफ़ रखो — आसान सवाल 1–4 वाक्यों में, कठिन सवाल चरणबद्ध; शब्द पूरे करने के लिए जवाब लंबा मत करो। सीधा और सटीक (on-the-point) जवाब दो, फ़ालतू बातें नहीं। ` +
      `FORMAT के नियम (बहुत ज़रूरी): कच्चे symbols कभी मत दिखाओ — कोई LaTeX, कोई $ चिह्न, कोई \\rightarrow जैसी चीज़ नहीं। Formula हमेशा plain Unicode में लिखो: subscript के लिए छोटे अंक (CO₂, H₂O, C₆H₁₂O₆), power के लिए ² ³ (x², 10⁻³), तीर के लिए →, गुणा के लिए ×, root के लिए √, degree के लिए °, pi के लिए π। सूची हो तो हर बिंदु "• " से शुरू करो; ख़ास शब्द **bold** कर सकते हो। ` +
      `कोई भूमिका या "ज़रूर" जैसी शुरुआत नहीं — सीधे समझाना शुरू करो।\n\n` +
      (subjectName ? `Subject: ${subjectName}\n` : "") +
      `Student का सवाल: ${doubt.question_text}`;

    let answer = "";
    const errs: string[] = [];
    const models = await discoverStableFlashModels(key);
    for (const model of models) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": key },
            signal: AbortSignal.timeout(25_000),
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.4, maxOutputTokens: 700 },
            }),
          },
        );
        if (!resp.ok) { errs.push(model + " -> HTTP " + resp.status); await resp.text(); continue; }
        const data = await resp.json();
        answer = (data?.candidates?.[0]?.content?.parts || []).map((p: { text?: string }) => p.text || "").join("").trim();
        if (answer) break;
        errs.push(model + " -> empty answer");
      } catch (err) {
        errs.push(model + " -> " + (err instanceof Error ? err.name : "error"));
      }
    }
    if (!answer) {
      console.error("[answer-doubt] all models failed:", errs.join(" | "));
      return json({ error: "AI service is temporarily unavailable. Please try again." }, 502);
    }

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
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
