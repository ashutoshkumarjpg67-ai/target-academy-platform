import { esc, safeLink, friendlyErr } from "./core.js?v=6";
import { skeletonHTML } from "./enhancements.js?v=5";

export function createStudio(ctx) {
  const {
    sb, $app, getMe, getMyClasses, isStaff,
    fetchSubjects, fetchChapters, fillChapterSelect, subjLabel,
    toast, taConfirm, withBusy, showLoadError,
    guardForm, fv, clearFields, clearPickerCache, clearStudyCache,
  } = ctx;

/* ---------------- Video Studio (staff + student personal mode) ----------------
   YouTube video -> AI notes, MCQs, questions & flashcards.
   Generation runs in the video-study Edge Function (Gemini watches the
   video itself — no transcript scraping). A second AI pass re-checks
   every MCQ answer; doubtful MCQs are flagged, never silently trusted.
   Results are stored per-user in studio_generations (own rows only).
   Staff rows may be imported into the shared Question Bank or published
   as class Notes. Student rows are PERSONAL (payload.personal) — the
   import/publish buttons are never rendered for them. */
let studioTab = "notes";   // notes | mcqs | questions | cards | glossary
let studioCurrent = null;  // open studio_generations row
let studioBusy = false;

const ytIdOf = (u) => {
  const m = String(u || "").match(/(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|embed\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
};
const studioLangLabel = (m) => ({ bilingual: "Hindi + English", hindi: "Hindi", english: "English" }[m] || m || "");

async function renderStudio() {
  if (studioCurrent) { renderStudioResult(); return; }
  const me = getMe();
  const myClasses = getMyClasses();
  $app.innerHTML = skeletonHTML("list");
  const [gRes, sRes, cRes] = await Promise.all([
    sb.from("studio_generations").select("id,created_at,youtube_url,video_title,class_label,subject,chapter,language_mode,difficulty").eq("user_id", me.id).order("created_at", { ascending: false }).limit(50),
    fetchSubjects(),
    fetchChapters(),
  ]);
  if (gRes.error || sRes.error || cRes.error) {
    showLoadError("🎬 Video Studio", renderStudio, gRes.error || sRes.error || cRes.error);
    return;
  }
  const gens = gRes.data || [], subjects = sRes.data || [], chapters = cRes.data || [];
  let studioPending = null;
  try { studioPending = JSON.parse(localStorage.getItem("ta_studio_pending") || "null"); } catch (_) {}
  if (studioPending && studioPending.user_id !== me.id) studioPending = null;
  const clsName = (id) => (myClasses.find(c => c.id === id) || {}).name || "";
  const fmtD = (iso) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  $app.innerHTML = `
    ${studioPending ? `<div class="card card-warn"><b>⚠️ एक बना हुआ मटेरियल सेव नहीं हो पाया था:</b> ${esc(studioPending.video_title || "YouTube Video")}<div class="row mt-10"><button class="gold small" id="vs_retry_save">Retry Save</button><button class="light small" id="vs_drop_pending">Discard</button></div></div>` : ""}
    <div class="card"><h3>🎬 Video Studio</h3>
      <div class="pill-strip">
        <span class="pill blue">📄 Notes</span>
        <span class="pill green">📝 MCQ + AI Check</span>
        <span class="pill gold">🃏 Flashcards</span>
        ${isStaff() ? "" : `<span class="pill grey">🔒 Private Library • 5/day</span>`}
      </div>
      <label>YouTube Video Link</label><input id="vs_url" placeholder="https://www.youtube.com/watch?v=…">
      <label>Class</label><select id="vs_class">${myClasses.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
      <label>Subject</label><select id="vs_subject"><option value="">— None —</option></select>
      <label>Chapter</label><select id="vs_chapter" disabled><option value="">— पहले विषय चुनें —</option></select>
      <label>Language</label><select id="vs_lang"><option value="bilingual">Hindi + English (Bilingual)</option><option value="hindi">Hindi only</option><option value="english">English only</option></select>
      <label>How many MCQs?</label><select id="vs_count"><option>10</option><option selected>15</option><option>25</option><option>50</option></select>
      <label>Difficulty</label><select id="vs_diff"><option value="mixed">Mixed</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select>
      <div class="error" id="vs_err"></div>
      <div class="studio-stage hidden" id="vs_stage"></div>
      <button class="gold" id="vs_gen" style="width:100%;margin-top:10px">🎬 Generate Study Material</button>
      <button class="light w-full mt-sm" id="vs_cancel">Cancel</button>
      <p class="muted mt-sm">Generation usually takes 1–3 minutes for a full lesson video. Please keep this screen open.</p>
    </div>
    <div class="card"><h3 class="m-0">🗂️ ${isStaff() ? "My Library" : "My Personal Library"} (${gens.length})</h3></div>
    ${gens.map(g => `
      <div class="card">
        <div style="font-weight:700;font-size:15.5px;line-height:1.45">🎬 ${esc(g.video_title || "YouTube Video")}</div>
        <p class="muted" style="margin:5px 0 0">${esc(g.class_label || "")}${g.subject ? " • " + esc(g.subject) : ""}${g.chapter ? " • " + esc(g.chapter) : ""} • ${esc(studioLangLabel(g.language_mode))} • ${fmtD(g.created_at)}</p>
        <div class="row mt-10">
          <button class="small" data-vsopen="${g.id}">Open</button>
          <a href="${esc(safeLink(g.youtube_url))}" target="_blank" rel="noopener"><button class="light small" type="button">▶ Video</button></a>
          <button class="danger small" data-vsdel="${g.id}">Delete</button>
        </div>
      </div>`).join("") || `<div class="card"><p class="muted">अभी कोई video नहीं है — ऊपर link डालकर पहला video बनाएँ।</p></div>`}`;

  const vsRetry = document.getElementById("vs_retry_save");
  if (vsRetry) vsRetry.onclick = async () => {
    vsRetry.disabled = true;
    const { data: row, error } = await sb.from("studio_generations").insert(studioPending).select().single();
    if (error) { vsRetry.disabled = false; return toast("Save nahi hua: " + friendlyErr(error), 4500); }
    try { localStorage.removeItem("ta_studio_pending"); } catch (_) {}
    studioCurrent = row; studioTab = "notes";
    toast("Study material save ho gaya 🎉");
    renderStudioResult();
  };
  const vsDrop = document.getElementById("vs_drop_pending");
  if (vsDrop) vsDrop.onclick = async () => { if (!(await taConfirm("Bana hua material hamesha ke liye hata dein?"))) return; try { localStorage.removeItem("ta_studio_pending"); } catch (_) {} renderStudio(); };
  const subSel = document.getElementById("vs_subject"), chSel = document.getElementById("vs_chapter");
  const clsSel = document.getElementById("vs_class");
  const fillSubjects = () => {
    const cid = +clsSel.value;
    const keep = subSel.value;
    subSel.innerHTML = `<option value="">— None —</option>` + subjects.filter(x => x.class_id === cid).map(x => `<option value="${x.id}">${esc(subjLabel(x))}</option>`).join("");
    if ([...subSel.options].some(o => o.value === keep)) subSel.value = keep;
    fillChapters();
  };
  const fillChapters = () => fillChapterSelect(chSel, chapters, subSel.value, "— None —");
  subSel.onchange = fillChapters;
  clsSel.onchange = fillSubjects;
  fillSubjects();
  guardForm("vs_gen", ["vs_url", "vs_class"], () =>
    /(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|embed\/|live\/|v\/)|youtu\.be\/)[A-Za-z0-9_-]{11}/.test(fv("vs_url")) && !!fv("vs_class"));
  document.getElementById("vs_cancel").onclick = () => {
    clearFields(["vs_url", "vs_subject"]);
    fillChapters();
    document.getElementById("vs_err").textContent = "";
  };

  document.getElementById("vs_gen").onclick = async () => {
    if (studioBusy) return;
    const err = document.getElementById("vs_err"); err.textContent = "";
    const url = document.getElementById("vs_url").value.trim();
    if (!ytIdOf(url)) { err.textContent = "Paste a valid YouTube video link"; return; }
    const class_id = +document.getElementById("vs_class").value;
    if (!class_id || Number.isNaN(class_id)) { err.textContent = "Pehle class chunein"; return; }
    const subject_id = subSel.value ? +subSel.value : null;
    const chapter_id = chSel.value ? +chSel.value : null;
    const class_label = clsName(class_id);
    const subject = subject_id ? ((subjects.find(s => s.id === subject_id) || {}).name || "") : "";
    const chapter = chapter_id ? ((chapters.find(c => c.id === chapter_id) || {}).name || "") : "";
    const language_mode = document.getElementById("vs_lang").value;
    const mcq_count = +document.getElementById("vs_count").value;
    const difficulty = document.getElementById("vs_diff").value;
    studioBusy = true;
    const btn = document.getElementById("vs_gen"); btn.disabled = true;
    const stageEl = document.getElementById("vs_stage");
    const stages = ["📡 Sending the video to the AI…", "🎬 The AI is watching the video…", "📝 Writing notes, MCQs and questions…", "🔍 Double-checking every MCQ answer…"];
    let si = 0; stageEl.textContent = stages[0]; stageEl.classList.remove("hidden");
    const timer = setInterval(() => { si = Math.min(si + 1, stages.length - 1); stageEl.textContent = stages[si]; }, 12000);
    try {
      const { data, error } = await sb.functions.invoke("video-study", { body: { youtube_url: url, class_label, subject, chapter, language_mode, mcq_count, difficulty, personal: !isStaff() } });
      if (error) {
        // Show the function's REAL error when it sent one; only a bare
        // transport failure (no response — timeout / network) gets the
        // honest retry message. Never disguise the real error.
        let msg = null;
        try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (_) {}
        if (!msg) msg = /failed to send|fetch|timeout|timed out|network/i.test(error.message || "")
          ? "Generation timed out — try a shorter video or try again."
          : (error.message || "Generation failed");
        throw new Error(msg);
      }
      if (!data || !data.payload) throw new Error("The AI returned nothing — please try again.");
      const payload = isStaff() ? { ...data.payload, class_id, subject_id, chapter_id } : { ...data.payload };
      const { data: row, error: insErr } = await sb.from("studio_generations").insert({
        user_id: me.id, youtube_url: url, video_title: payload.video_title || "YouTube Video",
        class_label, subject, chapter, language_mode, difficulty, payload,
      }).select().single();
      if (insErr) {
        try { localStorage.setItem("ta_studio_pending", JSON.stringify({ user_id: me.id, youtube_url: url, video_title: payload.video_title || "YouTube Video", class_label, subject, chapter, language_mode, difficulty, payload })); } catch (_) {}
        throw new Error("Material ban gaya lekin save nahi hua (" + friendlyErr(insErr) + "). Page refresh karne par upar Retry Save milega — quota dobara nahi lagega.");
      }
      studioCurrent = row; studioTab = "notes"; studioBusy = false;
      toast("Study material ready 🎉");
      renderStudioResult();
    } catch (e) {
      err.textContent = e.message || String(e);
    } finally {
      clearInterval(timer); studioBusy = false;
      const b2 = document.getElementById("vs_gen"); if (b2) { b2.disabled = false; const u2 = document.getElementById("vs_url"); if (u2) u2.dispatchEvent(new Event("input", { bubbles: true })); }
      const s2 = document.getElementById("vs_stage"); if (s2) s2.classList.add("hidden");
    }
  };

  $app.querySelectorAll("[data-vsopen]").forEach(b => b.onclick = async () => {
    const { data, error } = await sb.from("studio_generations").select("*").eq("id", +b.dataset.vsopen).single();
    if (error || !data) return toast("Could not open this item");
    studioCurrent = data; studioTab = "notes"; renderStudioResult();
  });
  $app.querySelectorAll("[data-vsdel]").forEach(b => b.onclick = async () => {
    if (!(await taConfirm("Delete this generated material?"))) return;
    const { error } = await sb.from("studio_generations").delete().eq("id", +b.dataset.vsdel);
    if (error) return toast("Error: " + error.message);
    toast("Deleted"); renderStudio();
  });
}

function studioNotesBody(p) {
  const L = [];
  if (p.summary) { L.push("SUMMARY", p.summary, ""); }
  if ((p.key_points || []).length) { L.push("KEY POINTS"); p.key_points.forEach(k => L.push("• " + k)); L.push(""); }
  (p.notes || []).forEach(n => { L.push("== " + (n.title || "Notes") + " =="); (n.points || []).forEach(pt => L.push("• " + pt)); L.push(""); });
  if ((p.glossary || []).length) { L.push("IMPORTANT WORDS (शब्दावली)"); p.glossary.forEach(g => L.push("• " + g.term + " — " + g.meaning)); L.push(""); }
  if ((p.short_questions || []).length) { L.push("SHORT QUESTIONS & ANSWERS"); p.short_questions.forEach((q, i) => { L.push(`Q${i + 1}. ${q.question}`); if (q.answer) L.push("Ans. " + q.answer); }); }
  return L.join("\n").trim();
}

/* v99: Studio MCQ gate — sirf double-checked, non-doubtful, sahi
   format wale MCQ hi import/print honge. Verify pass fail = kuch nahi. */
function studioMcqValid(q) {
  if (!q || !String(q.question || "").trim()) return false;
  if (!Array.isArray(q.options) || q.options.length !== 4) return false;
  const keys = q.options.map(o => String(o && o.key));
  if (new Set(keys).size !== 4 || keys.some(k => !["A", "B", "C", "D"].includes(k))) return false;
  if (q.options.some(o => !String(o.text || "").trim())) return false;
  if (!keys.includes(String(q.answer))) return false;
  if (!String(q.explanation || "").trim()) return false;
  return true;
}
function studioMcqUsable(p, q) {
  return p && p.verify_status === "done" && q && q.verified && !q.doubtful && studioMcqValid(q);
}
function studioPrint(kind) {
  const g = studioCurrent; if (!g) return;
  const p = g.payload || {};
  const allMcqs = p.mcqs || [];
  const mcqs = allMcqs.filter(q => studioMcqUsable(p, q));
  const excludedMcqs = allMcqs.length - mcqs.length;
  const shorts = p.short_questions || [], longs = p.long_questions || [];
  const marks = mcqs.length + shorts.length * 3 + longs.length * 5;
  const isKey = kind === "key";
  const secA = mcqs.length ? `<div class="pq-sec">Section A — Multiple Choice Questions (1 mark each)</div>` + mcqs.map((q, i) => `
    <div class="pq-q"><b>Q${i + 1}.</b> ${esc(q.question)}
      <div class="pq-opts">${q.options.map(o => `<span>${esc(o.key)}) ${esc(o.text)}${isKey && o.key === q.answer ? " ✓" : ""}</span>`).join("")}</div>
      ${isKey ? `<div class="pq-ans"><b>Answer: ${esc(q.answer)}</b></div>${q.explanation ? `<div class="pq-expl">${esc(q.explanation)}</div>` : ""}` : ""}
    </div>`).join("") : "";
  const secB = shorts.length ? `<div class="pq-sec">Section B — Short Answer Questions (3 marks each)</div>` + shorts.map((q, i) => `
    <div class="pq-q"><b>Q${i + 1}.</b> ${esc(q.question)}${isKey && q.answer ? `<div class="pq-ans"><b>Answer:</b> ${esc(q.answer)}</div>` : ""}</div>`).join("") : "";
  const secC = longs.length ? `<div class="pq-sec">Section C — Long Answer Questions (5 marks each)</div>` + longs.map((q, i) => `
    <div class="pq-q"><b>Q${i + 1}.</b> ${esc(q.question)}${isKey && (q.outline || []).length ? `<div class="pq-ans"><b>Answer points:</b><br>${q.outline.map(pt => "• " + esc(pt)).join("<br>")}</div>` : ""}</div>`).join("") : "";
  let area = document.getElementById("printArea");
  if (!area) { area = document.createElement("div"); area.id = "printArea"; document.body.appendChild(area); }
  area.innerHTML = `<div class="pq">
    <div class="pq-head"><div class="pq-name">TARGET ACADEMY COACHING CENTRE</div>
      <div class="pq-sub">Manikpur, Gopalganj (Bihar)</div>
      <div class="pq-title">${esc(p.video_title || g.video_title || "Question Paper")}${isKey ? " — ANSWER KEY" : ""}</div></div>
    <div class="pq-meta"><span><b>Class:</b> ${esc(g.class_label || "—")}${g.subject ? " &nbsp; <b>Subject:</b> " + esc(g.subject) : ""}${g.chapter ? " &nbsp; <b>Chapter:</b> " + esc(g.chapter) : ""}</span><span><b>Full Marks:</b> ${marks}</span></div>
    ${isKey ? "" : `<div class="pq-meta"><span><b>Name:</b> ______________________________</span><span><b>Roll No.:</b> ______________</span></div>
    <p class="my-6"><b>General Instructions:</b> All questions are compulsory. Write neat and clear answers.</p>`}
    ${excludedMcqs ? `<p style="margin:6px 0; font-size:12px"><b>Note:</b> ${excludedMcqs} unverified/doubtful MCQ is paper me shaamil nahi kiye gaye.</p>` : ""}
    ${secA}${secB}${secC}
    <p style="margin-top:18px;text-align:center" class="pq-sub">— Source video: ${esc(g.youtube_url)} —</p>
  </div>`;
  document.body.classList.add("printmode");
  window.print();
  setTimeout(() => document.body.classList.remove("printmode"), 600);
}

function renderStudioResult() {
  const me = getMe();
  const g = studioCurrent;
  if (!g) { renderStudio(); return; }
  const p = g.payload || {};
  const personal = !!p.personal;
  const mcqs = p.mcqs || [];
  const doubtful = mcqs.filter(q => q.doubtful).length;
  const checked = mcqs.filter(q => q.verified).length;
  const fmtD = (iso) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const tabs = [["notes", "📝 Notes"], ["mcqs", `❓ MCQs (${mcqs.length})`], ["questions", "✍️ Questions"], ["cards", "🃏 Flashcards"], ["glossary", "📖 Glossary"]];
  let body = "";
  if (studioTab === "notes") {
    body = `
      ${p.summary ? `<div class="card"><h3>📌 Summary</h3><div class="note-body">${esc(p.summary)}</div></div>` : ""}
      ${(p.key_points || []).length ? `<div class="card"><h3>⭐ Key Points</h3>${p.key_points.map(k => `<p style="margin:5px 0">• ${esc(k)}</p>`).join("")}</div>` : ""}
      ${(p.notes || []).map(n => `<div class="card"><h3>${esc(n.title || "Notes")}</h3>${(n.points || []).map(pt => `<p style="margin:5px 0">• ${esc(pt)}</p>`).join("")}</div>`).join("")}`;
  } else if (studioTab === "mcqs") {
    const vnote = p.verify_status === "done"
      ? `<div class="card" style="padding:12px 16px"><b>🔍 Answer check:</b> ${checked} of ${mcqs.length} MCQs double-checked OK${doubtful ? ` • <span class="txt-bad"><b>${doubtful} flagged 🚩 — please verify from the video before use</b></span>` : ""}${p.mcq_shortfall ? `<br><span class="muted">Note: ${p.mcq_shortfall} fewer MCQs than requested could be prepared from this video.</span>` : ""}</div>`
      : `<div class="card" style="padding:12px 16px"><b>🔍 Answer check:</b> <span class="txt-bad">The double-check could not run for this video — please review the answers yourself ${personal ? "before studying from them" : "before giving them to students"}.</span></div>`;
    body = vnote + mcqs.map((q, i) => `
      <div class="card">
        <div style="font-weight:700;font-size:15.5px;line-height:1.5"><b>Q${i + 1}.</b> ${esc(q.question)}
          ${q.doubtful ? `<span class="pill red">🚩 Please verify</span>` : q.verified ? `<span class="pill green">✓ Double-checked</span>` : ""}</div>
        <div class="mt-sm">${(Array.isArray(q.options) ? q.options : []).map(o => `<div class="optrow ${o.key === q.answer ? "opt-right" : ""}"><b>${esc(o.key)}.</b> ${esc(o.text)}${o.key === q.answer ? " ✓" : ""}</div>`).join("")}</div>
        ${q.doubtful && q.verify_answer ? `<p class="s" style="color:var(--bad);margin-top:6px">🚩 The double-check pass suggested option <b>${esc(q.verify_answer)}</b> instead — please confirm the correct answer from the video before using this question.</p>` : ""}
        ${q.explanation ? `<div class="expl-box mt-sm">💡 <b>Explanation:</b> ${esc(q.explanation)}</div>` : ""}
      </div>`).join("");
  } else if (studioTab === "questions") {
    body = `
      ${(p.short_questions || []).length ? `<div class="card"><h3>✍️ Short Questions (with answers)</h3>${p.short_questions.map((q, i) => `
        <div class="mt-0 mb-12"><div class="fw-700">Q${i + 1}. ${esc(q.question)}</div>
        ${q.answer ? `<div class="expl-box" style="margin-top:5px">${esc(q.answer)}</div>` : ""}</div>`).join("")}</div>` : ""}
      ${(p.long_questions || []).length ? `<div class="card"><h3>📜 Long Questions (answer outline)</h3>${p.long_questions.map((q, i) => `
        <div class="mt-0 mb-12"><div class="fw-700">Q${i + 1}. ${esc(q.question)}</div>
        ${(q.outline || []).map(pt => `<p style="margin:4px 0 4px 14px">• ${esc(pt)}</p>`).join("")}</div>`).join("")}</div>` : ""}`;
  } else if (studioTab === "cards") {
    body = `<p class="muted" style="margin:2px 2px 10px">Tap a card to flip it and see the answer.</p>
      <div class="flash-grid">${(p.flashcards || []).map((f, i) => `
        <div class="flash" data-flash="${i}"><div class="flash-in">
          <div class="flash-face flash-front"><div>${esc(f.front)}</div><span class="flash-hint">Tap to flip 🔄</span></div>
          <div class="flash-face flash-back"><div>${esc(f.back)}</div></div>
        </div></div>`).join("")}</div>
      ${(p.flashcards || []).length ? "" : `<div class="card"><p class="muted">No flashcards were prepared for this video.</p></div>`}`;
  } else if (studioTab === "glossary") {
    body = `<div class="card"><h3>📖 Important Words</h3>${(p.glossary || []).map(x => `
      <div class="row" style="justify-content:space-between;gap:12px;border-bottom:1px solid var(--line);padding:7px 0">
        <b>${esc(x.term)}</b><span class="ta-right">${esc(x.meaning)}</span></div>`).join("") || `<p class="muted">No glossary for this video.</p>`}</div>`;
  }
  $app.innerHTML = `
    <button class="light small" id="vs_back">← Back to Video Studio</button>
    <div class="card mt-10"><h3 class="m-0">🎬 ${esc(p.video_title || g.video_title || "YouTube Video")}</h3>
      <p class="muted mt-xs">${esc(g.class_label || "")}${g.subject ? " • " + esc(g.subject) : ""}${g.chapter ? " • " + esc(g.chapter) : ""} • ${esc(studioLangLabel(g.language_mode))} • ${fmtD(g.created_at)} • <a href="${esc(safeLink(g.youtube_url))}" target="_blank" rel="noopener">▶ Watch video</a></p>
      <div class="row" style="margin-top:12px;flex-wrap:wrap">
        <button class="small" id="vs_paper">🖨️ Question Paper (PDF)</button>
        <button class="small light" id="vs_key">📄 Answer Key (PDF)</button>
        ${personal ? "" : `<button class="small gold" id="vs_import" ${p.imported_at ? "disabled" : ""}>${p.imported_at ? "✅ MCQs Imported" : `⬇ Import ${mcqs.filter(q => studioMcqUsable(p, q)).length} Verified MCQs to Question Bank${mcqs.length - mcqs.filter(q => studioMcqUsable(p, q)).length ? ` (${mcqs.length - mcqs.filter(q => studioMcqUsable(p, q)).length} unverified/doubtful chhode jayenge)` : ""}`}</button>
        <button class="small light" id="vs_savenotes">📗 Save Notes to Platform</button>`}
      </div>
      ${personal
        ? `<p class="muted mt-sm">👤 Ye tumhara <b>personal study pack</b> hai — sirf tumhari library me hai, class me publish nahi hua. Print ke liye browser ke "Save as PDF" ka upyog karo.</p>`
        : `<p class="muted mt-sm">Question Paper has no answers (for students); Answer Key has answers + explanations (for you). Use the browser's "Save as PDF" in the print window.</p>`}
    </div>
    <div class="mtabs">${tabs.map(([k, l]) => `<button class="chip ${studioTab === k ? "on" : ""}" data-vtab="${k}">${l}</button>`).join("")}</div>
    ${body}`;
  document.getElementById("vs_back").onclick = () => { studioCurrent = null; renderStudio(); };
  $app.querySelectorAll("[data-vtab]").forEach(b => b.onclick = () => { studioTab = b.dataset.vtab; renderStudioResult(); });
  $app.querySelectorAll("[data-flash]").forEach(c => c.onclick = () => c.classList.toggle("on"));
  document.getElementById("vs_paper").onclick = () => studioPrint("paper");
  document.getElementById("vs_key").onclick = () => studioPrint("key");
  const vsImportBtn = document.getElementById("vs_import");
  if (vsImportBtn) vsImportBtn.onclick = async () => {
    if (!p.class_id) return toast("No class was selected for this video — generate again with a class");
    if (p.verify_status !== "done") return toast("⛔ Import band hai — is video ka answer double-check nahi ho paya. Bina verify kiye MCQ Question Bank me nahi jayenge.", 6500);
    const importable = mcqs.filter(q => studioMcqUsable(p, q));
    if (!importable.length) return toast("Import layak verified MCQ nahi hai — doubtful/unverified/invalid saare chhode jayenge", 5500);
    if (p.imported_at) return toast("Ye MCQs pehle hi import ho chuke hain");
    if (!(await taConfirm(`Import ${importable.length} MCQs into the Question Bank (${g.class_label}${g.subject ? " • " + g.subject : ""})?${doubtful ? `\n\n🚩 ${doubtful} doubtful MCQ import NAHI honge.` : ""}\nThey will be published for test-building.`))) return;
    vsImportBtn.disabled = true;
    const existingTexts = new Set();
    for (let off = 0; ; off += 1000) {
      const { data: existing, error: exErr } = await sb.from("questions").select("question_text").eq("class_id", p.class_id).range(off, off + 999);
      if (exErr) { vsImportBtn.disabled = false; return toast("Duplicate check nahi ho paya — import roka gaya: " + friendlyErr(exErr), 5500); }
      (existing || []).forEach(x => existingTexts.add(String(x.question_text || "").trim().toLowerCase()));
      if (!existing || existing.length < 1000) break;
    }
    const seenBatch = new Set();
    const fresh = importable.filter(q => {
      const k = String(q.question || "").trim().toLowerCase();
      if (existingTexts.has(k) || seenBatch.has(k)) return false;
      seenBatch.add(k); return true;
    });
    if (!fresh.length) { vsImportBtn.disabled = false; return toast("Saare MCQ pehle se Question Bank me hain — duplicate nahi banaya"); }
    const rows = fresh.map(q => ({
      teacher_id: me.id, class_id: p.class_id, subject_id: p.subject_id || null, chapter_id: p.chapter_id || null,
      qtype: "mcq_single", question_text: q.question,
      options: q.options.map(o => ({ key: o.key, text: o.text })),
      correct_answer: [q.answer], explanation: q.explanation || null,
      ta_match_layout: String(q.question || "").startsWith("Match the following"),
      marks: 1, difficulty: ["easy", "medium", "hard"].includes(q.difficulty) ? q.difficulty : "medium",
      status: "published",
    }));
    const { data: insRows, error } = await sb.from("questions").insert(rows).select("id");
    if (error) { vsImportBtn.disabled = false; return toast("Error: " + friendlyErr(error)); }
    if (!insRows || insRows.length !== rows.length) { vsImportBtn.disabled = false; return toast("⚠️ Import poora nahi hua — Question Bank me jaanch lein", 6000); }
    p.imported_at = new Date().toISOString();
    const { data: updG, error: updErr } = await sb.from("studio_generations").update({ payload: p }).eq("id", g.id).select("id");
    if (updErr || !updG || !updG.length) toast("⚠️ MCQ import ho gaye, par 'imported' nishan save nahi hua — dobara import dabane par duplicate check rok dega", 6500);
    clearPickerCache();
    toast(`✅ ${rows.length} MCQs added to the Question Bank${importable.length > rows.length ? ` (${importable.length - rows.length} duplicate chhode)` : ""}`);
    renderStudioResult();
  };
  const vsSaveBtn = document.getElementById("vs_savenotes");
  if (vsSaveBtn) vsSaveBtn.onclick = async () => {
    if (!p.class_id) return toast("No class was selected for this video — generate again with a class");
    const bodyText = studioNotesBody(p);
    if (!bodyText) return toast("No notes to save for this video");
    const noteTitle = (p.video_title || g.video_title || "Video Notes") + " — Notes";
    const { data: dupNotes, error: dupErr } = await sb.from("notes").select("id").eq("class_id", p.class_id).eq("title", noteTitle).limit(1);
    if (dupErr) return toast("Duplicate check nahi ho paya: " + friendlyErr(dupErr));
    if (dupNotes && dupNotes.length) return toast("Ye notes pehle se save hain — duplicate nahi banaya");
    if (!(await taConfirm(`"${noteTitle}" notes class ke liye publish करें? Students ko turant dikhenge.`))) return;
    const { data: insN, error } = await withBusy(vsSaveBtn, () => sb.from("notes").insert({
      teacher_id: me.id, class_id: p.class_id, subject_id: p.subject_id || null, chapter_id: p.chapter_id || null,
      title: noteTitle, body: bodyText, status: "published",
    }).select("id")) || {};
    if (error) return toast("Error: " + friendlyErr(error));
    if (!insN || !insN.length) return toast("Notes save nahi hue — अनुमति जाँचें");
    clearStudyCache();
    toast("📗 Notes saved — students can see them in the Notes section");
  };
}


  return {
    renderStudio,
    reset() {
      studioTab = "notes";
      studioCurrent = null;
      studioBusy = false;
    },
  };
}
