import test from "node:test";
import assert from "node:assert/strict";

import { buildCSV } from "../js/csv.js";
import {
  esc,
  istToday,
  safeLink,
  plural,
  periodLabel,
  qtypeLabel,
  correctLabel,
  firstErr,
  friendlyErr,
  friendlyAuthErr,
  canAccessTab,
  normBlankAnswer,
  checkFillBlank,
  sortOptions,
  questionImageURL,
  emptyStateHTML,
  publishTestPayload,
  answerSnapKey,
  istMonthPeriod,
  normalizePeriod,
  roundCurrency,
  formatPayNote,
  computeFeeStatus,
  createTTLStore,
  splitTTSChunks,
  parseSSEBuffer,
} from "../js/core.js";
import { icon, ICON_NAMES } from "../js/icons.js";
import { aiHTML, aiMath } from "../js/ai-format.js";
import { subscribeRealtime, unsubscribeRealtime } from "../js/enhancements.js";

test("CSV export neutralizes formula injection while preserving valid numbers", () => {
  const csv = buildCSV(
    ["Name", "Amount", "Formula"],
    [
      ["=CMD|' /C calc'!A0", -42.5, "@SUM(1,2)"],
      ["+1+1", 100, "-2+3"],
      ["Normal, \"Quoted\"", 0, "\t=HYPERLINK(\"http://evil\")"],
    ],
  );
  assert.ok(csv.startsWith("\uFEFF"), "Must include UTF-8 BOM for Excel Hindi support");
  const lines = csv.slice(1).split("\r\n");
  assert.equal(lines[0], "Name,Amount,Formula");
  assert.equal(lines[1], "'=CMD|' /C calc'!A0,-42.5,\"'@SUM(1,2)\"");
  assert.equal(lines[2], "'+1+1,100,'-2+3");
  assert.ok(lines[3].startsWith('"Normal, ""Quoted""",0,'));
  assert.ok(lines[3].includes("'\t=HYPERLINK"));
});

