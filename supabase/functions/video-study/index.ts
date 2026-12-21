// video-study — Supabase Edge Function (Deno)
// Video Studio: a teacher pastes a YouTube URL and Gemini WATCHES the video
// directly (fileData part — no transcript scraping), then returns structured
// study material: summary, chapter-wise notes, key points, glossary, MCQs,
// short questions (with answers), long questions (with answer outlines) and
// flashcards. A SECOND Gemini pass then re-derives every MCQ answer — from
// the MCQ TEXT ONLY (question + options, no video — a video re-watch does
// not fit the edge wall-clock) — and any MCQ it disagrees with is flagged
// "doubtful" so the teacher verifies it instead of trusting it blindly
// ("no mistake" rule). If verification cannot run in time, the payload is
// still returned with verify_status "unavailable" — never a total failure.
// TIMING DESIGN (why): the whole request must finish well inside the edge
// wall-clock (~150s). So: ONE video pass only (max 3 attempts across
// models, ~100s each, and a later attempt starts only if enough budget
// remains), then ONE short text-only verify call. A shared deadline
// (~140s from the first Gemini call) caps every attempt.
// Two modes: staff mode (teacher/admin, for the class) and personal mode
// (students, for their own library only — see the gate in the handler).
// Secret needed: GEMINI_API_KEY (same one as ask-tutor / answer-doubt).
// Deploy: through the custom.supabase connector (Management API), never the dashboard editor.

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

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

const YT_RE = /(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|embed\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;

// Overall budget for ALL Gemini work in one request. The edge wall-clock is
// ~150s; staying under ~140s leaves room for auth + the response itself.
const DEADLINE_MS = 140_000;
const VIDEO_ATTEMPT_MS = 100_000; // per-attempt cap for the video pass
const MIN_RETRY_BUDGET_MS = 50_000; // only retry video ingestion with at least this much left
const VERIFY_ATTEMPT_MS = 30_000; // per-attempt cap for the text-only verify

let cachedModels: string[] | null = null;
let cachedAt = 0;
const MODEL_CACHE_TTL_MS = 10 * 60_000;

async function discoverModels(key: string): Promise<string[]> {
  if (cachedModels && Date.now() - cachedAt < MODEL_CACHE_TTL_MS) return cachedModels;
  try {
    const lr = await fetch("https://generativelanguage.googleapis.com/v1beta/models", {
      headers: { "x-goog-api-key": key },
      signal: AbortSignal.timeout(6_000),
    });
    if (lr.ok) {
      const lj = await lr.json();
      const found = (lj.models || [])
        .filter((m: { supportedGenerationMethods?: string[] }) => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map((m: { name?: string }) => (m.name || "").replace("models/", ""))
        .filter((n: string) => n.includes("flash") && !n.includes("image") && !n.includes("tts") && !n.includes("audio") && !n.includes("embedding"))
        // Drop experimental models: on this key they answer HTTP 429
        // (e.g. "gemini-omni-flash-preview" sorted first reverse-alpha and
        // poisoned every video attempt). Stable models only.
        .filter((n: string) => !n.includes("preview") && !n.includes("omni") && !n.includes("exp") && !n.includes("thinking"));
      if (found.length) {
        // Prefer current fast flash models first
        const rank = (n: string) =>
          n.startsWith("gemini-3.5-flash-lite") ? 0 :
          n.startsWith("gemini-3.8-flash") ? 1 :
          n.startsWith("gemini-2.5-flash-lite") ? 2 :
          n.startsWith("gemini-2.5-flash") ? 3 : 4;
        found.sort((a: string, b: string) => (rank(a) - rank(b)) || b.localeCompare(a));
        cachedModels = found.slice(0, 5);
        cachedAt = Date.now();
        return cachedModels;
      }
    }
  } catch (_) { /* fall back to the static list */ }
  return GEMINI_MODELS;
}

function parseJsonLoose(text: string): unknown {
  let t = (text || "").trim();
  t = t.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  const a = t.indexOf("{");
  if (a >= 0) t = t.slice(a);
  let firstErr: unknown = null;
  try { return JSON.parse(t); } catch (e) { firstErr = e; }
  const b = t.lastIndexOf("}");
  if (b > 0) {
    try { return JSON.parse(t.slice(0, b + 1)); } catch (_) { /* try truncation repair */ }
  }
  // Long generations can be CUT OFF mid-JSON by the model, or corrupted
  // mid-stream (one unescaped quote inside a long Hindi string breaks
  // every later token). Salvage the largest valid prefix instead of
  // failing the whole request — the payload normaliser + mcq_shortfall
  // reporting keep a partial result honest.
  const fixed = repairTruncatedJson(t, firstErr);
  if (fixed !== null) return fixed;
  // Nothing salvageable: throw WITH a snippet around the failure point so
  // a screenshot of the error shows what the model actually produced.
  const pos = errPos(firstErr);
  const near = pos > 0 ? t.slice(Math.max(0, pos - 90), pos + 90) : t.slice(0, 180);
  throw new Error("JSON parse failed: " + String(firstErr).slice(0, 120) + " || near: " + near.replace(/\s+/g, " "));
}

function errPos(e: unknown): number {
  const m = /position (\d+)/.exec(String(e));
  return m ? parseInt(m[1], 10) : -1;
}

// Close a JSON text that was truncated or corrupted mid-stream: walk it
// once, note every comma that follows a complete value together with the
// bracket stack open at that point, then try closing the stack at those
// points — the last good point BEFORE the parse-error position first,
// then every point from latest to earliest. (v16 lesson: capping the
// step-back at 80 cuts missed the salvage whenever the corruption sat
// hundreds of commas before the end of a long document.)
function repairTruncatedJson(t: string, firstErr?: unknown): unknown | null {
  const cuts: { end: number; closers: string }[] = [];
  const stack: string[] = [];
  const closersOf = () => stack.slice().reverse().map((s) => (s === "{" ? "}" : "]")).join("");
  let inStr = false, esc = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; continue; }
    if (c === "{" || c === "[") { stack.push(c); continue; }
    if (c === "}" || c === "]") { stack.pop(); continue; }
    if (c === "," && stack.length >= 1) cuts.push({ end: i, closers: closersOf() });
  }
  cuts.push({ end: t.length, closers: closersOf() });
  const tryCut = (k: number): unknown | undefined => {
    try { return JSON.parse(t.slice(0, cuts[k].end) + cuts[k].closers); } catch (_) { return undefined; }
  };
  const pos = firstErr ? errPos(firstErr) : -1;
  if (pos > 0) {
    // latest cut at or before the corruption point — the direct hit
    for (let k = cuts.length - 1; k >= 0; k--) {
      if (cuts[k].end <= pos) { const r = tryCut(k); if (r !== undefined) return r; break; }
    }
  }
  for (let k = cuts.length - 1; k >= 0 && k >= cuts.length - 1000; k--) {
    const r = tryCut(k);
    if (r !== undefined) return r;
  }
  return null;
}

