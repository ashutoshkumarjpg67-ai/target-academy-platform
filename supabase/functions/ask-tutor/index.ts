// ask-tutor — Supabase Edge Function (Deno)
// v125 AI Turbo Engine:
// - Live SSE token streaming when client sends { stream: true } (~1-2s TTFT)
//   with full backward-compatible JSON { answer } for non-streaming clients.
// - Lite-first fast model order + module-cached lastGoodModel (no cold-start
//   GET /v1beta/models round-trip on the hot path; discovery is fallback only).
// - Disables hidden thinking tokens (thinkingBudget: 0) for instant Q&A.
// - Parallel DB pre-flight (profiles + active test guard in 1 round-trip),
//   reused admin client, and 24h CORS preflight caching (Max-Age: 86400).
// - Optional photo (inline base64) is processed in memory only — never stored.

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
        // Prefer lite models first for lowest TTFT, then standard flash newest-first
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
  const cfg: Record<string, unknown> = { temperature: 0.4, maxOutputTokens: 900 };
  if (allowThinkingOff && /^gemini-(2\.5|3\.)/.test(model)) {
    cfg.thinkingConfig = { thinkingBudget: 0 };
  }
  return cfg;
}

function extractTextFromCandidate(obj: unknown): string {
  const c = (obj as { candidates?: { content?: { parts?: { text?: string }[] } }[] })?.candidates?.[0];
  return (c?.content?.parts || []).map((p) => p.text || "").join("");
}

function fastModelOrder(): string[] {
  const list = lastGoodModel ? [lastGoodModel, ...FAST_MODELS] : [...FAST_MODELS];
  return [...new Set(list)];
}