test("esc() and safeLink() prevent HTML injection and dangerous URL schemes", () => {
  assert.equal(esc('<script>alert("x")</script>'), "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
  assert.equal(safeLink("https://example.com/notes.pdf"), "https://example.com/notes.pdf");
  assert.equal(safeLink("http://localhost:8000"), "http://localhost:8000");
  assert.equal(safeLink("javascript:alert(1)"), "");
  assert.equal(safeLink("data:text/html,<script>alert(1)</script>"), "");
  assert.equal(safeLink("file:///etc/passwd"), "");
});

test("questionImageURL resolves safe storage paths and blocks XSS schemes & traversal", () => {
  const base = "https://demo.supabase.co";
  assert.equal(
    questionImageURL("q/diagram 1.png", base),
    "https://demo.supabase.co/storage/v1/object/public/images/q/diagram%201.png",
  );
  assert.equal(
    questionImageURL("/images/bio/cell.webp", base),
    "https://demo.supabase.co/storage/v1/object/public/images/bio/cell.webp",
  );
  assert.equal(questionImageURL("https://cdn.example.com/a.png", base), "https://cdn.example.com/a.png");
  assert.equal(questionImageURL("javascript:alert(1)", base), "");
  assert.equal(questionImageURL("data:image/svg+xml,<svg/>", base), "");
  assert.equal(questionImageURL("vbscript:msgbox(1)", base), "");
  assert.equal(questionImageURL("../secret.png", base), "");
  assert.equal(questionImageURL("", base), "");
});

test("fill_blank normalization matches server whitespace and case rules", () => {
  assert.equal(normBlankAnswer("  New   Delhi  "), "new delhi");
  assert.equal(normBlankAnswer(["  प्रकाश   संश्लेषण "]), "प्रकाश संश्लेषण");
  assert.equal(checkFillBlank("  new   DELHI ", ["New Delhi"]), true);
  assert.equal(checkFillBlank("   ", ["New Delhi"]), false);
  assert.equal(checkFillBlank("H2O", ["H2O", "Water"]), true);
  assert.equal(checkFillBlank("CO2", ["H2O", "Water"]), false);
});

test("sortOptions orders A, B, C, D deterministically without mutating input", () => {
  const input = [{ key: "D" }, { key: "B" }, { key: "A" }, { key: "C" }];
  const sorted = sortOptions(input);
  assert.deepEqual(sorted.map((o) => o.key), ["A", "B", "C", "D"]);
  assert.deepEqual(input.map((o) => o.key), ["D", "B", "A", "C"]);
});

test("friendlyErr translates raw Postgres & network errors into clean Hindi", () => {
  assert.match(friendlyErr({ message: "new row violates row-level security policy" }), /अनुमति/);
  assert.match(friendlyErr({ message: "duplicate key value violates unique constraint" }), /पहले से मौजूद/);
  assert.match(friendlyErr({ message: "Failed to fetch" }), /इंटरनेट/);
  assert.match(friendlyErr({ message: "violates check constraint" }), /मान सही नहीं/);
});

test("core formatting helpers (istToday, plural, periodLabel, qtypeLabel, correctLabel, firstErr, emptyStateHTML)", () => {
  assert.equal(istToday(Date.UTC(2026, 11, 20, 20, 0, 0)), "2026-12-21");
  assert.equal(plural(1, "test", "tests"), "1 test");
  assert.equal(plural(3, "test", "tests"), "3 tests");
  assert.equal(periodLabel("Dec2026"), "Dec 2026");
  // v126: har format ek hi period
  assert.equal(normalizePeriod("December 2026"), "Dec 2026");
  assert.equal(normalizePeriod("Dec-2026"), "Dec 2026");
  assert.equal(normalizePeriod("12/2026"), "Dec 2026");
  assert.equal(normalizePeriod("2026-12"), "Dec 2026");
  assert.equal(normalizePeriod("Sep2026"), "Sep 2026");
  assert.equal(normalizePeriod("kuch bhi"), null);
  assert.equal(normalizePeriod("13/2026"), null);
  assert.equal(qtypeLabel("fill_blank"), "Fill in the blank");
  assert.equal(correctLabel({ qtype: "true_false", correct_answer: ["true"] }), "True");
  assert.deepEqual(firstErr({ error: null }, { error: { message: "boom" } }), { message: "boom" });
  const es = emptyStateHTML("📭", "कोई डेटा नहीं", "<script>x</script>");
  assert.ok(es.includes('class="empty-state"'));
  assert.ok(es.includes("&lt;script&gt;x&lt;/script&gt;"));
});

test("aiHTML formats math/markdown safely and escapes raw HTML tags", () => {
  assert.equal(aiMath("H_{2}O + CO_2 \\rightarrow H^+ + OH^-"), "H<sub>2</sub>O + CO<sub>2</sub> → H<sup>+</sup> + OH<sup>-</sup>");
  assert.equal(aiMath("snake_case"), "snake_case");
  const html = aiHTML("## नियम\n• **बल** = m \\times a\n<script>alert(1)</script>");
  assert.ok(html.includes('<div class="ai-h">नियम</div>'));
  assert.ok(html.includes("<b>बल</b>"));
  assert.ok(html.includes("×"));
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
});

test("aiHTML spacing: v135/v136 live-QA stuck-word samples", () => {
  const cases = [
    ["हलx = 2औरx = 3होंगे", "हल x = 2 और x = 3 होंगे"],
    ["चरण 1:बीच के पद", "चरण 1: बीच के पद"],
    ["-5xको", "-5x को"],
    ["x = 2याx = 3", "x = 2 या x = 3"],
    ["ऊर्जाATP(एडेनोसिन)", "ऊर्जा ATP(एडेनोसिन)"],
  ];
  for (const [input, expected] of cases) {
    assert.ok(aiHTML(input).includes(expected), `${input} -> ${aiHTML(input)}`);
  }
});

test("unsubscribeRealtime cleans up active Supabase channel without throwing", () => {
  let removed = 0;
  const fakeChannel = {
    on() { return this; },
    subscribe() { return this; },
  };
  const fakeSb = {
    channel() { return fakeChannel; },
    removeChannel(ch) { if (ch === fakeChannel) removed++; },
  };
  subscribeRealtime(fakeSb, "user-1", () => {});
  unsubscribeRealtime(fakeSb);
  unsubscribeRealtime(fakeSb); // idempotent second call
  assert.equal(removed, 1);
});

test("publishTestPayload enforces Unlimited Test invariants on publish", () => {
  assert.deepEqual(publishTestPayload(true), {
    status: "published",
    duration_minutes: 99999,
    max_attempts: 0,
  });
  assert.deepEqual(publishTestPayload(false), { status: "draft" });
});

test("answerSnapKey detects option switches, review toggles, and answer clears", () => {
  const optA = answerSnapKey(["A"], false);
  const optB = answerSnapKey(["B"], false);
  const optAReview = answerSnapKey(["A"], true);
  const cleared = answerSnapKey(undefined, false);
  const clearedNull = answerSnapKey(null, false);
  assert.notEqual(optA, optB);
  assert.notEqual(optA, optAReview);
  assert.notEqual(optA, cleared);
  assert.equal(cleared, clearedNull);
  assert.equal(optA, answerSnapKey(["A"], false));
});

test("Fee Hub helpers (istMonthPeriod, roundCurrency, formatPayNote, computeFeeStatus) handle IST midnight, rounding, and statuses", () => {
  // Dec 31 2026 20:00 UTC is Jan 1 2027 01:30 IST
  assert.equal(istMonthPeriod(Date.UTC(2026, 11, 31, 20, 0, 0)), "Jan 2027");
  assert.equal(istMonthPeriod(Date.UTC(2026, 11, 31, 20, 0, 0), 1), "Feb 2027");
  assert.equal(istMonthPeriod(Date.UTC(2026, 11, 15, 10, 0, 0)), "Dec 2026");

  assert.equal(roundCurrency("800"), 800);
  assert.equal(roundCurrency("500.456"), 500.46);
  assert.equal(roundCurrency(0), null);
  assert.equal(roundCurrency(-10), null);
  assert.equal(roundCurrency("abc"), null);

  assert.equal(formatPayNote("UPI", "Ref 4821"), "UPI • Ref 4821");
  assert.equal(formatPayNote("Cash", "   "), "Cash");
  assert.equal(formatPayNote("", ""), "Cash");

  assert.equal(computeFeeStatus(800, 0), "unpaid");
  assert.equal(computeFeeStatus(800, 300), "partial");
  assert.equal(computeFeeStatus(800, 800), "paid");
});

test("createTTLStore coalesces concurrent requests, respects TTL, skips errors, and clears by prefix", async () => {
  let now = 1000;
  const store = createTTLStore(() => now);
  let calls = 0;

  // 1) Concurrent calls coalesce into a single in-flight loader invocation
  const [a, b] = await Promise.all([
    store.get("subjects", 5000, async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 10));
      return { data: ["Maths", "Science"], error: null };
    }),
    store.get("subjects", 5000, async () => {
      calls++;
      return { data: ["ShouldNotRun"], error: null };
    }),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(a.data, ["Maths", "Science"]);
  assert.deepEqual(b.data, ["Maths", "Science"]);
  assert.equal(store.size(), 1);

  // 2) Subsequent call within TTL hits memory cache instantly without calling loader
  now = 4000;
  const cached = await store.get("subjects", 5000, async () => {
    calls++;
    return { data: ["Fresh"], error: null };
  });
  assert.equal(calls, 1);
  assert.deepEqual(cached.data, ["Maths", "Science"]);

  // 3) After TTL expires, loader runs again
  now = 7000;
  const refreshed = await store.get("subjects", 5000, async () => {
    calls++;
    return { data: ["Fresh"], error: null };
  });
  assert.equal(calls, 2);
  assert.deepEqual(refreshed.data, ["Fresh"]);

  // 4) Error responses are NOT cached
  let errCalls = 0;
  const errRes = await store.get("chapters", 5000, async () => {
    errCalls++;
    return { data: null, error: { message: "network down" } };
  });
  assert.ok(errRes.error);
  const okRes = await store.get("chapters", 5000, async () => {
    errCalls++;
    return { data: ["Ch1"], error: null };
  });
  assert.equal(errCalls, 2);
  assert.deepEqual(okRes.data, ["Ch1"]);

  // 5) Prefix clear only evicts matching keys; full clear wipes all
  await store.get("avatar:1", 5000, async () => ({ data: "u1", error: null }));
  await store.get("avatar:2", 5000, async () => ({ data: "u2", error: null }));
  store.clear("avatar:");
  assert.equal(store.size(), 2); // subjects + chapters remain
  store.clear();
  assert.equal(store.size(), 0);
});

