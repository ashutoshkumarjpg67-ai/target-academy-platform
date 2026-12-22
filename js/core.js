/* Target Academy — Core Pure Helpers & Domain Utilities (Stage 3 modularisation).
   Zero DOM / global state dependencies — directly unit-testable in Node.js. */

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function istToday(nowMs = Date.now()) {
  return new Date(nowMs + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

export function safeLink(u) {
  const s = String(u == null ? "" : u).trim();
  return /^https?:\/\/[^\s]+$/i.test(s) ? s : "";
}

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/* v126: period hamesha ek bandhe format "Dec 2026" me — "December 2026",
   "Dec-2026", "Dec2026", "12/2026" sab ek hi period mane jayenge, warna
   duplicate-month rok fail hoti thi. Samajh na aaye to null. */
export function normalizePeriod(per) {
  const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const FULL = {january:0,february:1,march:2,april:3,may:4,june:5,july:6,august:7,september:8,sept:8,october:9,november:10,december:11};
  const s = String(per ?? "").trim();
  let m = s.match(/^([A-Za-z]+)[\s\-\/]*(\d{4})$/);
  if (m) {
    const w = m[1].toLowerCase();
    const i = w.length === 3 ? MONTHS.findIndex(x => x.toLowerCase() === w) : (FULL[w] ?? -1);
    if (i >= 0) return `${MONTHS[i]} ${m[2]}`;
    return null;
  }
  m = s.match(/^(\d{1,2})[\s\-\/](\d{4})$/);
  if (m && +m[1] >= 1 && +m[1] <= 12) return `${MONTHS[+m[1] - 1]} ${m[2]}`;
  m = s.match(/^(\d{4})[\s\-\/](\d{1,2})$/);
  if (m && +m[2] >= 1 && +m[2] <= 12) return `${MONTHS[+m[2] - 1]} ${m[1]}`;
  return null;
}
export const periodLabel = (per) => normalizePeriod(per) || String(per ?? "");

export const qtypeLabel = (t) =>
  ({ mcq_single: "MCQ", mcq_multi: "MCQ (multi)", true_false: "True/False", fill_blank: "Fill in the blank", short: "Short answer", descriptive: "Long answer" }[t] || t || "");

export function correctLabel(q) {
  const a = Array.isArray(q?.correct_answer) ? q.correct_answer.map(String) : (q?.correct_answer == null ? [] : [String(q.correct_answer)]);
  if (!a.length) return "\u2014";
  if (q.qtype === "true_false") return a[0] === "true" ? "True" : "False";
  const txt = a.join(", ");
  return txt.length > 60 ? txt.slice(0, 60) + "\u2026" : txt;
}

export const firstErr = (...rs) => {
  for (const r of rs) if (r && r.error) return r.error;
  return null;
};

/* User-friendly Hindi error translator: keeps raw DB/constraint errors out of the UI. */
export function friendlyErr(err) {
  const m = String((err && err.message) || err || "");
  if (/violates check constraint|check constraint/i.test(m)) return "मान सही नहीं है — कृपया संख्या या राशि दोबारा जाँचें";
  if (/duplicate key|already exists/i.test(m)) return "यह जानकारी पहले से मौजूद है";
  if (/foreign key/i.test(m)) return "चुनी गई कक्षा या विषय अब मौजूद नहीं है — पेज रिफ़्रेश करके दोबारा प्रयास करें";
  if (/row-level security|permission denied|not allowed/i.test(m)) return "इस कार्य की अनुमति नहीं है";
  if (/invalid input syntax|invalid uuid/i.test(m)) return "डेटा का फ़ॉर्मेट सही नहीं है — कृपया दोबारा जाँचें";
  if (/failed to fetch|network|timeout|load failed/i.test(m)) return "इंटरनेट कनेक्शन की समस्या — नेटवर्क जाँचकर दोबारा प्रयास करें";
  if (/url/i.test(m)) return "लिंक सही नहीं है — पूरा https:// वाला लिंक डालें";
  if (!m || m.length > 180 || /\b(postgres|pgrst|relation|syntax error|stack|trace|jwt)\b/i.test(m)) {
    return "कुछ गड़बड़ हो गई — कृपया दोबारा प्रयास करें";
  }
  return m;
}

/* Safe, non-enumerating Hindi+English error messages for Login / Signup / Reset. */
export function friendlyAuthErr(err, mode = "login") {
  const m = String((err && err.message) || err || "");
  if (/failed to fetch|network|timeout|load failed/i.test(m)) {
    return "इंटरनेट कनेक्शन की समस्या — नेटवर्क जाँचकर दोबारा प्रयास करें।";
  }
  if (/rate limit|too many|over_email_send_rate_limit/i.test(m)) {
    return "बहुत अधिक प्रयास हो गए — कृपया कुछ मिनट बाद दोबारा प्रयास करें।";
  }
  if (/email not confirmed/i.test(m)) {
    return "कृपया पहले अपने ईमेल इनबॉक्स में भेजे गए लिंक से खाता वेरीफाई करें।";
  }
  if (/password|weak|at least|characters/i.test(m)) {
    return "पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।";
  }
  if (/invalid.*email|unable to validate email/i.test(m)) {
    return "कृपया सही ईमेल पता लिखें (उदाहरण: name@example.com)।";
  }
  if (mode === "signup" && /already registered|already exists/i.test(m)) {
    return "खाता नहीं बन सका — यदि आपका खाता पहले से है तो लॉगिन करें या पासवर्ड रीसेट करें।";
  }
  if (mode === "login" && /invalid login credentials|invalid credentials|invalid grant/i.test(m)) {
    return "ईमेल या पासवर्ड गलत है — कृपया दोबारा जाँचें।";
  }
  return mode === "signup"
    ? "खाता नहीं बन सका — कृपया जानकारी जाँचकर दोबारा प्रयास करें।"
    : "लॉगिन पूरा नहीं हो सका — कृपया ईमेल और पासवर्ड जाँचकर दोबारा प्रयास करें।";
}

/* Frontend role-based tab access guard (defense-in-depth alongside Supabase RLS). */
export function canAccessTab(tabName, role) {
  const r = String(role || "student");
  if (tabName === "users") return r === "admin";
  if (tabName === "manage" || tabName === "grading") return r === "admin" || r === "teacher";
  return true;
}

/* Fill-in-the-blank normalization — matches PostgreSQL submit_attempt / reveal_answer logic. */
export function normBlankAnswer(v) {
  const raw = Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
  return String(raw).trim().replace(/\s+/g, " ").toLowerCase();
}

export function checkFillBlank(answer, correctAnswer) {
  const mine = normBlankAnswer(answer);
  if (!mine) return false;
  const accepted = Array.isArray(correctAnswer) ? correctAnswer : (correctAnswer == null ? [] : [correctAnswer]);
  return accepted.some((k) => normBlankAnswer(k) === mine);
}

/* Deterministic A, B, C, D option ordering for Test Runner & Review. */
export function sortOptions(opts) {
  return (Array.isArray(opts) ? [...opts] : []).sort((a, b) => String(a?.key ?? "").localeCompare(String(b?.key ?? "")));
}

/* Safe question image URL builder: rejects non-http URI schemes and path traversal. */
export function questionImageURL(path, supabaseUrl) {
  const raw = String(path || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return safeLink(raw) || "";
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) return "";
  const clean = raw.replace(/^\/+/, "").replace(/^images\//, "");
  if (!clean || clean.includes("..")) return "";
  return `${supabaseUrl}/storage/v1/object/public/images/${clean.split("/").map(encodeURIComponent).join("/")}`;
}

/* Consistent Empty State component used across sections (optional CTA actionHTML). */
export function emptyStateHTML(iconHtml, title, subtitle = "", actionHTML = "") {
  return `<div class="empty-state"><div class="es-ic" aria-hidden="true">${iconHtml}</div><div class="es-t">${esc(title)}</div>${subtitle ? `<div class="es-s">${esc(subtitle)}</div>` : ""}${actionHTML ? `<div class="es-act">${actionHTML}</div>` : ""}</div>`;
}

/* Unlimited Test rule: every published test must enforce max_attempts = 0 and duration_minutes = 99999. */
export function publishTestPayload(publishing) {
  return publishing
    ? { status: "published", duration_minutes: 99999, max_attempts: 0 }
    : { status: "draft" };
}

/* Canonical snapshot key for comparing saved vs. current answer + review flag to prevent stale-sync races. */
export function answerSnapKey(answer, markedForReview) {
  return JSON.stringify([answer ?? null, !!markedForReview]);
}

/* IST month period label (e.g. "Dec 2026") with optional month offset — avoids UTC/local midnight drift. */
export function istMonthPeriod(nowMs = Date.now(), offsetMonths = 0) {
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const ist = new Date(nowMs + 5.5 * 3600 * 1000);
  const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() + offsetMonths, 1));
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/* Safe positive currency amount rounded to 2 decimal places (returns null when invalid). */
export function roundCurrency(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}

/* Clean payment ledger note combining mode (Cash/UPI/Bank/Cheque) and optional remark. */
export function formatPayNote(mode, remark = "") {
  const m = String(mode || "Cash").trim() || "Cash";
  const r = String(remark || "").trim().slice(0, 120);
  return r ? `${m} • ${r}` : m;
}

/* Deterministic fee status matching Postgres guard_fee_balance() trigger. */
export function computeFeeStatus(amount, paidAmount) {
  const a = Number(amount) || 0;
  const p = Math.max(0, Number(paidAmount) || 0);
  if (a > 0 && p >= a) return "paid";
  if (p > 0) return "partial";
  return "unpaid";
}

/* In-memory TTL store with in-flight Promise coalescing (for static curriculum/reference metadata only). */
export function createTTLStore(nowFn = () => Date.now()) {
  const entries = new Map();
  const inflight = new Map();
  return {
    get(key, ttlMs, loader) {
      const hit = entries.get(key);
      if (hit && nowFn() - hit.t < ttlMs) return Promise.resolve(hit.v);
      const pending = inflight.get(key);
      if (pending) return pending;
      const p = Promise.resolve()
        .then(loader)
        .then((v) => {
          if (v && !v.error) entries.set(key, { t: nowFn(), v });
          return v;
        })
        .finally(() => {
          inflight.delete(key);
        });
      inflight.set(key, p);
      return p;
    },
    clear(prefix) {
      if (!prefix) {
        entries.clear();
        inflight.clear();
        return;
      }
      for (const k of [...entries.keys()]) if (k.startsWith(prefix)) entries.delete(k);
      for (const k of [...inflight.keys()]) if (k.startsWith(prefix)) inflight.delete(k);
    },
    size() {
      return entries.size;
    },
  };
}

/* Split AI response text into sentence-aligned chunks for fast chunked TTS playback.
   Chunk 0 is kept short (default 180 chars) so audio starts in ~2-3s while remaining
   chunks prefetch in parallel in the background. */
export function splitTTSChunks(text, firstMax = 180, restMax = 380) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= firstMax) return [clean];
  const sentences = clean.match(/[^।.!?\n]+[।.!?\n]*/g) || [clean];
  const chunks = [];
  let cur = "";
  const limit = () => (chunks.length === 0 ? firstMax : restMax);
  const pushHard = (s) => {
    let rem = s.trim();
    while (rem.length > limit()) {
      const cap = limit();
      let cut = rem.lastIndexOf(" ", cap);
      if (cut < Math.floor(cap * 0.45)) cut = cap;
      chunks.push(rem.slice(0, cut).trim());
      rem = rem.slice(cut).trim();
    }
    if (rem) cur = rem;
  };
  for (const raw of sentences) {
    const seg = raw.trim();
    if (!seg) continue;
    if (!cur) {
      if (seg.length > limit()) pushHard(seg);
      else cur = seg;
    } else if ((cur + " " + seg).length <= limit()) {
      cur = cur + " " + seg;
    } else {
      chunks.push(cur);
      cur = "";
      if (seg.length > limit()) pushHard(seg);
      else cur = seg;
    }
  }
  if (cur) chunks.push(cur);
  return chunks.filter(Boolean);
}

/* Parse incremental Server-Sent Events (SSE) buffer into JSON payload objects + leftover tail. */
export function parseSSEBuffer(buffer) {
  const events = [];
  let rest = String(buffer || "");
  let nl = rest.indexOf("\n");
  while (nl !== -1) {
    const line = rest.slice(0, nl).trim();
    rest = rest.slice(nl + 1);
    if (line.startsWith("data:")) {
      const raw = line.slice(5).trim();
      if (raw && raw !== "[DONE]") {
        try { events.push(JSON.parse(raw)); } catch (_) { /* ignore partial/malformed frame */ }
      }
    }
    nl = rest.indexOf("\n");
  }
  return { events, rest };
}




