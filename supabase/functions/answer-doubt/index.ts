// answer-doubt — Supabase Edge Function (Deno)
// Called by the app right after a student posts a doubt.
// Reads the doubt with the CALLER's JWT (RLS decides access),
// asks Gemini for a simple Hindi explanation, and saves it into
// doubts.ai_answer using the service-role key (auto-provided).
// Secret needed: GEMINI_API_KEY (set in Edge Functions secrets).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const GEMINI_MODELS = ["gemini-3.8-flash", "gemini-2.5-flash", "gemini-2.0-flash"];
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { doubt_id } = await req.json();
    if (!doubt_id) return json({ error: "doubt_id required" }, 400);

    const authHeader = req.headers.get("Authorization") || "";
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) return json({ error: "login required" }, 401);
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
    // Discover which models this API key can actually use right now, so a
    // retired model name never breaks the feature again.
    let models = GEMINI_MODELS;
    try {
      const lr = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}`);
      if (lr.ok) {
        const lj = await lr.json();
        const found = (lj.models || [])
          .filter((m: { supportedGenerationMethods?: string[] }) => (m.supportedGenerationMethods || []).includes("generateContent"))
          .map((m: { name?: string }) => (m.name || "").replace("models/", ""))
          .filter((n: string) => n.includes("flash") && !n.includes("image") && !n.includes("tts") && !n.includes("audio") && !n.includes("embedding"))
          .sort().reverse();
        if (found.length) models = found.slice(0, 5);
      }
    } catch (_) { /* fall back to the static list */ }
    for (const model of models) {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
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
    }
    if (!answer) return json({ error: "AI error: " + errs.join(" | ") }, 502);

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { error: upErr } = await admin
      .from("doubts")
      .update({ ai_answer: answer, ai_answered_at: new Date().toISOString() })
      .eq("id", doubt_id);
    if (upErr) return json({ error: upErr.message }, 500);
    return json({ ai_answer: answer });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