test("splitTTSChunks splits Hindi and English answers with a short first chunk for fast audio startup", () => {
  assert.deepEqual(splitTTSChunks("   "), []);
  assert.deepEqual(splitTTSChunks("छोटा जवाब।"), ["छोटा जवाब।"]);
  const longHi =
    "प्रकाश का अपवर्तन तब होता है जब प्रकाश की किरण एक माध्यम से दूसरे माध्यम में जाती है। " +
    "जब प्रकाश हवा से पानी में जाता है तो वह अभिलंब की ओर झुक जाता है। " +
    "उदाहरण के लिए पानी के गिलास में रखी पेंसिल मुड़ी हुई दिखाई देती है। " +
    "इसका सूत्र स्नेल के नियम से दिया जाता है।";
  const chunks = splitTTSChunks(longHi, 140, 260);
  assert.ok(chunks.length >= 2, "Should split long answer into >= 2 chunks");
  assert.ok(chunks[0].length <= 140, `First chunk too long: ${chunks[0].length}`);
  assert.ok(chunks[0].endsWith("।"), "First chunk should break cleanly at Devanagari purna viram");
  assert.ok(chunks.every((c) => c.length <= 260));
});

test("parseSSEBuffer extracts incremental JSON SSE frames and preserves incomplete trailing bytes", () => {
  const step1 = parseSSEBuffer('data: {"t":"नमस्ते "}\n\ndata: {"t":"छात्र');
  assert.deepEqual(step1.events, [{ t: "नमस्ते " }]);
  assert.equal(step1.rest, 'data: {"t":"छात्र');

  const step2 = parseSSEBuffer(step1.rest + '!"}\n\ndata: [DONE]\n\ndata: {"done":true}\n\n');
  assert.deepEqual(step2.events, [{ t: "छात्र!" }, { done: true }]);
  assert.equal(step2.rest, "");
});