// ONE raw Gemini generateContent call that must return parseable JSON.
// Throws on HTTP error / empty answer / bad JSON — callers decide on retries.
async function callGeminiJson(
  key: string, model: string, parts: Record<string, unknown>[],
  maxTokens: number, timeoutMs: number, temperature: number,
  apiVersion = "v1beta", disableThinking = false,
): Promise<unknown> {
  const send = (withThinkingOff: boolean) => {
    const generationConfig: Record<string, unknown> = {
      temperature, maxOutputTokens: maxTokens, responseMimeType: "application/json",
    };
    if (withThinkingOff && /^gemini-(2\.5|3\.)/.test(model)) {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }
    return fetch(
      `https://generativelanguage.googleapis.com/${apiVersion}/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(Math.max(1000, timeoutMs)),
        body: JSON.stringify({ contents: [{ parts }], generationConfig }),
      },
    );
  };
  let resp = await send(disableThinking);
  if (!resp.ok && resp.status === 400 && disableThinking) {
    const t0 = await resp.text().catch(() => "");
    if (/thinking/i.test(t0)) resp = await send(false);
    else throw new Error(`HTTP 400: ${t0.replace(/\s+/g, " ").trim().slice(0, 180)}`);
  }
  if (!resp.ok) {
    const bodyText = await resp.text().catch(() => "");
    const snippet = bodyText.replace(/\s+/g, " ").trim().slice(0, 180);
    throw new Error(`HTTP ${resp.status}: ${snippet}`);
  }
  const data = await resp.json();
  const text = (data?.candidates?.[0]?.content?.parts || []).map((p: { text?: string }) => p.text || "").join("").trim();
  if (!text) throw new Error("empty");
  return parseJsonLoose(text); // throws on bad JSON
}

// The ONE video pass. Fail-fast rules:
// - Primary part shape ONLY: { fileData: { fileUri } } (no mimeType). The
//   legacy text/html shape never helped and is dropped.
// - Candidates = current models FIRST, per Gemini's own error messages on
//   this (new-user) key — v4 seed: "gemini-3.8-flash", then
//   "gemini-3.5-flash-lite", then legacy "gemini-2.0-flash". (Gemini itself
//   reported 2.0-flash "no longer available" and 2.5-flash/-lite "no longer
//   available to new users", pointing at 3.8-flash / 3.5-flash-lite; the v3
//   walk seeded 2.0-flash first and discovery's ranking never reached
//   3.8-flash, so every attempt died on retired models.) Then the
//   discovered models, then the remaining static GEMINI_MODELS entries
//   discovery did not return — deduped.
// - Round 1 (v1beta): walk the candidates in order, up to 4 attempts — on
//   ANY error the next model is tried (a single down/rate-limited model
//   must not eat the whole budget).
// - Round 2 (v1): if every v1beta attempt failed AND at least 60s of the
//   shared deadline remains, retry the first TWO candidates on the v1
//   endpoint (video ingestion may exist there when v1beta 404s it).
// - Hard cap: 6 attempts TOTAL, each bound by VIDEO_ATTEMPT_MS and the
//   shared deadline; a later attempt starts only if at least
//   MIN_RETRY_BUDGET_MS remains (60s inside the v1 round). Errors are
//   aggregated as "AI error: model -> msg | ..." with v1 attempts
//   labelled "v1:<model>" so the failing route is visible.
async function geminiVideoJson(key: string, models: string[], videoId: string, prompt: string, maxTokens: number, deadline: number) {
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  const part: Record<string, unknown> = { fileData: { fileUri: url } };
  const candidates = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-2.0-flash"];
  for (const m of models) if (!candidates.includes(m)) candidates.push(m);
  for (const m of GEMINI_MODELS) if (!candidates.includes(m)) candidates.push(m);
  const errs: string[] = [];
  let attempts = 0;
  // v10 lesson (24 Oct, live failure of the v9 fix): an in-place retry of
  // an overloaded model is a TRAP — gemini-3.8-flash 503'd, the retry then
  // hung for the full attempt cap and ate the whole deadline, so the
  // healthy lite model never got a turn. Now a 429/503 model is DEFERRED:
  // the next candidate runs immediately, and the overloaded model gets one
  // last chance at the end only if real budget remains. Later attempts
  // also get a shorter cap (80s) so one hang cannot eat the deadline.
  const attemptOnce = async (model: string, apiVersion: string, capMs: number) => {
    attempts++;
    const remaining = deadline - Date.now();
    const cap = attempts === 1 ? capMs : Math.min(80_000, capMs);
    const data = await callGeminiJson(key, model, [part, { text: prompt }], maxTokens, Math.min(cap, remaining), 0.3, apiVersion);
    return { data, model };
  };
  const walk = async (list: { model: string; apiVersion: string; label: string }[], minBudgetMs: number, capMs: number, deferOverloaded: boolean) => {
    const deferred: { model: string; apiVersion: string; label: string }[] = [];
    for (const current of list) {
      if (attempts >= 6) break;
      if (attempts > 0 && deadline - Date.now() < minBudgetMs) break;
      try {
        return await attemptOnce(current.model, current.apiVersion, capMs);
      } catch (e) {
        errs.push(current.label + " -> " + String(e).slice(0, 200));
        if (deferOverloaded && /HTTP (429|503)/.test(String(e))) deferred.push(current);
      }
    }
    for (const current of deferred) {
      if (attempts >= 6) break;
      if (deadline - Date.now() < 55_000) break;
      try {
        return await attemptOnce(current.model, current.apiVersion, capMs);
      } catch (e) {
        errs.push(current.label + " (deferred) -> " + String(e).slice(0, 200));
      }
    }
    return null;
  };
  const beta = await walk(
    candidates.slice(0, 4).map((m) => ({ model: m, apiVersion: "v1beta", label: m })),
    40_000, VIDEO_ATTEMPT_MS, true,
  );
  if (beta) return beta;
  if (deadline - Date.now() >= 50_000) {
    const v1 = await walk(
      candidates.slice(0, 2).map((m) => ({ model: m, apiVersion: "v1", label: "v1:" + m })),
      50_000, 60_000, false,
    );
    if (v1) return v1;
  }
  throw new Error("AI error: " + errs.join(" | "));
}

// Text-only Gemini JSON call (verification pass — NO video is sent).
// Short per-attempt timeout; gives up as soon as the shared deadline is
// nearly exhausted so the main payload is never held hostage by verifying.
// Best-effort caption fetch. Most lesson videos carry (auto) captions; a
// transcript lets us generate from TEXT — much faster and more reliable
// than asking a model to re-watch a long video inside a 140s budget
// (24 Oct: a long lesson + 50 MCQs timed out on every video attempt).
// Returns "" when no captions are reachable; the video route then runs.
async function fetchYouTubeTranscript(videoId: string): Promise<string> {
  const toText = async (baseUrl: string): Promise<string> => {
    try {
      const tRes = await fetch(baseUrl + "&fmt=json3", { signal: AbortSignal.timeout(12_000) });
      if (!tRes.ok) return "";
      const tj = (await tRes.json()) as { events?: { segs?: { utf8?: string }[] }[] };
      const parts: string[] = [];
      for (const ev of tj.events || []) for (const s of ev.segs || []) if (s.utf8) parts.push(s.utf8);
      return parts.join(" ").replace(/\s+/g, " ").trim().slice(0, 120_000);
    } catch { return ""; }
  };
  const pickText = async (tracks: { baseUrl: string; languageCode: string }[]): Promise<string> => {
    if (!Array.isArray(tracks) || !tracks.length) return "";
    const pick = tracks.find((t) => t.languageCode === "hi") || tracks.find((t) => t.languageCode === "en") || tracks[0];
    return pick ? toText(pick.baseUrl) : "";
  };
  // Route 1: the Innertube ANDROID player API — the door yt-dlp and the
  // transcript tools use. The plain watch page is bot-blocked (HTTP 429)
  // from datacenter IPs, which is why the v14 watch-page fetch came back
  // empty on this 47-minute lesson and the slow video route had to run.
  const playerKey = Deno.env.get("YOUTUBE_TRANSCRIPT_PLAYER_KEY");
  try {
    if (!playerKey) throw new Error("Player API not configured; using transcript fallbacks");
    const pRes = await fetch(`https://www.youtube.com/youtubei/v1/player?key=${encodeURIComponent(playerKey)}&prettyPrint=false`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip" },
      body: JSON.stringify({
        context: { client: { clientName: "ANDROID", clientVersion: "19.09.37", androidSdkVersion: 30, hl: "en", gl: "IN" } },
        videoId,
        playbackContext: { contentPlaybackContext: { vis: 0, splay: false, lactMilliseconds: "-1", signatureTimestamp: 20000 } },
        racyCheckOk: true,
        contentCheckOk: true,
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (pRes.ok) {
      const pj = (await pRes.json()) as { captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: { baseUrl: string; languageCode: string }[] } } };
      const text = await pickText(pj.captions?.playerCaptionsTracklistRenderer?.captionTracks || []);
      if (text) return text;
    }
  } catch { /* fall through to the watch page */ }
  // Route 2: watch-page scrape (backup; works from residential IPs).
  try {
    const pageRes = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9,hi;q=0.8",
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (!pageRes.ok) return "";
    const html = await pageRes.text();
    const m = html.match(/"captionTracks":(\[.*?\])\s*,\s*"audioTracks"/) || html.match(/"captionTracks":(\[.*?\])/);
    if (!m) return "";
    return await pickText(JSON.parse(m[1]));
  } catch {
    return "";
  }
}

async function geminiTextJson(key: string, models: string[], prompt: string, maxTokens: number, deadline: number, capMs: number = VERIFY_ATTEMPT_MS) {
  const errs: string[] = [];
  for (const model of models.slice(0, 3)) {
    const remaining = deadline - Date.now();
    if (remaining < 5000) break;
    try {
      const data = await callGeminiJson(key, model, [{ text: prompt }], maxTokens, Math.min(capMs, remaining), 0.2, "v1beta", true);
      return { data, model };
    } catch (e) {
      errs.push(model + " -> " + String(e).slice(0, 200));
    }
  }
  throw new Error("AI error: " + errs.join(" | "));
}

const LANG_RULES: Record<string, string> = {
  hindi:
    "LANGUAGE: Write ALL content in easy Hindi (Devanagari script), the way a Bihar board teacher explains in class. " +
    "In every MCQ, write the question in Hindi and EVERY option as 'हिंदी text (English meaning)'. Explanations in Hindi. " +
    "Keep scientific/technical terms in English where that is natural (e.g. Refraction, Lens).",
  english:
    "LANGUAGE: Write ALL content in clear, simple English. MCQ questions, options and explanations in English only.",
  bilingual:
    "LANGUAGE: Bilingual output. Notes and explanations mainly in Hindi (Devanagari) with the English term in brackets for hard words. " +
    "Every MCQ question in Hindi followed by its English translation in brackets, and EVERY option as 'हिंदी text (English meaning)'. " +
    "Short/long questions in Hindi with English in brackets. Glossary meanings in Hindi + English.",
};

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
    const personal = body.personal === true;

    // Parallel pre-flight: role + active 24h test guard in ONE round-trip.
    const admin = getAdminClient();
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const [{ data: prof }, { data: live }] = await Promise.all([
      admin.from("profiles").select("role").eq("id", userData.user.id).maybeSingle(),
      admin.from("test_attempts").select("id")
        .eq("student_id", userData.user.id).eq("status", "in_progress")
        .gte("started_at", since).limit(1),
    ]);
    if (!prof) return json({ error: "profile not found" }, 403);
    const staff = prof.role === "admin" || prof.role === "teacher";
    if (!staff && !(personal && prof.role === "student")) {
      return json({ error: "staff only — Video Studio is for teachers" }, 403);
    }
    if (prof.role === "student" && live && live.length) {
      return json({ error: "Test ke dauran AI madad band hai — pehle test submit karo, phir puchho." }, 403);
    }
    if (personal && !staff) {
      const PERSONAL_DAILY_LIMIT = 5;
      const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
      const { count } = await userClient.from("studio_generations")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userData.user.id)
        .gte("created_at", dayStart.toISOString());
      if (typeof count === "number" && count >= PERSONAL_DAILY_LIMIT) {
        return json({ error: `Daily limit reached — you can create ${PERSONAL_DAILY_LIMIT} personal study packs per day. Please try again tomorrow.` }, 429);
      }
    }
    const ytUrl = String(body.youtube_url || "").trim().slice(0, 500);
    const m = ytUrl.match(YT_RE);
    if (!m) return json({ error: "Please paste a valid YouTube video link" }, 400);
    const videoId = m[1];
    const classLabel = String(body.class_label || "").trim().slice(0, 120);
    const subject = String(body.subject || "").trim().slice(0, 120);
    const chapter = String(body.chapter || "").trim().slice(0, 120);
    const lang = ["hindi", "english", "bilingual"].includes(body.language_mode) ? body.language_mode : "bilingual";
    const mcqCount = [10, 15, 25, 50].includes(+body.mcq_count) ? +body.mcq_count : 15;
    const difficulty = ["easy", "medium", "hard", "mixed"].includes(body.difficulty) ? body.difficulty : "mixed";

    const key = Deno.env.get("GEMINI_API_KEY");
    if (!key) return json({ error: "AI key not configured" }, 500);
    const limit = await admin.rpc("ta_consume_ai_quota", { p_actor: userData.user.id, p_feature: "video-study" });
    if (limit.error) return json({ error: "AI usage check is unavailable" }, 503);
    if (!limit.data) return json({ error: "Daily AI limit reached. Please try again tomorrow." }, 429);
    const key2 = Deno.env.get("GEMINI_API_KEY_2") || Deno.env.get("GEMINI_API_KEY_02") || "";

    // Run model discovery + YouTube transcript fetch in parallel!
    const [models, transcript] = await Promise.all([
      discoverModels(key),
      fetchYouTubeTranscript(videoId),
    ]);
    // Shared deadline for the video pass + verify pass (see header note).
    const deadline = Date.now() + DEADLINE_MS;

    const ctx = [classLabel && `Class: ${classLabel}`, subject && `Subject: ${subject}`, chapter && `Chapter/Topic: ${chapter}`]
      .filter(Boolean).join(" • ");
    const diffRule = difficulty === "mixed"
      ? "Mix easy, medium and hard MCQs (roughly 40% easy, 40% medium, 20% hard) and tag each MCQ's own difficulty."
      : `Make all MCQs ${difficulty} level and tag each MCQ's difficulty as '${difficulty}'.`;

    const buildPrompt = (source: "video" | "transcript", withMcqs: boolean, transcriptText: string) => {
      const intro = source === "video"
        ? `Watch this YouTube lesson video carefully and prepare complete study material from it.\n\n`
        : `You are given the full spoken TRANSCRIPT of a YouTube lesson video (at the end of this prompt). Prepare complete study material from it.\n\n`;
      const mcqRule = withMcqs
        ? `2. Make EXACTLY ${mcqCount} MCQs. Every MCQ has exactly 4 options (keys A, B, C, D), exactly ONE correct answer, and a 1-2 line explanation of why that answer is right.\n`
        : `2. Do NOT create MCQs in this call — return "mcqs" as an EMPTY array []. MCQs are generated in a separate call.\n`;
      const counts = withMcqs
        ? `Counts: mcqs EXACTLY ${mcqCount}; short_questions 6-10; long_questions 3-5; flashcards 10-15; glossary 8-12; notes 3-8 sections.`
        : `Counts: mcqs 0 (empty array); short_questions 6-10; long_questions 3-5; flashcards 10-15; glossary 8-12; notes 3-8 sections.`;
      return `You are an expert school teacher and question-paper setter for Indian board exams (BSEB/CBSE pattern). ` +
        intro +
        (ctx ? `Context given by ${personal ? "the student" : "the teacher"}: ${ctx}\n` : "") +
        `${LANG_RULES[lang]}\n` +
        `DIFFICULTY: ${diffRule}\n\n` +
        `STRICT RULES:\n` +
        `1. Use ONLY what is actually taught in the video. Never invent facts, formulas, dates or examples that are not in the video.\n` +
        mcqRule +
        `3. MCQs must cover the whole video, not just the start. Wrong options must be plausible, not silly.\n` +
        `4. Notes must follow the video's own order: split it into its natural chapters/sections with point-wise notes.\n` +
        `5. Short questions must include their correct answers. Long questions must include a model-answer outline (main points only).\n\n` +
        `Return ONLY a JSON object with EXACTLY this shape (no markdown, no extra text):\n` +
        `{\n` +
        ` "video_title": "the video's actual title",\n` +
        ` "summary": "4-6 line summary of the whole lesson",\n` +
        ` "key_points": ["6-10 most important takeaways"],\n` +
        ` "notes": [{"title": "section title", "points": ["point-wise notes"]}],\n` +
        ` "glossary": [{"term": "important term", "meaning": "simple meaning"}],\n` +
        ` "mcqs": [{"question": "...", "options": [{"key": "A", "text": "..."}, {"key": "B", "text": "..."}, {"key": "C", "text": "..."}, {"key": "D", "text": "..."}], "answer": "A", "explanation": "...", "difficulty": "easy|medium|hard"}],\n` +
        ` "short_questions": [{"question": "...", "answer": "..."}],\n` +
        ` "long_questions": [{"question": "...", "outline": ["main point 1", "main point 2"]}],\n` +
        ` "flashcards": [{"front": "question or term", "back": "answer or meaning"}]\n` +
        `}\n` +
        counts +
        (source === "transcript" ? `\n\nTRANSCRIPT:\n${transcriptText}` : "");
    };

    // Route order (v125): when captions exist, run Study Material AND MCQs
    // IN PARALLEL (cuts transcript generation time ~40-50%)!
    let main: { data: unknown; model: string } | null = null;
    let keyUsed = key;
    let routeUsed = "video";
    if (transcript.length >= 500) {
      try {
        const tryText = async (prompt: string, maxTokens: number) => {
          try {
            const r = await geminiTextJson(key, models, prompt, maxTokens, deadline, 75_000);
            keyUsed = key;
            return r;
          } catch (e) {
            if (!key2 || deadline - Date.now() < 40_000) throw e;
            const r = await geminiTextJson(key2, models, prompt, maxTokens, deadline, 75_000);
            keyUsed = key2;
            return r;
          }
        };
        const matPromise = tryText(buildPrompt("transcript", false, transcript), 16384);
        const mcqPromise = mcqCount > 0
          ? tryText(
              buildPrompt("transcript", true, transcript) +
                `\n\nFOR THIS CALL: fill ONLY the "mcqs" array (exactly ${mcqCount} MCQs as specified). Return every other field EMPTY (empty string or empty array).`,
              32768,
            ).catch(() => null)
          : Promise.resolve(null);

        const [mat, mc] = await Promise.all([matPromise, mcqPromise]);
        const merged = (mat.data || {}) as Record<string, unknown>;
        let usedModel = mat.model;
        let mergedMcqs: unknown = [];
        if (mc) {
          const only = ((mc.data || {}) as Record<string, unknown>).mcqs;
          if (Array.isArray(only) && only.length) { mergedMcqs = only; usedModel = mc.model; }
        }
        main = { data: { ...merged, mcqs: mergedMcqs }, model: usedModel };
        routeUsed = "transcript";
      } catch { main = null; }
    }
    if (!main) {
      const videoPrompt = buildPrompt("video", true, "");
      try {
        main = await geminiVideoJson(key, models, videoId, videoPrompt, 32768, deadline);
        keyUsed = key;
      } catch (e) {
        console.error("[video-study] primary video pass failed, transcript_chars=", transcript.length, e);
        if (!key2 || deadline - Date.now() < 45_000) throw e;
        try {
          main = await geminiVideoJson(key2, models, videoId, videoPrompt, 32768, deadline);
          keyUsed = key2;
        } catch (e2) {
          console.error("[video-study] backup key video pass failed, transcript_chars=", transcript.length, e2);
          throw e2;
        }
      }
      routeUsed = "video";
    }
    const p = (main.data || {}) as Record<string, unknown>;

    // ---- Normalise the payload (never trust the model's shape blindly) ----
    const strArr = (v: unknown): string[] => Array.isArray(v) ? v.map(x => String(x ?? "").trim()).filter(Boolean) : [];
    type RawMcq = { question?: unknown; options?: { key?: unknown; text?: unknown }[]; answer?: unknown; explanation?: unknown; difficulty?: unknown };
    const mcqs = (Array.isArray(p.mcqs) ? p.mcqs : []).map((raw) => {
      const r = raw as RawMcq;
      const opts = (Array.isArray(r.options) ? r.options : []).slice(0, 4).map((o, i) => ({
        key: "ABCD"[i], text: String(o?.text ?? "").trim(),
      }));
      while (opts.length < 4) opts.push({ key: "ABCD"[opts.length], text: "" });
      let ans = String(r.answer ?? "").trim().toUpperCase().replace(/[^A-D]/g, "");
      if (!"ABCD".includes(ans) || ans.length !== 1) ans = "A";
      const d = String(r.difficulty ?? "").toLowerCase();
      return {
        question: String(r.question ?? "").trim(),
        options: opts,
        answer: ans,
        explanation: String(r.explanation ?? "").trim(),
        difficulty: ["easy", "medium", "hard"].includes(d) ? d : (difficulty === "mixed" ? "medium" : difficulty),
        verified: false, doubtful: false, verify_answer: null as string | null,
      };
    }).filter(q => q.question && q.options.every(o => o.text)).slice(0, mcqCount);

    const payload: Record<string, unknown> = {
      video_title: String(p.video_title ?? "").trim() || "YouTube Video",
      summary: String(p.summary ?? "").trim(),
      key_points: strArr(p.key_points),
      notes: (Array.isArray(p.notes) ? p.notes : []).map((n) => {
        const nn = n as { title?: unknown; points?: unknown };
        return { title: String(nn.title ?? "").trim(), points: strArr(nn.points) };
      }).filter(n => n.title || n.points.length),
      glossary: (Array.isArray(p.glossary) ? p.glossary : []).map((g) => {
        const gg = g as { term?: unknown; meaning?: unknown };
        return { term: String(gg.term ?? "").trim(), meaning: String(gg.meaning ?? "").trim() };
      }).filter(g => g.term),
      mcqs,
      mcq_shortfall: mcqs.length < mcqCount ? mcqCount - mcqs.length : 0,
      short_questions: (Array.isArray(p.short_questions) ? p.short_questions : []).map((q) => {
        const qq = q as { question?: unknown; answer?: unknown };
        return { question: String(qq.question ?? "").trim(), answer: String(qq.answer ?? "").trim() };
      }).filter(q => q.question),
      long_questions: (Array.isArray(p.long_questions) ? p.long_questions : []).map((q) => {
        const qq = q as { question?: unknown; outline?: unknown };
        return { question: String(qq.question ?? "").trim(), outline: strArr(qq.outline) };
      }).filter(q => q.question),
      flashcards: (Array.isArray(p.flashcards) ? p.flashcards : []).map((f) => {
        const ff = f as { front?: unknown; back?: unknown };
        return { front: String(ff.front ?? "").trim(), back: String(ff.back ?? "").trim() };
      }).filter(f => f.front && f.back),
      model: main.model,
      source_route: routeUsed,
      personal,
      verify_status: "pending",
    };

    // ---- Second pass: independent MCQ answer verification (TEXT ONLY) ----
    // The MCQs go back to Gemini as plain text — no video is re-watched, so
    // this costs seconds, not another full ingestion. The claimed answer is
    // shown only so the checker can be compared against it afterwards; the
    // checker is told to derive its own answer first and not to trust it.
    // Any failure here (timeout, bad JSON, no budget left) marks the payload
    // verify_status "unavailable" — the material is still returned honestly.
    if (mcqs.length) {
      const list = mcqs.map((q, i) =>
        `${i + 1}. ${q.question}\n` + q.options.map(o => `   ${o.key}) ${o.text}`).join("\n") +
        `\n   (answer claimed by the question-setter: ${q.answer} — do NOT trust this, derive your own)`).join("\n\n");
      const verifyPrompt =
        `You are a strict examiner. Below are MCQs taken from a school lesson, given as TEXT ONLY. ` +
        `Answer each one INDEPENDENTLY from the question and options themselves, using your subject knowledge. ` +
        `Ignore the claimed answer while solving — derive each answer yourself first.\n\n${list}\n\n` +
        `Return ONLY JSON: {"checks": [{"n": 1, "answer": "A", "confident": true}, ...]} — one entry per question, ` +
        `"answer" = the option letter YOU find correct, "confident" = true only if you are sure of it.`;
      try {
        if (deadline - Date.now() < 8000) throw new Error("no time budget left for verification");
        const verifyModels = [main.model, "gemini-3.8-flash", "gemini-3.5-flash-lite", ...models].filter((m, i, a) => m && a.indexOf(m) === i);
        let v: { data: unknown; model: string };
        try {
          v = await geminiTextJson(keyUsed, verifyModels, verifyPrompt, 8192, deadline);
        } catch (ve) {
          const otherKey = keyUsed === key ? key2 : key;
          if (!otherKey) throw ve;
          v = await geminiTextJson(otherKey, verifyModels, verifyPrompt, 8192, deadline);
        }
        const checks = ((v.data as { checks?: unknown[] })?.checks || []) as { n?: unknown; answer?: unknown; confident?: unknown }[];
        const byN = new Map<number, { answer: string; confident: boolean }>();
        checks.forEach(c => {
          const a = String(c.answer ?? "").trim().toUpperCase().replace(/[^A-D]/g, "");
          const n = +(c.n || 0);
          if (n >= 1 && "ABCD".includes(a) && a.length === 1) {
            byN.set(n, { answer: a, confident: c.confident === true });
          }
        });
        mcqs.forEach((q, i) => {
          const c = byN.get(i + 1);
          if (!c) { q.verified = false; q.doubtful = false; return; }
          if (c.answer === q.answer && c.confident) { q.verified = true; q.doubtful = false; }
          else { q.verified = false; q.doubtful = true; q.verify_answer = c.answer; }
        });
        payload.verify_status = "done";
      } catch (_) {
        payload.verify_status = "unavailable"; // MCQs stay unverified — the UI says so honestly
      }
    }

    return json({ payload });
  } catch (e) {
    console.error("[video-study] error:", e);
    const msg = e instanceof Error && e.message.startsWith("AI error:") ? "AI service is temporarily unavailable. Please try again." : "Internal server error";
    return json({ error: msg }, 500);
  }
});
