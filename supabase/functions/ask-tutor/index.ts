// ask-tutor — Supabase Edge Function (Deno)
// The in-app AI Tutor chat: any signed-in user asks a study question,
// Gemini answers in easy Hindi like a patient teacher. Stateless —
// the app sends the last few chat turns as context.
// Optional photo: the body may carry `image: { data: <base64>, mimeType }`
// (a compressed photo of the question, clicked/uploaded in the app).
// The photo is sent to Gemini as an inline image part, in memory only —
// it is NEVER stored in any bucket or table (user's explicit rule).
// Secret needed: GEMINI_API_KEY (same one as answer-doubt).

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
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader) return json({ error: "login required" }, 401);
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) return json({ error: "login required" }, 401);

    const { question, subject, history, image } = await req.json();
    // Optional photo of the question (base64, already compressed in the
    // browser). Processed in memory only — never stored anywhere.
    const imgData = image && typeof image.data === "string" ? image.data : "";
    if (imgData.length > 8_000_000) return json({ error: "image too large" }, 400);
    const hasImage = imgData.length > 100;
    const imgMime = hasImage && ["image/jpeg", "image/png", "image/webp"].includes(String(image.mimeType || ""))
      ? String(image.mimeType) : "image/jpeg";
    let q = String(question || "").trim().slice(0, 2000);
    if (!q && hasImage) q = "Is photo me diye gaye sawaal ko samjhao aur uska jawab batao.";
    if (!q) return json({ error: "question required" }, 400);

    // v119: test chalte hue AI Tutor band (cheating rokna). Student ka
    // in_progress attempt pichhle 24 ghante me shuru hua ho to jawab nahi.
    // Staff par ye rok nahi hai. Purana saved attempt (24h se purana) par
    // tutor khula rahega taaki padhai na ruke.
    const usage0 = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data: prof } = await usage0.from("profiles").select("role").eq("id", userData.user.id).maybeSingle();
    if (prof?.role === "student") {
      const since = new Date(Date.now() - 24 * 3600_000).toISOString();
      const { data: live } = await usage0.from("test_attempts").select("id")
        .eq("student_id", userData.user.id).eq("status", "in_progress")
        .gte("started_at", since).limit(1);
      if (live && live.length) {
        return json({ error: "Test ke dauran AI Tutor band hai — pehle test submit karo, phir puchho." }, 403);
      }
    }

    const key = Deno.env.get("GEMINI_API_KEY");
    if (!key) return json({ error: "AI key not configured" }, 500);
    const usage = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const limit = await usage.rpc("ta_consume_ai_quota", { p_actor: userData.user.id, p_feature: "ask-tutor" });
    if (limit.error) return json({ error: "AI usage check is unavailable" }, 503);
    if (!limit.data) return json({ error: "Daily AI limit reached. Please try again tomorrow." }, 429);

    const hist = Array.isArray(history)
      ? history.slice(-6).map((h: { role?: string; text?: string }) =>
          `${h.role === "ai" ? "Tutor" : "Student"}: ${String(h.text || "").slice(0, 500)}`).join("\n")
      : "";

    const prompt =
      `तुम Target Academy Coaching Centre (Bihar) के AI Tutor हो — एक धैर्यवान और प्यारे शिक्षक। ` +
      `Student पढ़ाई का सवाल पूछ रहा है। जवाब आसान हिंदी (Devanagari script) में दो, बिल्कुल class में समझाने जैसे। ` +
      `अगर सवाल कोई गणित/विज्ञान की problem है तो step-by-step हल करो; concept है तो उदाहरण देकर समझाओ। ` +
      `सबसे पहले सवाल का सीधा और सटीक (on-the-point) जवाब दो — फिर ज़रूरत हो तो steps या उदाहरण से समझाओ। जवाब की लंबाई सवाल के हिसाब से रखो: आसान सवाल का जवाब 1–4 वाक्यों में, कठिन सवाल का चरणबद्ध; शब्द पूरे करने के लिए जवाब लंबा बिल्कुल मत करो। विद्यार्थी की कक्षा पता हो तो भाषा उसी स्तर की रखो (छोटी कक्षा = बहुत आसान भाषा)। फ़ालतू बातें, लंबी भूमिका और अंत में बड़ा उपदेश बिल्कुल नहीं; हौसले की line चाहिए तो बस एक छोटी-सी। ` +
      `FORMAT के नियम (बहुत ज़रूरी): कच्चे symbols कभी मत दिखाओ — कोई LaTeX, कोई $ चिह्न, कोई \\rightarrow जैसी चीज़ नहीं। Formula हमेशा plain Unicode में लिखो: subscript के लिए छोटे अंक (CO₂, H₂O, C₆H₁₂O₆), power के लिए ² ³ (x², 10⁻³), तीर के लिए →, गुणा के लिए ×, root के लिए √, degree के लिए °, pi के लिए π। समीकरण (equation) अपनी अलग line में लिखो। छोटे paragraphs रखो; सूची हो तो हर बिंदु "• " से शुरू करो; ख़ास शब्द **bold** कर सकते हो। ` +
      `सीधे समझाना शुरू करो, कोई लंबी भूमिका नहीं।\n\n` +
      (subject ? `Subject: ${String(subject).slice(0, 80)}\n` : "") +
      (hist ? `अब तक की बातचीत:\n${hist}\n\n` : "") +
      (hasImage ? `Student ने अपने सवाल की photo भी साथ भेजी है — photo में दिख रहे सवाल/समस्या को ध्यान से पढ़कर उसी का जवाब दो।\n` : "") +
      `Student का नया सवाल: ${q}`;

    // No photo → exactly the same single text part as before (unchanged
    // behaviour). With a photo → text part + inline image part.
    const parts: Record<string, unknown>[] = [{ text: prompt }];
    if (hasImage) parts.push({ inlineData: { mimeType: imgMime, data: imgData } });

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
              contents: [{ parts }],
              generationConfig: { temperature: 0.4, maxOutputTokens: 900 },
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
      console.error("[ask-tutor] all models failed:", errs.join(" | "));
      return json({ error: "AI service is temporarily unavailable. Please try again." }, 502);
    }
    return json({ answer });
  } catch (e) {
    console.error("[ask-tutor] error:", e);
    return json({ error: "Internal server error" }, 500);
  }
});