test("lazy-loaded staff-fees, staff-users, and studio modules export valid factories", async () => {
  const dummyCtx = {
    sb: {}, $app: {}, getMe: () => ({ id: "u1" }), getProfile: () => ({ role: "admin" }),
    getMyClasses: () => [], getNavSeq: () => 1, isStaff: () => true, roleName: (r) => r,
    taCached: async (_k, _t, fn) => fn(), toast: () => {}, toastWithNotify: () => {},
    taConfirm: async () => false, taPrompt: async () => null, withBusy: async (_b, fn) => fn(),
    showLoadError: () => {}, guardForm: () => {}, fv: () => "", clearFields: () => {},
    notifyUsers: async () => ({}), enhanceFilePicker: () => {}, prepareUploadFile: async (f) => f,
    downloadCSV: async () => {}, fetchSubjects: async () => ({ data: [] }),
    fetchChapters: async () => ({ data: [] }), fillChapterSelect: () => {}, subjLabel: () => "",
    clearPickerCache: () => {}, clearStudyCache: () => {},
  };
  for (const suffix of [".js", ".min.js"]) {
    const [feesM, usersM, studioM] = await Promise.all([
      import(`../js/staff-fees${suffix}`),
      import(`../js/staff-users${suffix}`),
      import(`../js/studio${suffix}`),
    ]);
    const fees = feesM.createStaffFees(dummyCtx);
    assert.equal(typeof fees.renderFeesPage, "function");
    assert.equal(typeof fees.setTab, "function");
    assert.equal(typeof fees.reset, "function");
    fees.setTab("create");
    fees.reset();

    const users = usersM.createStaffUsers(dummyCtx);
    assert.equal(typeof users.renderUsers, "function");

    const studio = studioM.createStudio(dummyCtx);
    assert.equal(typeof studio.renderStudio, "function");
    assert.equal(typeof studio.reset, "function");
    studio.reset();
  }
});