async function callGeminiOnce(
  key: string,
  model: string,
  parts: Record<string, unknown>[],
  timeoutMs: number,
  streaming: boolean,
): Promise<{ resp: Response; ok: boolean; status: number; errText: string }> {
  const ep = streaming ? ":streamGenerateContent?alt=sse" : ":generateContent";
  const attempt = async (withThinkingOff: boolean) =>
    fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}${ep}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: buildGenConfig(model, withThinkingOff),
      }),
    });

  let resp = await attempt(true);
  if (!resp.ok && resp.status === 400) {
    const txt = await resp.text().catch(() => "");
    if (/thinking/i.test(txt)) {
      resp = await attempt(false);
    } else {
      return { resp, ok: false, status: 400, errText: txt.slice(0, 120) };
    }
  }
  if (!resp.ok) {
    const txt = await resp.text().catch(() => "");
    return { resp, ok: false, status: resp.status, errText: txt.slice(0, 120) };
  }
  return { resp, ok: true, status: resp.status, errText: "" };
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

    const { question, subject, history, image, stream } = body as {
      question?: unknown;
      subject?: unknown;
      history?: unknown;
      image?: { data?: unknown; mimeType?: unknown };
      stream?: unknown;
    };
    const wantStream = stream === true;

    const imgData = image && typeof image.data === "string" ? image.data : "";
    if (imgData.length > 8_000_000) return json({ error: "image too large" }, 400);
    const hasImage = imgData.length > 100;
    const imgMime = hasImage && ["image/jpeg", "image/png", "image/webp"].includes(String(image?.mimeType || ""))
      ? String(image?.mimeType) : "image/jpeg";
    let q = String(question || "").trim().slice(0, 2000);
    if (!q && hasImage) q = "Is photo me diye gaye sawaal ko samjhao aur uska jawab batao.";
    if (!q) return json({ error: "question required" }, 400);

    // Parallel pre-flight: fetch role + check 24h in_progress attempt in ONE round-trip.
    const admin = getAdminClient();
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const [{ data: prof }, { data: live }] = await Promise.all([
      admin.from("profiles").select("role").eq("id", userData.user.id).maybeSingle(),
      admin.from("test_attempts").select("id")
        .eq("student_id", userData.user.id).eq("status", "in_progress")
        .gte("started_at", since).limit(1),
    ]);
    if (prof?.role === "student" && live && live.length) {
      return json({ error: "Test ke dauran AI Tutor band hai — pehle test submit karo, phir puchho." }, 403);
    }

    const key = Deno.env.get("GEMINI_API_KEY");
    if (!key) return json({ error: "AI key not configured" }, 500);
    const key2 = Deno.env.get("GEMINI_API_KEY_2") || Deno.env.get("GEMINI_API_KEY_02") || "";

    const limit = await admin.rpc("ta_consume_ai_quota", { p_actor: userData.user.id, p_feature: "ask-tutor" });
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

    const parts: Record<string, unknown>[] = [{ text: prompt }];
    if (hasImage) parts.push({ inlineData: { mimeType: imgMime, data: imgData } });

    const perModelTimeout = hasImage ? 18_000 : 12_000;
    const keysToTry = key2 ? [key, key2] : [key];
    const errs: string[] = [];

    // ---- Streaming mode (SSE) ----
    if (wantStream) {
      const encoder = new TextEncoder();
      const decoder = new TextDecoder();

      const tryOpenStream = async (apiKey: string, modelList: string[]) => {
        for (const model of modelList) {
          try {
            const { resp, ok, status } = await callGeminiOnce(apiKey, model, parts, perModelTimeout, true);
            if (!ok || !resp.body) { errs.push(`${model} -> HTTP ${status}`); continue; }
            return { reader: resp.body.getReader(), model };
          } catch (err) {
            errs.push(`${model} -> ${err instanceof Error ? err.name : "error"}`);
          }
        }
        return null;
      };

      let opened: { reader: ReadableStreamDefaultReader<Uint8Array>; model: string } | null = null;
      for (const apiKey of keysToTry) {
        opened = await tryOpenStream(apiKey, fastModelOrder());
        if (opened) break;
      }
      if (!opened) {
        const discovered = await discoverStableFlashModels(key);
        const extra = discovered.filter((m) => !FAST_MODELS.includes(m));
        if (extra.length) opened = await tryOpenStream(key, extra);
      }
      if (!opened) {
        console.error("[ask-tutor] stream failed:", errs.join(" | "));
        return json({ error: "AI service is temporarily unavailable. Please try again." }, 502);
      }

      const { reader, model } = opened;
      lastGoodModel = model;
      const sseStream = new ReadableStream<Uint8Array>({
        async start(controller) {
          let buf = "";
          let sentAny = false;
          const sendEvent = (obj: Record<string, unknown>) => {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
          };
          const flushLines = () => {
            let nl = buf.indexOf("\n");
            while (nl !== -1) {
              const line = buf.slice(0, nl).trim();
              buf = buf.slice(nl + 1);
              if (line.startsWith("data:")) {
                const payload = line.slice(5).trim();
                if (payload && payload !== "[DONE]") {
                  try {
                    const text = extractTextFromCandidate(JSON.parse(payload));
                    if (text) { sentAny = true; sendEvent({ t: text }); }
                  } catch (_) { /* ignore malformed chunk */ }
                }
              }
              nl = buf.indexOf("\n");
            }
          };
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buf += decoder.decode(value, { stream: true });
              flushLines();
            }
            buf += decoder.decode();
            if (buf.trim()) { buf += "\n"; flushLines(); }
            sendEvent({ done: true, model, empty: !sentAny });
          } catch (err) {
            console.error("[ask-tutor] stream read error:", err);
            sendEvent({ error: "Stream interrupted", done: true });
          } finally {
            try { reader.releaseLock(); } catch (_) {}
            controller.close();
          }
        },
        cancel() {
          try { reader.cancel(); } catch (_) {}
        },
      });

      return new Response(sseStream, {
        status: 200,
        headers: {
          ...cors,
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
        },
      });
    }

    // ---- Non-streaming JSON mode (backward compatible) ----
    const tryNonStream = async (apiKey: string, modelList: string[]) => {
      for (const model of modelList) {
        try {
          const { resp, ok, status } = await callGeminiOnce(apiKey, model, parts, perModelTimeout, false);
          if (!ok) { errs.push(`${model} -> HTTP ${status}`); continue; }
          const data = await resp.json();
          const ans = extractTextFromCandidate(data).trim();
          if (ans) { lastGoodModel = model; return ans; }
          errs.push(`${model} -> empty answer`);
        } catch (err) {
          errs.push(`${model} -> ${err instanceof Error ? err.name : "error"}`);
        }
      }
      return "";
    };

    let answer = "";
    for (const apiKey of keysToTry) {
      answer = await tryNonStream(apiKey, fastModelOrder());
      if (answer) break;
    }
    if (!answer) {
      const discovered = await discoverStableFlashModels(key);
      const extra = discovered.filter((m) => !FAST_MODELS.includes(m));
      if (extra.length) answer = await tryNonStream(key, extra);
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