test("friendlyAuthErr returns safe non-enumerating Hindi auth errors without raw stack traces", () => {
  const badCreds = friendlyAuthErr({ message: "Invalid login credentials" }, "login");
  assert.match(badCreds, /ईमेल या पासवर्ड गलत/);
  const dupSignup = friendlyAuthErr({ message: "User already registered" }, "signup");
  assert.match(dupSignup, /लॉगिन करें|पासवर्ड रीसेट/);
  assert.ok(!dupSignup.includes("User already registered"));
  const unconfirmed = friendlyAuthErr({ message: "Email not confirmed" }, "login");
  assert.match(unconfirmed, /वेरीफाई/);
  const netErr = friendlyAuthErr({ message: "Failed to fetch" }, "login");
  assert.match(netErr, /इंटरनेट/);
  const rawStack = friendlyAuthErr({ message: "PGRST500 relation auth.users stack trace" }, "login");
  assert.ok(!rawStack.includes("PGRST500"));
});

test("canAccessTab enforces strict role boundaries for student, teacher, and admin", () => {
  // Student cannot access admin or staff-only tabs
  assert.equal(canAccessTab("home", "student"), true);
  assert.equal(canAccessTab("tests", "student"), true);
  assert.equal(canAccessTab("tutor", "student"), true);
  assert.equal(canAccessTab("users", "student"), false);
  assert.equal(canAccessTab("manage", "student"), false);
  assert.equal(canAccessTab("grading", "student"), false);

  // Teacher can access teaching/manage/grading tabs, NOT admin-only users tab
  assert.equal(canAccessTab("manage", "teacher"), true);
  assert.equal(canAccessTab("grading", "teacher"), true);
  assert.equal(canAccessTab("attendance", "teacher"), true);
  assert.equal(canAccessTab("users", "teacher"), false);

  // Admin can access all tabs
  assert.equal(canAccessTab("users", "admin"), true);
  assert.equal(canAccessTab("manage", "admin"), true);
  assert.equal(canAccessTab("fees", "admin"), true);
});

test("js/icons.js SVG icon set and emptyStateHTML CTA render accessible markup", () => {
  assert.ok(ICON_NAMES.length >= 25);
  for (const name of ["home", "study", "tests", "fees", "manage", "users", "tutor", "eye", "eyeOff", "alert", "refresh"]) {
    const svg = icon(name);
    assert.ok(svg.startsWith('<svg class="ta-ico"'));
    assert.ok(svg.includes('aria-hidden="true"'));
  }
  const emptyWithCta = emptyStateHTML(icon("tests"), "कोई टेस्ट नहीं", "जल्द जुड़ेगा", '<button class="gold small">शुरू करें</button>');
  assert.ok(emptyWithCta.includes("es-act"));
  assert.ok(emptyWithCta.includes("शुरू करें"));
});




