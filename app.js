import { createClient } from "./vendor/supabase-2.89.0.js"; // v93: local pinned bundle (SW precache) — CDN round-trip gaya
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js?v=16";
import { esc, istToday, safeLink, plural, periodLabel, qtypeLabel, correctLabel, firstErr, friendlyErr, checkFillBlank, sortOptions, questionImageURL as _qImgURL, emptyStateHTML, publishTestPayload, answerSnapKey, istMonthPeriod, normalizePeriod, roundCurrency, formatPayNote, computeFeeStatus, createTTLStore, splitTTSChunks, parseSSEBuffer } from "./js/core.js?v=6";
import { applyBrandLogo, resetBrandLogoProbe } from "./js/branding.js?v=2";
import { skeletonHTML, initOfflineBanner, recordStudyActivity, streakCardHTML, shareWhatsAppReport, cloudTTS, loadSnapshot, watchSnapshots, clearSnapshots, subscribeRealtime, unsubscribeRealtime } from "./js/enhancements.js?v=5";

/* Lazy on-demand module loaders (v129): never downloaded/parsed during initial boot. */
let _csvMod = null, _mediaMod = null, _aiFmtMod = null;
const loadCSV = () => _csvMod || (_csvMod = import("./js/csv.js?v=3"));
const loadMedia = () => _mediaMod || (_mediaMod = import("./js/media.js?v=2"));
const loadAiFormat = () => _aiFmtMod || (_aiFmtMod = import("./js/ai-format.js?v=1"));
async function downloadCSV(...args) { return (await loadCSV()).downloadCSV(...args); }
function enhanceFilePicker(el, opts) { if (el) loadMedia().then((m) => m.enhanceFilePicker(el, opts)).catch(() => {}); }

/* Photo upload prep (kept here: uses toast). Compression itself lives in js/media.js. */
async function prepareUploadFile(file) {
  const { compressImageFile, fmtKB } = await loadMedia();
  const out = await compressImageFile(file);
  if (out !== file) toast(`📷 Photo compressed: ${fmtKB(file.size)} → ${fmtKB(out.size)}`);
  return out;
}

/* v93: latki hui request UI ko hamesha ke liye na roke — REST 20s,
   auth 15s timeout. AI functions/storage apne timeout par rehte hain. */
const taFetch = (url, opts = {}) => {
  const u = String(url);
  const ms = u.includes("/rest/v1/") ? 20000 : u.includes("/auth/v1/") ? 15000 : 0;
  if (!ms || opts.signal) return fetch(url, opts);
  try { return fetch(url, { ...opts, signal: AbortSignal.timeout(ms) }); }
  catch (_) { return fetch(url, opts); }
};
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { fetch: taFetch } });
const $app = document.getElementById("app");
const $tabbar = document.getElementById("tabbar");
const $logout = document.getElementById("logoutBtn");
const $bell = document.getElementById("bellBtn");
const $cmdBtn = document.getElementById("cmdBtn");
const $scrollTop = document.getElementById("taScrollTop");
const $toast = document.getElementById("toast");
if ($scrollTop) {
  let stTick = false;
  window.addEventListener("scroll", () => {
    if (stTick) return;
    stTick = true;
    requestAnimationFrame(() => {
      stTick = false;
      $scrollTop.classList.toggle("show", !window.__taRunActive && window.scrollY > 420);
    });
  }, { passive: true });
  $scrollTop.onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
}
initOfflineBanner();

let me = null;        // auth user
let profile = null;   // profiles row (role, full_name...)
let pendingRoleHint = null; // role tab chosen on the login screen
let myClasses = [];   // classes visible to me
/* v86 helpers: safe external links & label wiring (istToday/safeLink/esc in js/core.js) */
function openSafeLink(u) {
  const s = safeLink(u);
  if (!s) { toast("\u26d4 \u092f\u0939 \u0932\u093f\u0902\u0915 \u0938\u0941\u0930\u0915\u094d\u0937\u093f\u0924 \u0928\u0939\u0940\u0902 \u0939\u0948"); return; }
  window.open(s, "_blank", "noopener");
}
function linkLabels(root) {
  if (!root || !root.querySelectorAll) return;
  root.querySelectorAll("label").forEach((lab) => {
    if (lab.htmlFor || lab.querySelector("input,select,textarea")) return;
    let el = lab.nextElementSibling;
    while (el && !/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) el = el.nextElementSibling;
    if (!el || el.getAttribute("aria-label") || el.getAttribute("aria-labelledby")) return;
    if (!el.id) el.id = "lbl-" + Math.random().toString(36).slice(2, 9);
    lab.htmlFor = el.id;
  });
}
let _labelMo = null, _labelRaf = 0, _labelStop = 0;
function linkLabelsSoon() {
  linkLabels($app);
  try {
    if (_labelMo) { _labelMo.disconnect(); _labelMo = null; }
    clearTimeout(_labelStop);
    _labelMo = new MutationObserver(() => {
      if (_labelRaf) return;
      _labelRaf = requestAnimationFrame(() => {
        _labelRaf = 0;
        linkLabels($app);
      });
    });
    _labelMo.observe($app, { childList: true, subtree: true });
    _labelStop = setTimeout(() => { if (_labelMo) { _labelMo.disconnect(); _labelMo = null; } }, 2500);
  } catch (_) {}
}
let tab = "home";
let doubtDraft = "", hwDrafts = {}, tutorDraft = ""; // v99: drafts re-render par bachein
let lastTab = null, navFromPop = false, curView = "tab"; // back-button (history) support
// v100: sub-page (Fees/Homework/...) ka back button wahin le jaye jahan
// se khula tha — Profile se khula to Profile, Home se khula to Home.
const BACK_TABS = ["live", "homework", "fees", "doubts", "top", "notif", "attendance", "timetable"];
let tabOrigin = "home";
let revState = null; // result-review paging state
const REV_PAGE = 20;

window.addEventListener("popstate", (e) => {
  if (!profile) return;
  if (run) {
    try { history.pushState({ view: "run" }, ""); } catch (err) {}
    taConfirm("टेस्ट अभी चल रहा है — क्या आप इसे छोड़कर टेस्ट सूची पर जाना चाहते हैं? आपके सेव किए गए उत्तर सुरक्षित रहेंगे और आप बाद में 'Continue' से जारी रख सकते हैं।", { okText: "Yes, Go to Test List" }).then((ok) => {
      if (ok && run) { clearInterval(run.timer); run = null; window.__taRunActive = false; tab = "tests"; renderShell(); }
    });
    return;
  }
  if (curView === "result" || curView === "preview") { tab = "tests"; navFromPop = true; renderShell(); return; }
  tab = (e.state && e.state.tab) || "home"; navFromPop = true; renderShell();
});

function toast(msg, ms = 2600) {
  $toast.textContent = msg; $toast.classList.remove("hidden");
  clearTimeout(toast._t); toast._t = setTimeout(() => $toast.classList.add("hidden"), ms);
}
// v66: weak mobile data par ek failed request ka matlab submit-fail nahi
// hona chahiye — retries ke liye chhota delay helper.
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
/* v96: in-app confirmation modal — native confirm() kuch WebView/automation
   me chup-chaap dismiss ho jata tha, Submit dead lagta tha. */
function taConfirm(message, opts = {}) {
  return new Promise((resolve) => {
    const ov = document.createElement("div");
    ov.className = "pal-overlay";
    ov.innerHTML = `<div class="pal-sheet" role="alertdialog" aria-modal="true">
      <div class="pal-head"><b>${esc(opts.title || "पक्का करें • Confirm")}</b></div>
      <p style="white-space:pre-line; line-height:1.6; margin:14px 0">${esc(message)}</p>
      <button class="gold w-full" data-tac-ok>${esc(opts.okText || "✅ Yes, Continue")}</button>
      <button class="light w-full mt-sm" data-tac-cancel>${esc(opts.cancelText || "Cancel")}</button>
    </div>`;
    document.body.appendChild(ov);
    const done = (v) => { ov.remove(); if (!v) toast("रद्द किया गया — कोई बदलाव नहीं हुआ"); resolve(v); };
    ov.querySelector("[data-tac-ok]").onclick = () => done(true);
    ov.querySelector("[data-tac-cancel]").onclick = () => done(false);
    ov.onclick = (e) => { if (e.target === ov) done(false); };
  });
}
/* v98: modal text-input (native prompt() ka badal) + double-submit guard. */
function taPrompt(message, def = "", opts = {}) {
  return new Promise((resolve) => {
    const ov = document.createElement("div");
    ov.className = "pal-overlay";
    ov.innerHTML = `<div class="pal-sheet" role="dialog" aria-modal="true">
      <div class="pal-head"><b>${esc(opts.title || "लिखें • Enter")}</b></div>
      <p style="white-space:pre-line; line-height:1.6; margin:14px 0 8px">${esc(message)}</p>
      ${opts.multiline ? `<textarea data-tap-in rows="4" style="width:100%"></textarea>` : `<input data-tap-in style="width:100%" ${opts.type ? `type="${esc(opts.type)}"` : ""}>`}
      <button class="gold w-full mt-10" data-tap-ok>${esc(opts.okText || "✅ OK")}</button>
      <button class="light w-full mt-sm" data-tap-cancel>Cancel</button>
    </div>`;
    document.body.appendChild(ov);
    const inp = ov.querySelector("[data-tap-in]");
    inp.value = def == null ? "" : String(def);
    setTimeout(() => { try { inp.focus(); inp.select(); } catch (_) {} }, 30);
    const done = (v) => { ov.remove(); if (v === null) toast("रद्द किया गया — कोई बदलाव नहीं हुआ"); resolve(v); };
    ov.querySelector("[data-tap-ok]").onclick = () => done(inp.value);
    ov.querySelector("[data-tap-cancel]").onclick = () => done(null);
    ov.onclick = (e) => { if (e.target === ov) done(null); };
    inp.onkeydown = (e) => { if (e.key === "Enter" && !opts.multiline) done(inp.value); if (e.key === "Escape") done(null); };
  });
}
async function withBusy(btn, fn) {
  if (btn && btn.disabled) return;
  if (btn) btn.disabled = true;
  try { return await fn(); } finally { if (btn) btn.disabled = false; }
}
/* v101: form guard — submit tabhi chale jab zaroori fields sahi hon;
   Cancel/Clear form reset karta hai. Subject label me class ka naam
   taaki Hindi/Maths jaise duplicate naam alag dikhein; chapter
   dropdown chune subject se bandha (cascade). */
const fv = (id) => { const e = document.getElementById(id); return e ? String(e.value ?? "").trim() : ""; };
function guardForm(btn, fields, check) {
  const b = typeof btn === "string" ? document.getElementById(btn) : btn;
  if (!b) return () => {};
  const els = [];
  (fields || []).forEach(f => {
    if (typeof f !== "string") { if (f) els.push(f); return; }
    if (/^[.\[#]/.test(f)) document.querySelectorAll(f).forEach(e => els.push(e));
    else { const e = document.getElementById(f); if (e) els.push(e); }
  });
  const sync = () => { let ok = false; try { ok = !!check(); } catch (_) {} if (!b.dataset.busy) b.disabled = !ok; return ok; };
  els.forEach(e => { e.addEventListener("input", sync); e.addEventListener("change", sync); });
  sync();
  return sync;
}
function clearFields(ids) {
  (ids || []).forEach(id => {
    const e = typeof id === "string" ? document.getElementById(id) : id;
    if (!e) return;
    if (e.type === "checkbox" || e.type === "radio") e.checked = false;
    else if (e.type === "file") e.value = "";
    else if (e.tagName === "SELECT") e.selectedIndex = 0;
    else e.value = "";
    e.dispatchEvent(new Event("input", { bubbles: true }));
    e.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
const classNameById = (cid) => (myClasses.find(c => c.id === cid) || {}).name || "";
const subjLabel = (sj) => { const cn = classNameById(sj.class_id); return (cn ? cn + " \u2022 " : "") + sj.name; };
const subjDisplay = (sj) => sj.name + (sj.name_hi && sj.name_hi.trim().toLowerCase() !== String(sj.name).trim().toLowerCase() ? " \u2022 " + sj.name_hi : "");
function fillSubjectSelect(sel, subjects, classId, noneLabel) {
  if (!sel) return;
  const keep = sel.value;
  const list = (subjects || []).filter(x => !classId || x.class_id === +classId);
  sel.innerHTML = (noneLabel != null ? `<option value="">${esc(noneLabel)}</option>` : "") +
    list.map(x => `<option value="${x.id}">${esc(subjLabel(x))}</option>`).join("");
  if ([...sel.options].some(o => o.value === keep)) sel.value = keep;
}
function fillChapterSelect(sel, chapters, subjectId, noneLabel) {
  if (!sel) return;
  const keep = sel.value;
  if (!subjectId) {
    sel.innerHTML = `<option value="">\u2014 \u092a\u0939\u0932\u0947 \u0935\u093f\u0937\u092f \u091a\u0941\u0928\u0947\u0902 \u2014</option>`;
    sel.disabled = true; return;
  }
  sel.disabled = false;
  const list = (chapters || []).filter(c => c.subject_id === +subjectId);
  sel.innerHTML = (noneLabel != null ? `<option value="">${esc(noneLabel)}</option>` : "") +
    list.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
  if ([...sel.options].some(o => o.value === keep)) sel.value = keep;
}
/* plural, periodLabel, qtypeLabel, correctLabel, firstErr, friendlyErr live in js/core.js */
const isStaff = () => profile && (profile.role === "admin" || profile.role === "teacher");
/* v124 speed: coalesced in-memory TTL store for static curriculum/reference lists
   (subjects/chapters/staff_list/avatars ONLY — Fees, Attendance & Results are NEVER cached). */
const taCache = createTTLStore();
const taCached = (key, ttlMs, loader) => taCache.get(key, ttlMs, loader);
const taCacheClear = (prefix) => taCache.clear(prefix);
const runWhenIdle = (fn, fallbackMs = 140) => {
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(() => fn(), { timeout: 600 });
  else setTimeout(fn, fallbackMs);
};
let navSeq = 0; // v124: monotonic navigation token preventing stale async tab overwrites
const fetchSubjects = () => taCached("subjects", 180000, () =>
  sb.from("subjects").select("id,name,name_hi,class_id,sort_order").order("sort_order"));
const fetchChapters = () => taCached("chapters", 180000, () =>
  sb.from("chapters").select("id,name,name_hi,subject_id,sort_order").order("sort_order"));
async function subjectNameOf(subjectId) {
  if (!subjectId) return "";
  const { data } = await fetchSubjects();
  const sj = (data || []).find(x => x.id === subjectId);
  return sj ? sj.name + (sj.name_hi && sj.name_hi.trim().toLowerCase() !== sj.name.trim().toLowerCase() ? " \u2022 " + sj.name_hi : "") : "";
}
function showLoadError(title, retryFn, err) {
  $app.innerHTML = `<div class="card"><h3>${esc(title)}</h3><p class="muted">डेटा लोड नहीं हो पाया — इंटरनेट जाँचकर दोबारा प्रयास करें। यह खाली सूची नहीं है।${err ? `<br><span class="txt-sm">कारण: ${esc(friendlyErr(err))}</span>` : ""}</p><button class="gold w-full" id="loadRetry">Try Again</button></div>`;
  const b = document.getElementById("loadRetry"); if (b) b.onclick = retryFn;
}
const aiQuotaHit = (err) => !!err && err.context && err.context.status === 429;




/* ---------------- Own profile photo (v49) ----------------
   Shared by the student Profile page and the More page (where staff
   land). The picked file is auto-compressed in the browser, uploaded
   to the avatars bucket under the user's own folder (same pattern as
   the staff user-edit flow) and saved to profiles.photo_path. */
function getSignedAvatar(photoPath) {
  if (!photoPath) return Promise.resolve({ data: null });
  return taCached("avatar_self:" + photoPath, 25 * 60_000, () => sb.storage.from("avatars").createSignedUrl(photoPath, 3600));
}

async function uploadOwnPhoto(fileInput) {
  const f = fileInput && fileInput.files && fileInput.files[0];
  if (!f) { toast("Take or choose a photo first"); return false; }
  const file = await prepareUploadFile(f);
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  const path = `${me.id}/${Date.now()}.${ext}`;
  const { error: ue } = await sb.storage.from("avatars").upload(path, file, { upsert: true });
  if (ue) throw ue;
  const { error } = await sb.from("profiles").update({ photo_path: path }).eq("id", me.id);
  if (error) throw error;
  profile.photo_path = path;
  taCacheClear("avatar_self:");
  return true;
}


/* ---------------- Notifications ---------------- */
/* v99: notify functions status lautate hain — caller EK hi imaandaar
   toast dikhata hai (success tabhi jab notification gaya ho). */
async function notifyUsers(userIds, kind, title, body) {
  const rows = [...new Set(userIds || [])].filter(id => id && (!me || id !== me.id))
    .map(user_id => ({ user_id, kind, title, body: body || null }));
  if (!rows.length) return { ok: true, sent: 0, pushOk: true };
  try {
    const { error: nErr } = await sb.from("notifications").insert(rows);
    if (nErr) return { ok: false, sent: 0, pushOk: false, error: nErr };
    let pushOk = true;
    try {
      const { data: pData, error: pErr } = await sb.functions.invoke("push", { body: { action: "send", user_ids: rows.map(r => r.user_id), title, body: body || "" } });
      if (pErr || (pData && pData.sent === 0 && pData.devices > 0)) pushOk = false;
    } catch (_) { pushOk = false; }
    return { ok: true, sent: rows.length, pushOk };
  } catch (e) { return { ok: false, sent: 0, pushOk: false, error: e }; }
}
async function notifyClassStudents(classId, kind, title, body) {
  if (!classId) return { ok: true, sent: 0, pushOk: true };
  const { data, error } = await sb.from("enrollments").select("user_id").eq("class_id", classId);
  if (error) return { ok: false, sent: 0, pushOk: false, error };
  return notifyUsers((data || []).map(e => e.user_id), kind, title, body);
}
/* Caller helper: ek hi toast — kaam hua + notification sthiti. */
function toastWithNotify(okMsg, nres) {
  if (!nres || nres.ok) {
    if (nres && nres.sent > 0 && !nres.pushOk) toast(okMsg + " — ⚠️ phone push नहीं गया, app में सूचना मिल जाएगी", 5000);
    else toast(okMsg);
  } else toast("⚠️ काम हो गया, पर सूचना नहीं भेजी जा सकी — छात्रों को खुद बता दें", 5500);
}
async function refreshBell() {
  const badge = document.getElementById("bellBadge");
  if (!badge || !me) return;
  const { count } = await sb.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", me.id).eq("is_read", false);
  if (count) { badge.textContent = count > 99 ? "99+" : count; badge.classList.remove("hidden"); }
  else badge.classList.add("hidden");
}

/* ---------------- Phone push (Web Push, v20) ---------------- */
if ("serviceWorker" in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js").then((reg) => { try { reg.update(); } catch (e) {} }).catch(() => {}); // v118: naya SW turant check (reload niyam wahi)
  // v90 (M13): naya version aaye to batao; test ke beech reload kabhi nahi.
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || window.__taReloaded) return;
    if (window.__taRunActive) { toast("🔄 App ka naya version taiyaar hai — test ke baad app dobara kholein", 6000); return; }
    window.__taReloaded = true; location.reload();
  });
}
const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
function urlB64ToUint8Array(b64) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}
let pushVerified = false; // v90 (M1): ON tabhi jab subscription DB me save ho
async function savePushSub(sub) {
  const j = sub.toJSON();
  if (!j.endpoint || !j.keys) return false;
  const { error } = await sb.from("push_subscriptions").upsert(
    { user_id: me.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_agent: navigator.userAgent.slice(0, 200) },
    { onConflict: "endpoint" });
  return !error;
}
async function syncPush() {
  try {
    if (!pushSupported() || Notification.permission !== "granted") { pushVerified = false; return false; }
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const { data } = await sb.functions.invoke("push", { body: { action: "config" } });
      if (!data?.publicKey) { pushVerified = false; return false; }
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(data.publicKey) });
    }
    pushVerified = await savePushSub(sub);
    return pushVerified;
  } catch (_) { pushVerified = false; return false; }
}
async function enablePush() {
  if (!pushSupported()) { toast("Phone notifications don't work in this browser — open in Chrome"); return; }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") { toast("Notification permission not granted — allow it in browser settings"); return; }
  const okPush = await syncPush();
  toast(okPush ? "📲 Phone notifications are on!" : "⚠️ Permission मिल गई पर notification save नहीं हुआ — दोबारा try करें", 4500);
  if (tab === "notif") renderNotifs();
}
/* ---------------- Splash (v124 instant-dismiss on first paint) ---------------- */
const hideSplash = () => {
  try { sessionStorage.setItem("ta_splashed", "1"); } catch (_) {}
  const s = document.getElementById("splash");
  if (!s || s.classList.contains("gone")) return;
  s.classList.add("gone");
  setTimeout(() => s.remove(), 260);
};
setTimeout(hideSplash, 1200);

const roleName = (r) => ({admin:"Admin", teacher:"Teacher", student:"Student", parent:"Parent"}[r] || r);

/* ---------------- Auth screens ---------------- */
let authRole = "student";
function renderAuth(mode = "login") {
  hideSplash();
  document.body.classList.add("auth-mode");
  $tabbar.classList.add("hidden"); $logout.classList.add("hidden"); if ($bell) $bell.classList.add("hidden"); if ($cmdBtn) $cmdBtn.classList.add("hidden");
  const roleTabs = `
    <div class="role-tabs" id="roleTabs">
      ${[["student", "Student"], ["teacher", "Teacher"], ["admin", "Admin"]].map(([r, l]) => `<button type="button" class="rtab ${authRole === r ? "on" : ""}" data-role="${r}">${l}</button>`).join("")}
    </div>`;
  $app.innerHTML = `
    <div class="auth-wrap">
      <div class="auth-brand">
        <img src="icon.svg?v=31" alt="Target Academy logo" class="auth-logo brand-logo" data-zoom="icon.svg?v=31">
        <h1 class="ab-name">Target Academy</h1>
        <div class="ab-sub">Manikpur, Gopalganj</div>
      </div>
      <div class="card auth-card">
        <h3 class="auth-h">${mode === "login" ? "Login" : "Create Account"}</h3>
        ${roleTabs}
        ${mode === "signup" ? `<label>Full Name</label><input id="f_name" autocomplete="name" placeholder="e.g. Ravi Kumar">` : ""}
        <label>Email</label>
        <input id="f_email" type="email" autocomplete="email" placeholder="you@example.com">
        <label>Password</label>
        <div class="pw-wrap"><input id="f_pass" type="password" autocomplete="${mode === "login" ? "current-password" : "new-password"}" placeholder="••••••••"><button type="button" class="pw-eye" id="pwEye" aria-label="Show password">👁️</button></div>
        ${mode === "login" ? `<div class="auth-row"><span class="muted txt-sm">You will stay logged in</span><button type="button" class="link" id="authForgot">Forgot Password?</button></div>` : ""}
        <div class="error" id="authErr"></div>
        <button class="gold w-full" id="authGo">${mode === "login" ? "Login" : "Create Account"}</button>
        <div class="auth-or"><span>or</span></div>
        <button type="button" class="btn-outline w-full" id="authSwap">${mode === "login" ? "Create Account" : "Login"}</button>
        <p class="muted mt-md ta-center txt-xs">New account will be created as a student.</p>
      </div>
    </div>`;
  applyBrandLogo();
  $app.querySelectorAll(".rtab").forEach(b => b.onclick = () => { authRole = b.dataset.role; renderAuth(mode); });
  document.getElementById("pwEye").onclick = () => { const p = document.getElementById("f_pass"); p.type = p.type === "password" ? "text" : "password"; };
  document.getElementById("authSwap").onclick = () => renderAuth(mode === "login" ? "signup" : "login");
  const forgot = document.getElementById("authForgot");
  if (forgot) forgot.onclick = async () => {
    const email = document.getElementById("f_email").value.trim();
    const err = document.getElementById("authErr");
    if (!email) { err.textContent = "पहले अपना ईमेल लिखें"; return; }
    err.textContent = "";
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if (error) { err.textContent = error.message; return; }
    toast("📧 पासवर्ड बदलने का लिंक आपके ईमेल पर भेज दिया गया है");
  };
  document.getElementById("authGo").onclick = async () => {
    const email = document.getElementById("f_email").value.trim();
    const pass = document.getElementById("f_pass").value;
    const err = document.getElementById("authErr");
    err.textContent = "";
    try {
      if (mode === "signup") {
        const name = document.getElementById("f_name").value.trim();
        if (!name) throw new Error("कृपया अपना पूरा नाम लिखें");
        const { error } = await sb.auth.signUp({ email, password: pass, options: { data: { full_name: name } } });
        if (error) throw error;
        toast("Account created! Now log in (if email confirmation is asked, check your inbox)");
        renderAuth("login");
      } else {
        pendingRoleHint = authRole;
        const { error } = await sb.auth.signInWithPassword({ email, password: pass });
        if (error) throw error;
        await boot();
      }
    } catch (e) { pendingRoleHint = null; err.textContent = e.message; }
  };
}

/* ---------------- Boot / session (v124 zero-waterfall fast boot) ---------------- */
async function boot() {
  applyBrandLogo();
  // v93: session phone se turant (localStorage) — getUser ka network
  // round-trip boot se hata. Session na ho to getUser se pakka karo.
  let sessUser = null;
  try { const { data: sess } = await sb.auth.getSession(); sessUser = sess?.session?.user || null; } catch (_) {}
  if (sessUser) {
    me = sessUser;
    // v124: paint instant dashboard skeleton & clear splash in <50ms while profile loads
    document.body.classList.remove("auth-mode");
    $app.innerHTML = skeletonHTML("dashboard");
    hideSplash();
  } else {
    const { data } = await sb.auth.getUser();
    me = data?.user || null;
  }
  if (!me) { renderAuth("login"); return; }
  // v124: profile + classes + enrollments + static subjects warmup in 1 parallel burst
  const [{ data: prof, error }, { data: cls }, { data: enr }] = await Promise.all([
    sb.from("profiles").select("id,full_name,role,phone,photo_path,roll_number,session,created_at,is_active").eq("id", me.id).single(),
    sb.from("classes").select("id,name,sort_order").is("archived_at", null).order("sort_order"),
    sb.from("enrollments").select("class_id").eq("user_id", me.id),
    fetchSubjects().catch(() => null),
  ]);
  if (error || !prof) {
    // v93: session expire ho gaya ho to login screen, galat error nahi
    const { data: chkUser } = await sb.auth.getUser();
    if (!chkUser?.user) { me = null; renderAuth("login"); return; }
    // v89: suspended user ki profile restrictive policy se padhi nahi jaati,
    // isliye pehle chhote RPC se pakka karo ki khata band hai ya profile gayab.
    const { data: acctActive } = await sb.rpc("ta_my_account_active");
    if (acctActive === false) {
      $logout.classList.remove("hidden");
      $app.innerHTML = `<div class="card"><h3>खाता बंद है • Account suspended</h3><p class="muted">यह खाता अभी बंद है। कृपया Academy से संपर्क करें।</p><button class="gold mt-sm" id="suspLogout">🚪 Logout</button></div>`;
      const sb2 = document.getElementById("suspLogout");
      if (sb2) sb2.onclick = async () => { await sb.auth.signOut(); location.reload(); };
      return;
    }
    $logout.classList.remove("hidden");
    $app.innerHTML = `<div class="card"><h3>Profile not found</h3><p class="muted">इस खाते की प्रोफ़ाइल नहीं मिली। कृपया Academy से संपर्क करें या दूसरे खाते से लॉगिन करें।</p><button class="gold mt-sm" id="pnfLogout">🚪 Logout / Login Again</button></div>`;
    const b = document.getElementById("pnfLogout");
    if (b) b.onclick = async () => { await sb.auth.signOut(); location.reload(); };
    return;
  }
  profile = prof;
  if (profile.is_active === false) {
    $logout.classList.remove("hidden");
    $app.innerHTML = `<div class="card"><h3>\u0916\u093e\u0924\u093e \u092c\u0902\u0926 \u0939\u0948 \u2022 Account suspended</h3><p class="muted">\u092f\u0939 \u0916\u093e\u0924\u093e \u0905\u092d\u0940 \u092c\u0902\u0926 \u0939\u0948\u0964 \u0915\u0943\u092a\u092f\u093e Academy \u0938\u0947 \u0938\u0902\u092a\u0930\u094d\u0915 \u0915\u0930\u0947\u0902\u0964</p><button class="gold mt-sm" id="suspLogout">\ud83d\udeaa Logout</button></div>`;
    const b2 = document.getElementById("suspLogout");
    if (b2) b2.onclick = async () => { await sb.auth.signOut(); location.reload(); };
    return;
  }
  if (pendingRoleHint) {
    if (profile.role !== pendingRoleHint) toast("यह खाता " + ({ student: "छात्र", teacher: "शिक्षक", admin: "एडमिन", parent: "अभिभावक" }[profile.role] || profile.role) + " के रूप में है — उसी से लॉगिन हो गया है");
    pendingRoleHint = null;
  }
  myClasses = cls || [];
  if (!isStaff()) {
    // Students/parents: ONLY the classes they are enrolled in exist for them
    // (class-specific tests, notes, timetable, live classes, homework…).
    const mine = new Set((enr || []).map(e => e.class_id));
    myClasses = myClasses.filter(c => mine.has(c.id));
  }
  $logout.classList.remove("hidden");
  if ($cmdBtn) { $cmdBtn.classList.remove("hidden"); $cmdBtn.onclick = () => openCommandPalette(); }
  if ($bell) { $bell.classList.remove("hidden"); $bell.onclick = () => { tab = "notif"; renderShell(); }; }
  hideSplash();
  // Fire visible screen FIRST so Dashboard gets 100% of network priority
  renderShell();
  // Defer non-critical background work (bell count, realtime, push, static chapters warmup)
  runWhenIdle(() => {
    if (!me) return;
    if ($bell) refreshBell();
    subscribeRealtime(sb, me.id, (n) => { refreshBell(); toast("🔔 " + ((n && n.title) || "नई सूचना")); });
    watchSnapshots($app, () => ({ userId: me && me.id, tab, view: curView, online: navigator.onLine !== false }));
    syncPush().then(() => { if (tab === "profile" || tab === "notif") renderShell(); });
    fetchChapters().catch(() => null);
  });
}

/* v123: Spotlight Quick Jump Command Palette (Ctrl+K / Cmd+K / Topbar 🔍) */
function openCommandPalette() {
  if (!me || !profile || run || document.getElementById("taCmdOverlay")) return;
  const staff = isStaff();
  const isAdmin = profile.role === "admin";
  const items = [
    { ic: "🏠", label: "Dashboard • होम", kw: "home dashboard मुख्य", go: () => { tab = "home"; renderShell(); } },
    { ic: "📚", label: "Study • अध्ययन सामग्री", kw: "study notes pdf video chapter नोट्स", go: () => { tab = "study"; renderShell(); } },
    { ic: "📝", label: "Tests • ऑनलाइन टेस्ट", kw: "tests exam quiz practice टेस्ट परीक्षा", go: () => { tab = "tests"; renderShell(); } },
    { ic: "💰", label: "Fees • फ़ीस प्रबंधन", kw: "fees payment due receipt फ़ीस बकाया", go: () => { tab = "fees"; renderShell(); } },
    ...(staff ? [
      { ic: "➕", label: "New Fee • नई फ़ीस बनाएँ", kw: "create fee new billing नई फ़ीस", go: () => { feeAdminTab = "create"; tab = "fees"; renderShell(); } },
      { ic: "🛠️", label: "Manage • कक्षा व प्रश्न बैंक", kw: "manage classes question bank notice", go: () => { tab = "manage"; renderShell(); } },
      { ic: "✏️", label: "Grading • उत्तर जाँच", kw: "grading check subjective marks जाँच", go: () => { tab = "grading"; renderShell(); } },
    ] : []),
    ...(isAdmin ? [
      { ic: "👥", label: "Users • छात्र व स्टाफ़", kw: "users students add student छात्र", go: () => { tab = "users"; renderShell(); } },
    ] : []),
    { ic: "✅", label: "Attendance • उपस्थिति", kw: "attendance present absent उपस्थिति", go: () => { tab = "attendance"; renderShell(); } },
    { ic: "📒", label: "Homework • गृहकार्य", kw: "homework assignment गृहकार्य", go: () => { tab = "homework"; renderShell(); } },
    { ic: "📺", label: "Live Class • लाइव कक्षा", kw: "live class meet लाइव", go: () => { tab = "live"; renderShell(); } },
    { ic: "🗓️", label: "Timetable • समय-सारणी", kw: "timetable schedule समय", go: () => { tab = "timetable"; renderShell(); } },
    { ic: "❓", label: "Doubts • प्रश्न व संदेह", kw: "doubts ask question सवाल", go: () => { tab = "doubts"; renderShell(); } },
    { ic: "🤖", label: "AI Tutor • एआई शिक्षक", kw: "ai tutor helper chat एआई", go: () => { tab = "tutor"; renderShell(); } },
    { ic: "🎬", label: "Video Studio • वीडियो स्टूडियो", kw: "video studio youtube mcq", go: () => { tab = "studio"; renderShell(); } },
    { ic: "🏆", label: "Leaderboard • लीडरबोर्ड", kw: "leaderboard rank top रैंक", go: () => { tab = "top"; renderShell(); } },
    { ic: "🔔", label: "Notices • सूचनाएँ", kw: "notices notifications bell सूचना", go: () => { tab = "notif"; renderShell(); } },
    { ic: "🌗", label: "Toggle Dark / Light Mode", kw: "theme dark light mode थीम डार्क", go: () => { const tb = document.getElementById("themeBtn"); if (tb) tb.click(); } },
    { ic: staff ? "☰" : "👤", label: staff ? "More • अन्य सेटिंग्स" : "Profile • प्रोफ़ाइल", kw: "profile account more settings प्रोफ़ाइल", go: () => { tab = staff ? "more" : "profile"; renderShell(); } },
  ];
  const ov = document.createElement("div");
  ov.id = "taCmdOverlay";
  ov.className = "cmd-overlay";
  ov.innerHTML = `<div class="cmd-dialog" role="dialog" aria-modal="true" aria-label="Quick Jump">
    <div class="cmd-head">
      <span aria-hidden="true">🔍</span>
      <input type="search" id="taCmdInput" placeholder="कहीं भी तुरंत जाएँ — Fees, Tests, Study, Dark Mode…" autocomplete="off">
      <button type="button" class="cmd-esc" id="taCmdClose">ESC</button>
    </div>
    <div class="cmd-list" id="taCmdList"></div>
    <div class="cmd-foot"><span>↑↓ चुनें • Enter खोलें</span><span>Target Academy Quick Jump</span></div>
  </div>`;
  document.body.appendChild(ov);
  const inp = ov.querySelector("#taCmdInput");
  const list = ov.querySelector("#taCmdList");
  let activeIdx = 0;
  let shown = items;
  const close = () => { document.removeEventListener("keydown", onKey); ov.remove(); };
  const runSel = (idx) => { const it = shown[idx]; if (!it) return; close(); it.go(); };
  const paint = () => {
    const q = (inp.value || "").trim().toLowerCase();
    shown = q ? items.filter(it => (it.label + " " + it.kw).toLowerCase().includes(q)) : items;
    if (activeIdx >= shown.length) activeIdx = 0;
    list.innerHTML = shown.length ? shown.map((it, i) => `
      <button type="button" class="cmd-item ${i === activeIdx ? "on" : ""}" data-cidx="${i}">
        <span class="cmd-item-l"><span class="cmd-item-ic">${it.ic}</span><span>${esc(it.label)}</span></span>
        <span class="cmd-item-sub">↵</span>
      </button>`).join("") : `<div class="muted ta-center my-6">कोई मिलान नहीं मिला</div>`;
    list.querySelectorAll("[data-cidx]").forEach(b => {
      b.onclick = () => runSel(+b.dataset.cidx);
      b.onmouseenter = () => { activeIdx = +b.dataset.cidx; list.querySelectorAll("[data-cidx]").forEach((x, j) => x.classList.toggle("on", j === activeIdx)); };
    });
  };
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (e.key === "ArrowDown" && shown.length) { e.preventDefault(); activeIdx = (activeIdx + 1) % shown.length; paint(); return; }
    if (e.key === "ArrowUp" && shown.length) { e.preventDefault(); activeIdx = (activeIdx - 1 + shown.length) % shown.length; paint(); return; }
    if (e.key === "Enter" && shown.length) { e.preventDefault(); runSel(activeIdx); }
  };
  document.addEventListener("keydown", onKey);
  inp.oninput = () => { activeIdx = 0; paint(); };
  ov.querySelector("#taCmdClose").onclick = close;
  ov.onclick = (e) => { if (e.target === ov) close(); };
  paint();
  setTimeout(() => inp.focus(), 10);
}
window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === "k") {
    if (!me || !profile || run) return;
    e.preventDefault();
    const open = document.getElementById("taCmdOverlay");
    if (open) open.remove();
    else openCommandPalette();
  }
});
async function taLogoutCleanup() {
  try { unsubscribeRealtime(sb); clearSnapshots(); } catch (_) {}
  try { taCache.clear(); pickerCache.clear(); testsDataCache = null; notifDataCache = null; liveDataCache = null; hwDataCache = null; doubtsDataCache = null; studyDataCache = null; } catch (_) {}
  try { if (tutorAbortCtrl) { tutorAbortCtrl.abort(); tutorAbortCtrl = null; } tutorBusy = false; pendingAiDoubtIds.clear(); tutorChat = []; tutorWeak = []; tutorWeakLoaded = false; tutorPhoto = null; hwSubmitId = null; hwOpenId = null; hwFilterStatus = "all"; feesTab = "monthly"; attMonth = null; attMarks = {}; attSaved = {}; annFilter = "सभी"; doubtTab = "open"; doubtDraft = ""; hwDrafts = {}; tutorDraft = ""; Object.keys(gradingTyped).forEach(k => delete gradingTyped[k]); } catch (_) {}
  try { Object.keys(localStorage).filter(k => k.startsWith("ta_ans_") || k.startsWith("ta_lastq_") || k.startsWith("ta_snap_")).forEach(k => localStorage.removeItem(k)); } catch (_) {}
  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg && await reg.pushManager.getSubscription();
      if (sub) { await sb.from("push_subscriptions").delete().eq("endpoint", sub.endpoint); await sub.unsubscribe(); }
    }
  } catch (_) {}
}
$logout.onclick = async () => { window.__taSigningOut = true; await taLogoutCleanup(); await sb.auth.signOut(); location.reload(); };
/* v99: class add/rename/archive/restore ke baad myClasses taaza karo —
   warna Fees/Users/QBank dropdown reload tak purane rehte the. */
async function refreshMyClasses() {
  try {
    const [{ data: cls }, { data: enr }] = await Promise.all([
      sb.from("classes").select("id,name,sort_order").is("archived_at", null).order("sort_order"),
      sb.from("enrollments").select("class_id").eq("user_id", me.id),
    ]);
    if (!cls) return;
    myClasses = cls;
    if (!isStaff()) { const mine = new Set((enr || []).map(e => e.class_id)); myClasses = myClasses.filter(c => mine.has(c.id)); }
  } catch (_) {}
}

/* ---------------- Shell + tabs ---------------- */
const TABHEAD = {
  study: ["📚", "Study Material", "नोट्स, PDF व वीडियो"],
  tests: ["📝", "Tests", "अभ्यास व परीक्षाएँ"],
  fees: ["💰", "Fees", "रिकॉर्ड व भुगतान"],
  doubts: ["❓", "Doubts", "सवाल-जवाब"],
  tutor: ["✨", "AI Tutor", "कदम-दर-कदम समझें"],
  live: ["📺", "Live Class", "ऑनलाइन कक्षाएँ"],
  top: ["🏆", "Leaderboard", "टॉप छात्र"],
  homework: ["📒", "Homework", "आज के कार्य"],
  attendance: ["✅", "Attendance", "दैनिक रिकॉर्ड"],
  timetable: ["🗓️", "Timetable", "कक्षा का समय"],
  notif: ["🔔", "Notifications", "ताज़ा अपडेट"],
  manage: ["🛠️", "Manage", "कक्षा, विषय व प्रश्न"],
  users: ["👥", "Users", "छात्र व शिक्षक"],
  studio: ["🎬", "Video Studio", "YouTube → नोट्स व MCQ"],
};
function setPageHead() {
  const ph = document.getElementById("pagehead");
  if (!ph) return;
  const h = TABHEAD[tab];
  if (h) {
    ph.className = "pagehead";
    const showBack = BACK_TABS.includes(tab);
    ph.innerHTML = `${showBack ? `<button type="button" class="ph-back" id="phBack" aria-label="Back">‹</button>` : ""}<div class="ph-ic">${h[0]}</div><div style="min-width:0"><div class="ph-t">${h[1]}</div><div class="ph-s">${h[2]}</div></div>`;
    ph.style.animation = "none"; void ph.offsetWidth; ph.style.animation = "";
    const bb = document.getElementById("phBack");
    if (bb) bb.onclick = () => { tab = (tabOrigin && tabOrigin !== tab) ? tabOrigin : "home"; renderShell(); };
  } else ph.className = "hidden";
}
function hidePageHead() {
  const ph = document.getElementById("pagehead");
  if (ph) ph.className = "hidden";
}
function prefetchTabMeta(t) {
  if (!me || navigator.onLine === false) return;
  // Static curriculum reference metadata ONLY (Fees, Attendance & Results are NEVER prefetched/cached).
  if (["study", "tests", "doubts", "timetable", "manage", "studio", "home"].includes(t)) {
    fetchSubjects().catch(() => null);
    if (["study", "tests", "manage", "studio"].includes(t)) fetchChapters().catch(() => null);
  }
}
function renderShell() {
  navSeq++;
  const tabChanged = lastTab !== null && tab !== lastTab;
  if (lastTab === null) { try { history.replaceState({ tab }, ""); } catch (e) {} }
  else if (tab !== lastTab && !navFromPop) { try { history.pushState({ tab }, ""); } catch (e) {} }
  // v100: origin yaad rakho. Sub-page se doosre sub-page par jaane par
  // origin nahi badalta (warna back loop ban jata); main section
  // (Home/Profile/More/...) se khulne par wahi origin banta hai.
  if (tabChanged && !navFromPop && BACK_TABS.includes(tab) && !BACK_TABS.includes(lastTab)) tabOrigin = lastTab;
  lastTab = tab; navFromPop = false; curView = "tab";
  if (tabChanged) window.scrollTo({ top: 0 });
  if (tab !== "manage") qEditId = null; // v98: stale edit state tab chhodne par saaf
  const tabs = [
    { id: "home", ic: "🏠", label: "Dashboard" },
    { id: "study", ic: "📚", label: "Study" },
    { id: "tests", ic: "📝", label: "Test" },
    { id: "fees", ic: "💰", label: "Fees" },
    ...(isStaff() ? [{ id: "manage", ic: "🛠️", label: "Manage" }] : []),
    ...(profile.role === "admin" ? [{ id: "users", ic: "👥", label: "Users" }] : []),
    { id: "more", ic: "☰", label: "More" },
  ];
  document.body.classList.remove("auth-mode");
  const staffBar = [
    ["home", "🏠", "Dashboard"],
    ...(profile.role === "admin" ? [["users", "👥", "Students"]] : []),
    ["manage", "🛠️", "Manage"],
    ["fees", "💰", "Fees"],
    ["more", "☰", "More"],
  ];
  const staffBarIds = staffBar.map(([id]) => id);
  // v99: sub-section (live/homework/fees/...) par sahi parent tab highlight
  // v100: back-wale sub-page par highlight bhi origin (Home/Profile) ka.
  const navParent = (BACK_TABS.includes(tab) && ["home", "profile"].includes(tabOrigin)) ? tabOrigin
    : { live: "home", homework: "home", attendance: "home", top: "home", notif: "home", timetable: "home", fees: "profile", doubts: "profile", more: "profile", studio: "profile" }[tab] || tab;
  const navHTML = !isStaff()
    ? [["home", "🏠", "Home"], ["study", "📚", "Study"], ["tests", "📝", "Tests"], ["tutor", "🤖", "AI Tutor"], ["profile", "👤", "Profile"]].map(([id, ic, label]) => `<button data-tab="${id}" class="${navParent === id ? "active" : ""}"><span class="ic">${ic}</span>${label}</button>`).join("")
    : staffBar.map(([id, ic, label]) => `<button data-tab="${id}" class="${tab === id || (id === "more" && !staffBarIds.includes(tab)) ? "active" : ""}"><span class="ic">${ic}</span>${label}</button>`).join("");
  const extraTabs = [
    { id: "doubts", ic: "❓", label: "Doubts" },
    { id: "tutor", ic: "🤖", label: "AI Tutor" },
    { id: "live", ic: "📺", label: "Live Class" },
    { id: "top", ic: "🏆", label: "Leaderboard" },
    { id: "homework", ic: "📒", label: "Homework" },
    { id: "attendance", ic: "✅", label: "Attendance" },
    { id: "timetable", ic: "🗓️", label: "Timetable" },
    { id: "studio", ic: "🎬", label: "Video Studio" },
    { id: "grading", ic: "✏️", label: "Grading" },
  ];
  const byId = {};
  [...tabs, ...extraTabs].forEach(t => { byId[t.id] = t; });
  const sideGroups = [
    ["Main", ["home", "study", "tests", "fees"]],
    ["Learn", ["homework", "live", "timetable", ...(isStaff() ? [] : ["studio"])]],
    ["Help & Progress", ["doubts", "tutor", "top", "attendance"]],
    ...(isStaff() ? [["Staff", ["manage", "grading", "studio", ...(profile.role === "admin" ? ["users"] : [])]]] : []),
    ["Account", ["more"]],
  ];
  const sideHTML = sideGroups.map(([label, ids]) => {
    const btns = ids.map(id => byId[id]).filter(Boolean).map(t => `<button data-tab="${t.id}" class="${tab === t.id ? "active" : ""}"><span class="ic">${t.ic}</span>${t.label}</button>`).join("");
    return btns ? `<div class="side-group">${label}</div>${btns}` : "";
  }).join("");
  $tabbar.innerHTML = navHTML;
  $tabbar.classList.remove("hidden");
  const wireNavBtn = (b) => {
    const target = b.dataset.tab;
    b.onclick = () => { if (tab === target && curView === "tab") return; tab = target; renderShell(); };
    b.addEventListener("pointerdown", () => prefetchTabMeta(target), { passive: true });
    b.addEventListener("mouseenter", () => prefetchTabMeta(target), { passive: true });
  };
  const $sidenav = document.getElementById("sidenav");
  if ($sidenav) {
    $sidenav.innerHTML = sideHTML;
    $sidenav.querySelectorAll("button").forEach(wireNavBtn);
  }
  $tabbar.querySelectorAll("button").forEach(wireNavBtn);
  setPageHead();
  if (navigator.onLine === false) {
    const snap = loadSnapshot(me.id, tab);
    if (snap) {
      const when = new Date(snap.t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
      $app.innerHTML = `<div class="offline-snap-note">📡 ऑफ़लाइन — ${when} को सेव किया गया डेटा दिख रहा है</div>${snap.html}`;
      return;
    }
  }
  ({ home: renderHome, study: renderStudy, tests: renderTests, fees: isStaff() ? renderFeesPage : renderFeesStudent, doubts: renderDoubts, tutor: renderTutor, live: renderLive, top: renderTop, notif: renderNotifs, homework: renderHomework, attendance: renderAttendance, timetable: renderTimetable, manage: renderManage, users: renderUsers, studio: renderStudio, grading: renderGrading, more: renderMore, profile: renderProfile }[tab] || renderHome)();
  linkLabelsSoon();
}

/* ---------------- Home (EduPlus-style dashboard) ---------------- */
function subjStyle(name = "") {
  const n = name.toLowerCase();
  if (n.includes("math") || n.includes("गणित")) return { i: "π", c: "#7c3aed" };
  if (n.includes("phys") || n.includes("भौतिक")) return { i: "⚛", c: "#16a34a" };
  if (n.includes("chem") || n.includes("रसायन")) return { i: "🧪", c: "#ea580c" };
  if (n.includes("bio") || n.includes("जीव")) return { i: "🌿", c: "#059669" };
  if (n.includes("eng")) return { i: "A", c: "#dc2626" };
  if (n.includes("hindi") || n.includes("हिन्दी") || n.includes("हिंदी")) return { i: "अ", c: "#b45309" };
  if (n.includes("social") || n.includes("sst") || n.includes("सामाजिक")) return { i: "🌍", c: "#0891b2" };
  if (n.includes("comp") || n.includes("कंप्यूटर")) return { i: "💻", c: "#4f46e5" };
  if (n.includes("sanskrit") || n.includes("संस्कृत")) return { i: "ॐ", c: "#be185d" };
  if (n.includes("sci") || n.includes("विज्ञान")) return { i: "🔬", c: "#0d9488" };
  return { i: "📘", c: "#17457f" };
}
function wireQA() {
  $app.querySelectorAll("[data-go]").forEach(el => el.onclick = () => { tab = el.dataset.go; renderShell(); });
}

/* ---------------- Class 12 Final Exam countdown (v69) ----------------
   Student home banner: live countdown to the Bihar Board Intermediate
   final exam, 1 February 2027 00:00 IST. Days use Math.ceil so the
   "days to go" number matches calendar days (73 on 20 Nov 2026);
   hours/minutes/seconds tick live within the current day. Once the
   exam starts the banner switches to a best-wishes state. */
const EXAM_CD_TARGET = new Date("2027-02-01T00:00:00+05:30").getTime();
let examCdTimer = null;
function examCdParts() {
  const diff = EXAM_CD_TARGET - Date.now();
  if (diff <= 0) return null;
  return {
    d: Math.ceil(diff / 86400000),
    h: Math.floor((diff % 86400000) / 3600000),
    m: Math.floor((diff % 3600000) / 60000),
    s: Math.floor((diff % 60000) / 1000),
  };
}
function examCdHTML() {
  const p = examCdParts();
  if (!p) return `<div class="exam-cd done"><span class="ec-ic">🎉</span><div class="ec-tt"><div class="ec-title">Class 12 Final Exam Started</div><div class="ec-sub">All the Best! Give it your best shot.</div></div></div>`;
  return `<div class="exam-cd" id="examCd">
    <div class="ec-head"><span class="ec-ic">🎯</span><div class="ec-tt"><div class="ec-title">Class 12 Final Exam</div><div class="ec-sub">1 February 2027 • Bihar Board</div></div><span class="ec-badge">FINAL EXAM</span></div>
    <div class="ec-tiles">
      <div class="ec-tile"><div class="ec-num" id="ecD">${p.d}</div><div class="ec-lab">Days</div></div>
      <div class="ec-tile"><div class="ec-num" id="ecH">${String(p.h).padStart(2, "0")}</div><div class="ec-lab">Hours</div></div>
      <div class="ec-tile"><div class="ec-num" id="ecM">${String(p.m).padStart(2, "0")}</div><div class="ec-lab">Minutes</div></div>
      <div class="ec-tile"><div class="ec-num" id="ecS">${String(p.s).padStart(2, "0")}</div><div class="ec-lab">Seconds</div></div>
    </div>
    <div class="ec-foot">days to go — every day counts, keep revising!</div>
  </div>`;
}
function startExamCountdown() {
  if (examCdTimer) { clearInterval(examCdTimer); examCdTimer = null; }
  const tick = () => {
    const el = document.getElementById("examCd");
    if (!el) { clearInterval(examCdTimer); examCdTimer = null; return; }
    const p = examCdParts();
    if (!p) { el.outerHTML = examCdHTML(); clearInterval(examCdTimer); examCdTimer = null; return; }
    const set = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
    set("ecD", p.d); set("ecH", String(p.h).padStart(2, "0")); set("ecM", String(p.m).padStart(2, "0")); set("ecS", String(p.s).padStart(2, "0"));
  };
  examCdTimer = setInterval(tick, 1000);
}

async function renderHome() {
  const mySeq = navSeq;
  if (examCdTimer) { clearInterval(examCdTimer); examCdTimer = null; }
  $app.innerHTML = skeletonHTML("dashboard");
  if (!isStaff()) {
    // Phase 2: enrolments first, then class-scoped queries (previously the
    // whole subjects/tests/assignments/timetable tables were downloaded and
    // filtered in JS). Dead fetches removed: chapters, notes, materials and
    // content_progress were never read in this branch.
    // v93: enrolled classes boot me hi myClasses me hain — dobara query nahi
    const enrolledIds = myClasses.map(c => c.id);
    const inMyClasses = (qb) => enrolledIds.length ? qb.in("class_id", enrolledIds) : qb.eq("class_id", -1);
    const todayWd = new Date().getDay();
    const homeRes = await Promise.all([
      fetchSubjects(),
      // v129: Single live test_attempts query (previously 2 separate queries to the same table; never cached)
      sb.from("test_attempts").select("id,test_id,score,max_score,percent,passed,submitted_at,started_at,status").eq("student_id", me.id).order("started_at", { ascending: false }),
      sb.from("announcements").select("class_id,title,body,created_at,category").or(enrolledIds.length ? `class_id.is.null,class_id.in.(${enrolledIds.join(",")})` : "class_id.is.null").order("created_at", { ascending: false }).limit(4),
      inMyClasses(sb.from("live_classes").select("title,class_id,starts_at,meet_link").gte("starts_at", new Date(Date.now() - 2 * 3600 * 1000).toISOString()).order("starts_at", { ascending: true }).limit(10)),
      inMyClasses(sb.from("timetable_entries").select("class_id,subject_id,weekday,starts_at,ends_at").eq("weekday", todayWd)),
      sb.from("attendance").select("status").eq("student_id", me.id).order("on_date", { ascending: false }).limit(400),
      // v129: Only the 5 columns Home actually renders (cuts tests JSON payload ~62%)
      inMyClasses(sb.from("tests").select("id,class_id,subject_id,title,starts_at").eq("status", "published")),
      inMyClasses(sb.from("assignments").select("id,class_id").eq("status", "published")),
      sb.from("submissions").select("assignment_id,student_id").eq("student_id", me.id),
      sb.from("fee_records").select("amount,paid_amount").eq("student_id", me.id).is("deleted_at", null),
      getSignedAvatar(profile.photo_path),
    ]);
    if (mySeq !== navSeq) return;
    if (firstErr(...homeRes.slice(0, 10))) { showLoadError("🏠 Home", renderHome); return; }
    const [{ data: subjects }, { data: allAtts }, { data: anns }, { data: lives }, { data: tt }, { data: att }, { data: pubTests }, { data: assigns }, { data: subs }, { data: feeRecs }, { data: sg }] = homeRes;
    const liveAtts = (allAtts || []).filter(a => a.status === "in_progress");
    const attempts = (allAtts || []).filter(a => a.status !== "in_progress")
      .sort((a, b) => String(b.submitted_at || "").localeCompare(String(a.submitted_at || "")));
    // v81: sg upar wale Promise.all se aaya hai — koi alag wait nahi
    const greetPhoto = sg?.signedUrl || null;
    const myLives = (lives || []).filter(l => enrolledIds.includes(l.class_id)).slice(0, 3);
    const clsNames = myClasses.map(c => c.name).join(", ");
    const testById = {}; (pubTests || []).forEach(t => { testById[t.id] = t; });
    const subById = {}; (subjects || []).forEach(s => { subById[s.id] = s; });
    const todayTT = (tt || []).filter(e => enrolledIds.includes(e.class_id) && e.weekday === todayWd)
      .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));
    const attTotal = (att || []).length;
    const attPresent = (att || []).filter(r => r.status === "present").length;
    const attPct = attTotal ? Math.round((attPresent / attTotal) * 100) : null;
    const attemptedIds = new Set((attempts || []).map(a => a.test_id));
    const liveIds = new Set((liveAtts || []).map(a => a.test_id));
    // v128: Home ki "tests done" ginti Tests page ke Done jaisi hi —
    // submitted ho, adhura retake na ho, best attempt ki jaanch baaki na ho.
    // Pehle Home sirf submitted ginata tha, isliye 88/88 vs Done 83 jaisa
    // mel-na-khata aakda dikhta tha.
    let homePendingIds = new Set();
    try {
      const subIds = (attempts || []).map(a => a.id);
      if (subIds.length) {
        const { data: pendRows } = await sb.from("attempt_responses")
          .select("attempt_id").in("attempt_id", subIds)
          .is("is_correct", null).not("answer", "is", null);
        (pendRows || []).forEach(r => homePendingIds.add(r.attempt_id));
      }
    } catch (_) { /* jaanch-baaki na mile to submitted hi done gina jayega */ }
    if (mySeq !== navSeq) return;
    const bestAttOf = {};
    (attempts || []).forEach(a => { const b = bestAttOf[a.test_id]; if (!b || (+a.percent || 0) > (+b.percent || 0)) bestAttOf[a.test_id] = a; });
    const homeDoneCount = (pubTests || []).filter(t => bestAttOf[t.id] && !liveIds.has(t.id) && !homePendingIds.has(bestAttOf[t.id].id)).length;
    const upcoming = (pubTests || []).filter(t => enrolledIds.includes(t.class_id) && !attemptedIds.has(t.id) && !liveIds.has(t.id))
      .sort((a, b) => (a.starts_at ? new Date(a.starts_at).getTime() : Infinity) - (b.starts_at ? new Date(b.starts_at).getTime() : Infinity));
    const nextTest = upcoming[0] || null;
    const feeDue = (feeRecs || []).reduce((s, r) => s + Math.max(0, +r.amount - +r.paid_amount), 0);
    const hasFeeRecs = (feeRecs || []).length > 0; // v100: record hi nahi to "₹0 कोई बकाया नहीं" jhootha signal hai
    const mySubIds = new Set((subs || []).map(s => s.assignment_id));
    const hwPending = (assigns || []).filter(a => enrolledIds.includes(a.class_id) && !mySubIds.has(a.id)).length;
    const recent = (attempts || []).slice(0, 3);
    const pillFor = (p) => p >= 75 ? `<span class="pill green">Excellent</span>` : p >= 50 ? `<span class="pill green">Good</span>` : p >= 40 ? `<span class="pill gold">Fair</span>` : `<span class="pill red">Keep Practising</span>`;

    const mySubjList = (subjects || []).filter(s => enrolledIds.includes(s.class_id));
    $app.innerHTML = `
      <div class="pw-hero" id="dashHead" role="button">
        <div class="avatar">${greetPhoto ? `<img src="${greetPhoto}" alt="" loading="lazy" decoding="async">` : esc(((profile.full_name || "T").trim()[0] || "?").toUpperCase())}</div>
        <div class="flex-1-min">
          <div class="pw-hero-greet">Welcome 👋</div>
          <div class="pw-hero-name">${esc(profile.full_name)}</div>
          <div class="pw-hero-badges">
            <span class="pw-batch-pill">🎓 ${clsNames ? esc(clsNames) : "Target Academy"}</span>
            <span class="pw-batch-pill">⚡ ${homeDoneCount}/${(pubTests || []).length} tests done</span>
          </div>
        </div>
        <span class="pw-hero-chev">›</span>
      </div>
      ${(() => { const la = (liveAtts || []).find(a => testById[a.test_id]); if (!la) return ""; const lt = testById[la.test_id]; return `<div class="card card-warn"><div class="resume-row"><div class="flex-1-min"><div class="fw-700">⏳ Incomplete Test</div><div class="muted mt-4">${esc(lt.title)}</div></div><button type="button" class="gold small" data-resume-test="${lt.id}">▶ Continue</button></div></div>`; })()}
      ${mySubjList.length ? `
        <div class="pw-sec-head">
          <div class="pw-sec-title">My Subjects</div>
          <button type="button" class="pw-sec-more" data-go="study">View All ›</button>
        </div>
        <div class="pw-subj-grid">
          ${mySubjList.map(s => {
            const st = subjStyle(s.name);
            return `<div class="pw-subj-card" data-open-subj="${s.id}" style="--sc:${st.c}">
              <div class="pw-subj-ic">${st.i}</div>
              <div class="pw-subj-info">
                <div class="pw-subj-name">${esc(s.name)}</div>
              </div>
              <span class="pw-subj-chev" aria-hidden="true">›</span>
            </div>`;
          }).join("")}
        </div>` : ""}
      <div class="pw-sec-head">
        <div class="pw-sec-title">Quick Services</div>
      </div>
      <div class="pw-hub-grid">
        <div class="pw-hub-item" data-go="tutor"><div class="pw-hub-ic t-indigo">🤖</div><div class="pw-hub-lbl">AI Tutor</div></div>
        <div class="pw-hub-item" data-go="live"><div class="pw-hub-ic t-red">📺</div><div class="pw-hub-lbl">Live Class</div></div>
        <div class="pw-hub-item" data-go="homework"><div class="pw-hub-ic t-green">📒</div><div class="pw-hub-lbl">Homework</div>${hwPending ? `<span class="pw-hub-dot">${hwPending}</span>` : ""}</div>
        <div class="pw-hub-item" data-go="attendance"><div class="pw-hub-ic t-blue">✅</div><div class="pw-hub-lbl">Attendance</div></div>
        <div class="pw-hub-item" data-go="fees"><div class="pw-hub-ic t-amber">💰</div><div class="pw-hub-lbl">Fees</div></div>
        <div class="pw-hub-item" data-go="top"><div class="pw-hub-ic t-purple">🏆</div><div class="pw-hub-lbl">Top Rank</div></div>
      </div>
      ${examCdHTML()}
      ${streakCardHTML(me.id, { attemptsCount: attemptedIds.size, attPresent })}
      <div class="stile-grid">
        <div class="stile" data-go="timetable"><span class="si2 t-blue">📅</span><div class="sl">Today's Class</div><div class="sv">${todayTT.length ? todayTT.length : "0"}</div><div class="ssub">${todayTT.length ? esc(subById[todayTT[0].subject_id]?.name || "Class") + " • " + String(todayTT[0].starts_at || "").slice(0, 5) : "No class today"}</div></div>
        <div class="stile" data-go="tests"><span class="si2 t-indigo">📝</span><div class="sl">Tests</div><div class="sv">${nextTest ? (nextTest.starts_at ? new Date(nextTest.starts_at).toLocaleDateString("hi-IN", { day: "numeric", month: "short" }) : "Ready") : "—"}</div><div class="ssub">${nextTest ? esc(nextTest.title) : "All done"}</div></div>
        <div class="stile" data-go="attendance"><span class="si2 t-green">✅</span><div class="sl">Attendance</div><div class="sv">${attPct === null ? "—" : attPct + "%"}</div><div class="ssub">${attTotal ? attPresent + "/" + attTotal + " days" : "रिकॉर्ड नहीं"}</div></div>
        <div class="stile" data-go="fees"><span class="si2 t-amber">₹</span><div class="sl">Fees</div><div class="sv">${!hasFeeRecs ? "—" : feeDue > 0 ? "₹" + feeDue.toLocaleString("en-IN") : "₹0"}</div><div class="ssub" style="color:${!hasFeeRecs ? "var(--muted)" : feeDue > 0 ? "var(--bad)" : "var(--ok)"}; font-weight:700">${!hasFeeRecs ? "No record" : feeDue > 0 ? "Due" : "Clear ✓"}</div></div>
      </div>
      <div class="card"><h3>🏆 Recent Results</h3>
        ${recent.length ? recent.map(a => { const t = testById[a.test_id]; return `<div class="frow"><div class="fic" style="background:${a.passed ? "#e6f7f0" : "#fee2e2"}">${a.passed ? "🏆" : "📝"}</div>
          <div class="flex-1-min"><div class="ft">${esc(t?.title || "टेस्ट")}</div><div class="fs">${t?.subject_id && subById[t.subject_id] ? esc(subById[t.subject_id].name) + " • " : ""}${new Date(a.submitted_at).toLocaleDateString("hi-IN", { day: "numeric", month: "short" })}</div></div>
          <div style="text-align:right; flex:0 0 auto"><div style="font-weight:900; color:var(--ink)">${a.score}/${a.max_score}</div>${pillFor(+a.percent || 0)}${liveIds.has(a.test_id) ? `<div class="fs" style="color:var(--bad); font-weight:700">⏳ Incomplete attempt</div>` : ""}</div></div>`; }).join("") : emptyStateHTML("📝", "अभी कोई टेस्ट नहीं दिया है", "पहला टेस्ट देकर अपनी तैयारी की शुरुआत करें।")}
        <div class="row mt-md">
          <button data-go="tests">View All Tests ›</button>
          <button type="button" class="wa-btn" id="homeWaReport">📲 WhatsApp Report</button>
        </div>
      </div>
      ${myLives.length ? `<div class="card"><h3>📺 Upcoming Live Classes</h3>
        ${myLives.map(l => { const isLive = new Date(l.starts_at).getTime() <= Date.now(); return `<div class="frow"><div class="fic t-red">📺</div>
          <div class="flex-1"><div class="ft">${esc(l.title)}</div><div class="fs">${esc((myClasses.find(c => c.id === l.class_id) || {}).name || "")} • 🕐 ${new Date(l.starts_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</div></div>
          ${isLive ? `<button class="gold small" data-join="${esc(l.meet_link)}">▶ Join</button>` : `<span class="pill gold">Coming Soon</span>`}</div>`; }).join("")}
      </div>` : ""}
      <div class="card"><h3>📢 Updates & Notices</h3>
        <div class="hubrow" data-nav="homework"><span class="hic t-green">📒</span><span class="hub-tx"><span class="hub-t">Homework</span><span class="hub-d">${hwPending ? hwPending + " होमवर्क करना बाकी है" : "सारा होमवर्क पूरा है 🎉"}</span></span>${hwPending ? `<span class="pill gold">${hwPending} pending</span>` : ""}<span class="arr">›</span></div>
        ${(anns || []).slice(0, 2).map(a => `<div class="hubrow" data-nav="notif"><span class="hic t-amber">📢</span><span class="hub-tx"><span class="hub-t">${esc(a.title)}</span><span class="hub-d">${new Date(a.created_at).toLocaleDateString("hi-IN", { day: "numeric", month: "short" })}${a.body ? " • " + esc(a.body) : ""}</span></span><span class="pill ${annCatMeta[annCatOf(a)].pill}">${ANN_CAT_EN[annCatOf(a)] || annCatOf(a)}</span><span class="arr">›</span></div>`).join("")}
        ${!hwPending && !(anns || []).length ? `<p class="muted mt-4">कोई नया अपडेट नहीं है।</p>` : ""}
      </div>`;
    wireQA();
    $app.querySelectorAll("[data-resume-test]").forEach(b => b.onclick = async () => {
      const tid = +b.dataset.resumeTest;
      const lt0 = testById[tid]; if (!lt0) return;
      const { data: fullT } = await sb.from("tests").select("id,class_id,subject_id,title,starts_at,ends_at,status,total_marks,duration_minutes,max_attempts,instant_feedback,shuffle_questions,passing_percent,negative_marking").eq("id", tid).maybeSingle();
      const lt = fullT || lt0;
      const mine = [...(liveAtts || []).filter(a => a.test_id === lt.id), ...(attempts || []).filter(a => a.test_id === lt.id)];
      confirmStartTest(lt, mine);
    });
    startExamCountdown();
    $app.querySelectorAll("[data-open-subj]").forEach(el => el.onclick = () => {
      studySubjId = Number(el.dataset.openSubj) || null;
      const sj = (subjects || []).find(s => s.id === studySubjId);
      studyClassId = sj ? sj.class_id : null;
      studyChapId = null;
      studyLesson = null;
      studyTab = "notes";
      tab = "study";
      renderShell();
    });
    // v100: View All = saaf Study (Notes tab, koi purana subject/class/
    // search filter nahi) — subject card wala filter yahan nahi chipkega.
    $app.querySelectorAll('[data-go="study"]').forEach(el => el.addEventListener("click", () => { studyTab = "notes"; studyLesson = null; studySubjId = null; studyChapId = null; studyClassId = null; studyQuery = ""; }));
    document.getElementById("dashHead").onclick = () => { tab = "profile"; renderShell(); };
    const waHome = document.getElementById("homeWaReport");
    if (waHome) waHome.onclick = () => {
      const latest = recent[0] || null;
      const latestTest = latest ? testById[latest.test_id] : null;
      shareWhatsAppReport({
        studentName: profile.full_name,
        className: clsNames,
        title: latestTest?.title || "",
        score: latest ? latest.score : null,
        maxScore: latest ? latest.max_score : null,
        percent: latest ? Math.round(+latest.percent || 0) : null,
        passed: latest ? !!latest.passed : false,
        attendancePct: attPct,
        attPresent,
        attTotal,
        feeDue,
      });
    };
    $app.querySelectorAll("[data-nav]").forEach(el => el.onclick = () => { tab = el.dataset.nav; renderShell(); });
    $app.querySelectorAll("[data-join]").forEach(b => b.onclick = () => openSafeLink(b.dataset.join));
    return;
  }

  // ---- Staff / Admin dashboard ----
  const todayISO = istToday(); // v90 (M8): IST date, UTC nahi
  const todayWdS = new Date().getDay();
  const staffRes = await Promise.all([
    sb.from("profiles").select("id", { count: "exact", head: true }).eq("role", "student"),
    sb.from("questions").select("id", { count: "exact", head: true }),
    sb.from("tests").select("id", { count: "exact", head: true }),
    sb.from("profiles").select("id,full_name,role,created_at").order("created_at", { ascending: false }).limit(4),
    sb.from("test_attempts").select("student_id,score,max_score,percent,passed,submitted_at").neq("status", "in_progress").order("submitted_at", { ascending: false }).limit(4),
    sb.from("announcements").select("title,body,created_at,category").order("created_at", { ascending: false }).limit(3),
    sb.from("doubts").select("id", { count: "exact", head: true }).eq("status", "open"),
    sb.from("live_classes").select("title,class_id,starts_at,meet_link").gte("starts_at", new Date(Date.now() - 2 * 3600 * 1000).toISOString()).order("starts_at", { ascending: true }).limit(10),
    sb.rpc("ta_fee_summary", { p_month: istMonthPeriod() }),
    sb.from("attendance").select("student_id,status").eq("on_date", todayISO),
    sb.from("timetable_entries").select("class_id,subject_id,weekday,starts_at,ends_at").eq("weekday", todayWdS),
    fetchSubjects(),
    Promise.resolve({ data: null }), // v90 (M8): total due bhi ta_fee_summary se
    sb.from("fee_records").select("student_id,paid_amount,amount,fee_type,period,created_at").order("created_at", { ascending: false }).limit(3).is("deleted_at", null),
    getSignedAvatar(profile.photo_path),
  ]);
  if (mySeq !== navSeq) return;
  if (firstErr(...staffRes.slice(0, 14))) { showLoadError("🏠 Dashboard", renderHome); return; }
  const [{ count: sc }, { count: qc }, { count: tc }, { data: recentUsers }, { data: recentAttempts }, { data: anns }, { count: dc }, { data: sLives }, { data: feeSumRows }, { data: attToday }, { data: ttAll }, { data: subjAll }, , { data: recentFees }, { data: sg }] = staffRes;
  const knownProfMap = new Map((recentUsers || []).map(u => [u.id, u.full_name]));
  const profIds = [...new Set([...(recentAttempts || []).map(a => a.student_id), ...(recentFees || []).map(r => r.student_id)].filter(id => id && !knownProfMap.has(id)))];
  const { data: profs } = profIds.length ? await sb.from("profiles").select("id,full_name").in("id", profIds) : { data: [] };
  if (mySeq !== navSeq) return;
  (profs || []).forEach(p => knownProfMap.set(p.id, p.full_name));
  const nameOf = (id) => knownProfMap.get(id) || "Student";
  // v81: sg upar wale Promise.all se aaya hai — koi alag wait nahi
  const greetPhoto = sg?.signedUrl || null;
  const feeSm = (feeSumRows && feeSumRows[0]) || {};
  const monthFees = +feeSm.month_paid || 0; // v90 (M8): period-based, Fees page jaisa
  const totalDueAll = +feeSm.due || 0;
  const attByStudent = {}; (attToday || []).forEach(r => { if (r.status === "present") attByStudent[r.student_id] = "present"; else if (!attByStudent[r.student_id]) attByStudent[r.student_id] = r.status; });
  const attMarked = Object.keys(attByStudent).length;
  const attPresentN = Object.values(attByStudent).filter(v => v === "present").length;
  const attPctToday = attMarked ? Math.round((attPresentN / attMarked) * 100) : null;
  const clsNameS = (id) => (myClasses.find(c => c.id === id) || {}).name || "";
  const subNameS = (id) => (subjAll || []).find(s => s.id === id)?.name || "क्लास";
  const todayClasses = (ttAll || []).filter(e => e.weekday === todayWdS)
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));
  const todayStr = new Date().toLocaleDateString("hi-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  $app.innerHTML = `
    <div class="dash-head">
      <div class="avatar">${greetPhoto ? `<img src="${greetPhoto}" alt="" loading="lazy" decoding="async">` : esc(((profile.full_name || "T").trim()[0] || "?").toUpperCase())}</div>
      <div class="flex-1-min">
        <div class="dh-name">नमस्ते, ${esc(profile.full_name)} 🙏</div>
        <div class="dh-sub">Target Academy • ${todayStr}</div>
      </div>
    </div>
    <div class="searchbar"><span>🔍</span><input id="homeQ" placeholder="नोट्स, वीडियो, PDF खोजें…"><button class="small gold" id="homeGo">Search</button></div>
    <div class="stile-grid">
      <div class="stile" ${profile.role === "admin" ? `data-go="users"` : ""}><span class="si2 t-blue">👥</span><div class="sl">कुल छात्र</div><div class="sv">${sc ?? 0}</div><div class="ssub">Academy में कुल छात्र</div></div>
      <div class="stile" data-go="attendance"><span class="si2 t-green">✅</span><div class="sl">आज की उपस्थिति</div><div class="sv">${attMarked ? attPresentN + "/" + attMarked : "—"}</div><div class="ssub">${attMarked ? attPctToday + "% छात्र उपस्थित" : "आज अभी दर्ज नहीं हुई"}</div></div>
      <div class="stile" data-go="fees"><span class="si2 t-green">💰</span><div class="sl">फ़ीस — इस माह वसूली</div><div class="sv">₹${monthFees.toLocaleString("en-IN")}</div><div class="ssub" style="color:${totalDueAll > 0 ? "var(--bad)" : "var(--ok)"}; font-weight:800">कुल बकाया ₹${totalDueAll.toLocaleString("en-IN")}</div></div>
      <div class="stile" data-go="doubts"><span class="si2 t-red">❓</span><div class="sl">बिना-जवाब Doubts</div><div class="sv">${dc ?? 0}</div><div class="ssub">${dc ? "जवाब का इंतज़ार है" : "सभी सवालों के जवाब मिल गए 🎉"}</div></div>
    </div>
    <div class="card"><h3>⚡ Quick Actions</h3>
      <div class="qa-grid3">
        ${profile.role === "admin" ? `<div class="qa" data-go="users"><div class="qi t-amber">👥</div><div class="ql">Add Student</div></div>` : ""}
        <div class="qa" data-go="attendance"><div class="qi t-green">✅</div><div class="ql">Mark Attendance</div></div>
        <div class="qa" data-go="fees"><div class="qi t-green">💰</div><div class="ql">Fees</div></div>
        <div class="qa" data-go="tests"><div class="qi t-red">📝</div><div class="ql">Create Test</div></div>
        <div class="qa" data-go="study"><div class="qi t-green">📚</div><div class="ql">Add Notes</div></div>
        <div class="qa" data-go="manage"><div class="qi t-blue">📢</div><div class="ql">Send Notice</div></div>
      </div>
    </div>
    <div class="card"><h3>🗓️ Today's Classes</h3>
      ${todayClasses.length ? todayClasses.map(e => `<div class="frow"><div class="fic t-blue">🕐</div>
        <div class="flex-1-min"><div class="ft">${esc(subNameS(e.subject_id))}</div><div class="fs">${esc(clsNameS(e.class_id))} • ${String(e.starts_at || "").slice(0, 5)} – ${String(e.ends_at || "").slice(0, 5)}</div></div>
        <button class="light small" data-go="timetable">Timetable</button></div>`).join("") : `<p class="muted m-0">आज कोई क्लास समय-सारणी में नहीं है।</p>`}
    </div>
    <div class="card"><h3>📊 Academy at a Glance</h3>
      <div class="stats">
        <div class="stat"><div class="si t-blue">👥</div><div class="n">${sc ?? 0}</div><div class="l">छात्र</div></div>
        <div class="stat"><div class="si t-amber">❓</div><div class="n">${qc ?? 0}</div><div class="l">प्रश्न बैंक</div></div>
        <div class="stat"><div class="si t-red">📝</div><div class="n">${tc ?? 0}</div><div class="l">टेस्ट</div></div>
      </div></div>
    <div class="card"><h3>📌 Today's Work</h3>
      <div class="frow" data-go="doubts" style="cursor:pointer"><div class="fic t-red">❓</div>
        <div class="flex-1"><div class="ft">Doubts</div><div class="fs">जवाब बाकी</div></div>
        <span class="pill ${dc ? "red" : "green"}">${dc ?? 0}</span></div>
      <div class="frow" data-go="fees" style="cursor:pointer"><div class="fic t-green">💰</div>
        <div class="flex-1"><div class="ft">फ़ीस वसूली</div><div class="fs">इस माह</div></div>
        <span class="pill green">₹${monthFees.toLocaleString("en-IN")}</span></div>
      <div class="frow" data-go="live" style="cursor:pointer"><div class="fic t-blue">📺</div>
        <div class="flex-1"><div class="ft">Live Classes</div><div class="fs">${(sLives || []).length ? esc(sLives[0].title) : "कोई तय नहीं"}</div></div>
        <span class="pill gold">${(sLives || []).length}</span></div>
    </div>
    ${(sLives || []).length ? `<div class="card"><h3>📺 Live Classes</h3>
      ${(sLives || []).slice(0, 3).map(l => { const isLive = new Date(l.starts_at).getTime() <= Date.now(); return `<div class="frow"><div class="fic t-red">📺</div>
        <div class="flex-1"><div class="ft">${esc(l.title)}</div><div class="fs">${esc((myClasses.find(c => c.id === l.class_id) || {}).name || "")} • 🕐 ${new Date(l.starts_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</div></div>
        ${isLive ? `<button class="gold small" data-join="${esc(l.meet_link)}">▶ Join</button>` : `<span class="pill gold">Coming Soon</span>`}</div>`; }).join("")}
    </div>` : ""}
    <div class="card"><h3>🕘 Recent Activity</h3>
      ${(recentUsers || []).map(u => `<div class="act"><div class="ai t-blue">👤</div>
        <div><div class="at">नया खाता: ${esc(u.full_name)} (${esc(roleName(u.role))})</div>
        <div class="as">${new Date(u.created_at).toLocaleString("en-IN")}</div></div></div>`).join("")}
      ${(recentAttempts || []).map(a => `<div class="act"><div class="ai ${a.passed ? "t-green" : "t-red"}">📝</div>
        <div><div class="at">${esc(nameOf(a.student_id))} ने टेस्ट दिया — ${a.score}/${a.max_score} (${a.percent}%)</div>
        <div class="as">${new Date(a.submitted_at).toLocaleString("en-IN")}</div></div></div>`).join("")}
      ${(recentFees || []).map(r => `<div class="act"><div class="ai t-green">💰</div>
        <div><div class="at">${esc(nameOf(r.student_id))} — फ़ीस ₹${(+r.paid_amount || 0).toLocaleString("en-IN")} / ₹${(+r.amount || 0).toLocaleString("en-IN")} (${esc(r.fee_type || "")} • ${esc(periodLabel(r.period || ""))})</div>
        <div class="as">${new Date(r.created_at).toLocaleString("en-IN")}</div></div></div>`).join("")}
      ${(anns || []).map(a => `<div class="act"><div class="ai t-amber">📢</div>
        <div class="flex-1"><div class="at">${esc(a.title)}</div><div class="as">${esc(a.body || "")}</div></div><span class="pill ${annCatMeta[annCatOf(a)].pill}">${ANN_CAT_EN[annCatOf(a)] || annCatOf(a)}</span></div>`).join("")}
      ${!(recentUsers || []).length && !(recentAttempts || []).length && !(recentFees || []).length ? `<p class="muted">अभी कोई गतिविधि नहीं है।</p>` : ""}
    </div>
    <div class="card"><h3>🧭 All Services</h3>
      <div class="hubrow" data-go="top"><span class="hic t-amber">🏆</span><span class="hub-tx"><span class="hub-t">Leaderboard</span><span class="hub-d">टॉप छात्र</span></span><span class="arr">›</span></div>
      <div class="hubrow" data-go="tests"><span class="hic t-red">📊</span><span class="hub-tx"><span class="hub-t">Test Results</span><span class="hub-d">सभी परिणाम</span></span><span class="arr">›</span></div>
      <div class="hubrow" data-go="more"><span class="hic t-blue">☰</span><span class="hub-tx"><span class="hub-t">सभी सेवाएँ</span><span class="hub-d">Video Studio, प्रबंध व सेटिंग्स</span></span><span class="arr">›</span></div>
    </div>`;
  wireQA();
  const hq2 = document.getElementById("homeQ");
  const goSearch2 = () => { studyQuery = (hq2?.value || "").trim(); studyLesson = null; tab = "study"; renderShell(); };
  document.getElementById("homeGo")?.addEventListener("click", goSearch2);
  hq2?.addEventListener("keydown", (e) => { if (e.key === "Enter") goSearch2(); });
  $app.querySelectorAll("[data-join]").forEach(b => b.onclick = () => openSafeLink(b.dataset.join));
}

/* ---------------- Manage: academic structure (staff) ---------------- */
async function renderManage() {
  $app.innerHTML = skeletonHTML("list");
  const manageRes = await Promise.all([
    sb.from("classes").select("id,name,sort_order").is("archived_at", null).order("sort_order"),
    fetchSubjects(),
    fetchChapters(),
    sb.from("classes").select("id,name,archived_at").not("archived_at", "is", null).order("archived_at", { ascending: false }),
    sb.from("tests").select("id,title,class_id").eq("status", "archived").order("created_at", { ascending: false }).limit(50),
  ]);
  if (firstErr(...manageRes)) { showLoadError("🛠️ Manage", renderManage, firstErr(...manageRes)); return; }
  const [{ data: classes }, { data: subjects }, { data: chapters }, { data: archClasses }, { data: archTests }] = manageRes;
  const subsOf = (cid) => (subjects || []).filter(s => s.class_id === cid);
  const chapsOf = (sid) => (chapters || []).filter(c => c.subject_id === sid);

  $app.innerHTML = `
    ${profile.role === "admin" ? `
    <div class="card pol-sec">
      <h3>🏫 Coaching Logo</h3>
      <p class="muted mt-0 mb-10">हेडर व लॉगिन पर दिखने वाला वर्गाकार लोगो (अपने आप कंप्रेस होगा)।</p>
      <div style="display:flex; gap:14px; align-items:center; flex-wrap:wrap">
        <img class="brand-logo" src="icon.svg?v=31" alt="Coaching logo" style="width:72px; height:72px; border-radius:16px; object-fit:cover; border:2px solid var(--gold); background:var(--navy)" loading="lazy" decoding="async">
        <div style="flex:1; min-width:210px">
          <input type="file" id="logoFile" accept="image/*">
          <button class="gold w-full mt-sm" id="logoBtn">Change Logo</button>
        </div>
      </div>
    </div>` : ""}
    <div class="card pol-sec">
      <h3>🏫 Classes, Subjects & Chapters</h3>
      <p>This structure is the foundation of notes, materials, questions and tests.</p>
      ${(classes || []).map(c => `
        <div class="item"><div class="flex-1-min"><div class="t">${esc(c.name)}</div>
          <div class="s">${subsOf(c.id).map(s => `${esc(s.name)} (${chapsOf(s.id).length} ch)`).join(" • ") || "No subjects"}</div></div>
          ${profile.role === "admin" ? `<div class="row" style="flex-wrap:nowrap; gap:6px">
            <button class="light small" data-renclass="${c.id}">Rename</button>
            <button class="danger small" data-delclass="${c.id}">Archive</button>
          </div>` : ""}
        </div>
        ${subsOf(c.id).map(s => `<div class="item" style="padding-left:18px"><div class="flex-1-min"><div class="t txt-md">📖 ${esc(subjDisplay(s))}</div>
          <div class="s">${chapsOf(s.id).map(ch => `${esc(ch.name)} <button class="light small" data-renchap="${ch.id}" title="Rename chapter">✏️</button><button class="danger small" data-delchap="${ch.id}" title="Delete chapter">🗑</button>`).join(" • ") || "No chapters"}</div></div>
          <div class="row" style="flex-wrap:nowrap; gap:6px"><button class="light small" data-rensub="${s.id}">Rename</button><button class="danger small" data-delsub="${s.id}">Delete</button><button class="light small" data-addchap="${s.id}">+ Chapter</button></div></div>`).join("")}
        <div style="margin:8px 0 2px"><button class="light small" data-addsub="${c.id}">+ Add Subject (${esc(c.name)})</button></div>
      `).join("") || `<p>No classes yet — create the first class below.</p>`}
      <label>New Class Name</label>
      <div class="row"><input id="newClass" placeholder="e.g. Class 10"><button class="gold" id="addClassBtn">Add</button><button class="light" id="addClassCancel">Cancel</button></div>
    </div>
    <div class="card pol-sec"><h3>📚 Notes &amp; Material</h3><p class="muted mt-0 mb-10">Class notes, PDFs और videos यहाँ से जोड़ें/देखें।</p><button class="gold w-full" id="goStudyNotes">📚 Open Notes &amp; Material</button></div>
    <div class="card pol-sec"><h3>💰 Fees</h3><p class="muted mt-0 mb-10">Fees now has its own section — open it from the Fees tab below.</p><button class="gold w-full" id="goFees">💰 Open Fees Section</button></div>
    ${((archClasses || []).length || (archTests || []).length) ? `<div class="card pol-sec"><h3>🗄 Archived • Restore</h3>
      <p class="muted mt-0 mb-8">Archive की हुई class/test यहाँ से वापस ला सकते हैं। Test restore होने पर Draft में आएगा — Publish आपको करना होगा।</p>
      ${(archClasses || []).map(c => `<div class="item"><div class="flex-1"><div class="t">🏫 ${esc(c.name)}</div><div class="s">Archived class</div></div><button class="light small" data-restoreclass="${c.id}">↩ Restore</button></div>`).join("")}
      ${(archTests || []).map(t => `<div class="item"><div class="flex-1"><div class="t">📝 ${esc(t.title)}</div><div class="s">Archived test</div></div><button class="light small" data-restoretest="${t.id}">↩ Restore</button></div>`).join("")}
    </div>` : ""}
    <div id="qbank"></div>
    <div class="card pol-sec" id="annCard">
      <h3>📢 Post a Notice</h3>
      <label>Title</label><input id="annTitle" placeholder="e.g. Holiday tomorrow">
      <label>Details</label><textarea id="annBody" placeholder="Write in detail…"></textarea>
      <label>श्रेणी • Category</label><select id="annCat"><option value="सूचना">📢 सूचना</option><option value="परीक्षा">📝 परीक्षा</option><option value="छुट्टी">🏖 छुट्टी</option><option value="महत्वपूर्ण">🔴 महत्वपूर्ण</option></select>
      <label>किसे भेजें • Send to</label><select id="annClass"><option value="">सभी छात्र • All Students</option>${(classes || []).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
      <div class="error" id="annErr"></div>
      <button class="gold w-full" id="annBtn">Send to All</button>
      <button class="light w-full mt-sm" id="annCancel">Cancel</button>
    </div>`;

  document.getElementById("addClassBtn").onclick = async () => {
    const name = document.getElementById("newClass").value.trim();
    if (!name) return toast("Enter the class name");
    const { error } = await withBusy(document.getElementById("addClassBtn"), () => sb.from("classes").insert({ name, sort_order: (classes || []).length + 1 })) || {};
    if (error) return toast("Error: " + error.message);
    toast("Class added ✅"); taCacheClear(); await refreshMyClasses(); renderManage();
  };
  guardForm("addClassBtn", ["newClass"], () => fv("newClass").length > 0);
  document.getElementById("addClassCancel").onclick = () => clearFields(["newClass"]);
  guardForm("annBtn", ["annTitle"], () => fv("annTitle").length > 0);
  document.getElementById("annCancel").onclick = () => { clearFields(["annTitle", "annBody", "annCat", "annClass"]); document.getElementById("annErr").textContent = ""; };
  const goSN = document.getElementById("goStudyNotes");
  if (goSN) goSN.onclick = () => { tab = "study"; renderShell(); };
  if (window.__taFocusNotice) { window.__taFocusNotice = false; setTimeout(() => { const ac = document.getElementById("annCard"); if (ac) ac.scrollIntoView({ behavior: "smooth", block: "start" }); const at = document.getElementById("annTitle"); if (at) at.focus(); }, 60); }
  // Class rename / delete (admin only). Deleting a class CASCADES in the
  // database (subjects, chapters, notes, materials, questions, tests,
  // enrollments, fee plans...) — verified live 23 Oct — so the delete
  // flow first shows live counts of everything that will go with it and,
  // for a non-empty class, makes the admin type the class name before
  // anything is removed. Fee RECORDS survive (their class link is set
  // to null by the database); student accounts are never touched.
  $app.querySelectorAll("[data-renclass]").forEach(b => b.onclick = async () => {
    const c = (classes || []).find(x => x.id === +b.dataset.renclass); if (!c) return;
    const name = await taPrompt("Class का नया नाम लिखें:", c.name);
    if (!name || !name.trim() || name.trim() === c.name) return;
    const { data: upd, error } = await sb.from("classes").update({ name: name.trim() }).eq("id", c.id).select("id");
    if (error) return toast("Error: " + error.message);
    if (!upd || !upd.length) return toast("नाम नहीं बदला — अनुमति जाँचें");
    toast("Class renamed ✅"); taCacheClear(); await refreshMyClasses(); renderManage();
  });
  $app.querySelectorAll("[data-delclass]").forEach(b => b.onclick = async () => {
    const c = (classes || []).find(x => x.id === +b.dataset.delclass); if (!c) return;
    const cnt = async (t) => { const { count } = await sb.from(t).select("id", { count: "exact", head: true }).eq("class_id", c.id); return count || 0; };
    const [enr, subs, notesN, mats, qs, testsN, plans] = await Promise.all([
      cnt("enrollments"), cnt("subjects"), cnt("notes"), cnt("materials"), cnt("questions"), cnt("tests"), cnt("fee_plans"),
    ]);
    const parts = [];
    if (enr) parts.push(enr + " students ki enrollment");
    if (subs) parts.push(subs + " subjects (unke saare chapters ke saath)");
    if (notesN) parts.push(notesN + " notes");
    if (mats) parts.push(mats + " materials");
    if (qs) parts.push(qs + " questions");
    if (testsN) parts.push(testsN + " tests (students ke saare attempts ke saath)");
    if (plans) parts.push(plans + " fee plans");
    const warn = parts.length
      ? `"${c.name}" archive करने से ये सब app में दिखना बंद हो जाएगा:\n• ` + parts.join("\n• ") + `\n\nकुछ भी मिटेगा नहीं — पुराने results और fees सुरक्षित रहेंगे। छात्र इस class के tests/notes नहीं खोल पाएँगे। Manage section में "Archived" से कभी भी Restore कर सकते हैं।`
      : `"${c.name}" अभी खाली है — archive करने से ये class list से हट जाएगी। Manage section से Restore हो सकती है।`;
    if (!(await taConfirm(warn + `\n\nपक्का archive करें?`))) return;
    // v86 (H6): classes are archived, never deleted, so past results survive.
    const { data: gone, error } = await sb.from("classes").update({ archived_at: new Date().toISOString() }).eq("id", c.id).select("id");
    if (error) return toast("Error: " + error.message);
    if (!gone || !gone.length) return toast("Archive नहीं हुआ \u2014 दोबारा try करें");
    toast("Class archived \ud83d\uddc4\ufe0f"); taCacheClear(); await refreshMyClasses(); renderManage();
  });
  $app.querySelectorAll("[data-addsub]").forEach(b => b.onclick = async () => {
    const name = await taPrompt("Subject name (English):"); if (!name) return;
    const name_hi = await taPrompt("Subject name (Hindi) — you may leave it blank:") || null;
    const { error } = await withBusy(b, () => sb.from("subjects").insert({ class_id: +b.dataset.addsub, name: name.trim(), name_hi })) || {};
    if (error) return toast("Error: " + error.message);
    toast("Subject added ✅"); taCacheClear(); renderManage();
  });
  $app.querySelectorAll("[data-addchap]").forEach(b => b.onclick = async () => {
    const name = await taPrompt("Chapter name:"); if (!name) return;
    const { error } = await withBusy(b, () => sb.from("chapters").insert({ subject_id: +b.dataset.addchap, name: name.trim() })) || {};
    if (error) return toast("Error: " + error.message);
    toast("Chapter added ✅"); taCacheClear(); renderManage();
  });
  $app.querySelectorAll("[data-restoreclass]").forEach(b => b.onclick = async () => {
    const { data: upd, error } = await sb.from("classes").update({ archived_at: null }).eq("id", +b.dataset.restoreclass).select("id");
    if (error) return toast("Error: " + error.message);
    if (!upd || !upd.length) return toast("Restore नहीं हुआ — अनुमति जाँचें");
    toast("Class restore हो गई ↩"); taCacheClear(); await refreshMyClasses(); renderManage();
  });
  $app.querySelectorAll("[data-restoretest]").forEach(b => b.onclick = async () => {
    const { data: upd, error } = await sb.from("tests").update({ status: "draft" }).eq("id", +b.dataset.restoretest).select("id");
    if (error) return toast("Error: " + error.message);
    if (!upd || !upd.length) return toast("Restore नहीं हुआ — अनुमति जाँचें");
    toast("Test Draft में restore हो गया ↩ — Tests list से Publish करें"); renderManage();
  });
  // v99: subject/chapter rename + delete (delete sirf khaali ho tab)
  $app.querySelectorAll("[data-rensub]").forEach(b => b.onclick = async () => {
    const s = (subjects || []).find(x => x.id === +b.dataset.rensub); if (!s) return;
    const name = await taPrompt("Subject का नया नाम (English):", s.name);
    if (!name || !name.trim() || name.trim() === s.name) return;
    const { data: upd, error } = await sb.from("subjects").update({ name: name.trim() }).eq("id", s.id).select("id");
    if (error) return toast("Error: " + friendlyErr(error));
    if (!upd || !upd.length) return toast("नाम नहीं बदला — अनुमति जाँचें");
    toast("Subject renamed ✅"); taCacheClear(); renderManage();
  });
  $app.querySelectorAll("[data-delsub]").forEach(b => b.onclick = async () => {
    const s = (subjects || []).find(x => x.id === +b.dataset.delsub); if (!s) return;
    const cnt = async (t, col) => { const { count, error } = await sb.from(t).select("id", { count: "exact", head: true }).eq(col, s.id); return error ? -1 : (count || 0); };
    const [nq, nt, nn, nm, nch] = await Promise.all([cnt("questions", "subject_id"), cnt("tests", "subject_id"), cnt("notes", "subject_id"), cnt("materials", "subject_id"), cnt("chapters", "subject_id")]);
    if ([nq, nt, nn, nm, nch].includes(-1)) return toast("जाँच नहीं हो पाई — दोबारा try करें");
    if (nq || nt || nn || nm || nch) return toast(`"${s.name}" खाली नहीं है (${nq} questions, ${nt} tests, ${nn + nm} notes/material, ${nch} chapters) — पहले ये हटाएँ/बदलें, तब subject delete होगा`, 6000);
    if (!(await taConfirm(`"${s.name}" subject delete करें? ये खाली है, कुछ और नहीं मिटेगा।`))) return;
    const { data: del, error } = await sb.from("subjects").delete().eq("id", s.id).select("id");
    if (error) return toast("Error: " + friendlyErr(error));
    if (!del || !del.length) return toast("Delete नहीं हुआ — अनुमति जाँचें");
    toast("Subject delete हो गया ✅"); taCacheClear(); renderManage();
  });
  $app.querySelectorAll("[data-renchap]").forEach(b => b.onclick = async () => {
    const ch = (chapters || []).find(x => x.id === +b.dataset.renchap); if (!ch) return;
    const name = await taPrompt("Chapter का नया नाम:", ch.name);
    if (!name || !name.trim() || name.trim() === ch.name) return;
    const { data: upd, error } = await sb.from("chapters").update({ name: name.trim() }).eq("id", ch.id).select("id");
    if (error) return toast("Error: " + friendlyErr(error));
    if (!upd || !upd.length) return toast("नाम नहीं बदला — अनुमति जाँचें");
    toast("Chapter renamed ✅"); taCacheClear(); renderManage();
  });
  $app.querySelectorAll("[data-delchap]").forEach(b => b.onclick = async () => {
    const ch = (chapters || []).find(x => x.id === +b.dataset.delchap); if (!ch) return;
    const cnt = async (t) => { const { count, error } = await sb.from(t).select("id", { count: "exact", head: true }).eq("chapter_id", ch.id); return error ? -1 : (count || 0); };
    const [nq, nn, nm] = await Promise.all([cnt("questions"), cnt("notes"), cnt("materials")]);
    if ([nq, nn, nm].includes(-1)) return toast("जाँच नहीं हो पाई — दोबारा try करें");
    if (nq || nn || nm) return toast(`"${ch.name}" खाली नहीं है (${nq} questions, ${nn + nm} notes/material) — पहले ये हटाएँ/बदलें`, 6000);
    if (!(await taConfirm(`"${ch.name}" chapter delete करें? ये खाली है।`))) return;
    const { data: del, error } = await sb.from("chapters").delete().eq("id", ch.id).select("id");
    if (error) return toast("Error: " + friendlyErr(error));
    if (!del || !del.length) return toast("Delete नहीं हुआ — अनुमति जाँचें");
    toast("Chapter delete हो गया ✅"); taCacheClear(); renderManage();
  });
  document.getElementById("annBtn").onclick = async () => {
    const title = document.getElementById("annTitle").value.trim();
    const body = document.getElementById("annBody").value.trim();
    const err = document.getElementById("annErr");
    if (!title) { err.textContent = "Enter a title"; return; }
    const annCategory = document.getElementById("annCat")?.value || "सूचना";
    const annClassId = document.getElementById("annClass")?.value ? +document.getElementById("annClass").value : null;
    // v99: bhejne se pehle praptakarta gin kar confirm — galat notice
    // wapas nahi aata.
    let recipIds = [];
    if (annClassId) {
      const { data: enr, error: enrErr } = await sb.from("enrollments").select("user_id").eq("class_id", annClassId);
      if (enrErr) { err.textContent = friendlyErr(enrErr); return; }
      recipIds = (enr || []).map(e => e.user_id);
    } else {
      const { data: studs, error: stErr } = await sb.from("profiles").select("id").in("role", ["student", "parent"]);
      if (stErr) { err.textContent = friendlyErr(stErr); return; }
      recipIds = (studs || []).map(p => p.id);
    }
    const targetName = annClassId ? ((classes || []).find(c => c.id === annClassId) || {}).name || "चुनी कक्षा" : "सभी छात्र";
    if (!(await taConfirm(`"${title}"\n\nये notice ${targetName} (${recipIds.length} लोगों) को जाएगा। भेजने के बाद edit/delete नहीं होगा।\n\nपक्का भेजें?`, { okText: "📢 Yes, Send" }))) return;
    const { error } = await withBusy(document.getElementById("annBtn"), () => sb.from("announcements").insert({ author_id: me.id, class_id: annClassId, title, body, category: annCategory })) || {};
    if (error) { err.textContent = friendlyErr(error); return; }
    const nres = await notifyUsers(recipIds, "announcement", "📢 " + title, body);
    notifDataCache = null;
    toastWithNotify("Notice sent 📢", nres); tab = "home"; renderShell();
  };
  document.getElementById("goFees").onclick = () => { tab = "fees"; renderShell(); };
  applyBrandLogo();
  const logoFile = document.getElementById("logoFile");
  if (logoFile) {
    enhanceFilePicker(logoFile, { imageOnly: true });
    document.getElementById("logoBtn").onclick = async () => {
      const f = logoFile.files[0];
      if (!f) return toast("Choose a logo image first");
      const btn = document.getElementById("logoBtn");
      btn.disabled = true; btn.textContent = "Uploading…";
      try {
        const file = await prepareUploadFile(f);
        const { error } = await sb.storage.from("images").upload("branding/logo.png", file, { upsert: true, contentType: file.type || "image/png" });
        if (error) throw error;
        try { localStorage.setItem("logo_v", String(Date.now())); } catch (_) {}
        resetBrandLogoProbe();
        applyBrandLogo();
        toast("🏫 Logo updated — the new logo now shows across the app");
        renderManage();
      } catch (e) { toast("Error: " + e.message); btn.disabled = false; btn.textContent = "Change Logo"; }
    };
  }
  renderQBank(subjects || [], chapters || []);
}

/* ---------------- Fees (staff — v116 modern flexible Fee Hub) ---------------- */
let feeAdminTab = "records"; // records | create | plans | deleted
let feeFilterStatus = "all"; // all | pending | partial | paid
let feeFilterClass = "";
let feeSearch = "";
let feeCreateMode = "class"; // class | student | multi
let feePage = 0;
const FEE_PAGE_SIZE = 25;

async function fetchFeeSummarySafe(monthPeriod, classId) {
  if (classId) {
    const r = await sb.rpc("ta_fee_summary", { p_month: monthPeriod, p_class: +classId });
    if (!r.error) return { ...r, classScoped: true };
  }
  const r2 = await sb.rpc("ta_fee_summary", { p_month: monthPeriod });
  return { ...r2, classScoped: false };
}

async function renderFeesPage() {
  $app.innerHTML = `<div id="fees">${skeletonHTML("dashboard")}</div>`;
  renderFees();
}

let feeRenderSeq = 0;
async function renderFees(retryingPage = false) {
  const host = document.getElementById("fees");
  if (!host) return;
  const mySeq = navSeq;
  const myFeeSeq = ++feeRenderSeq;
  const isAdmin = profile && profile.role === "admin";
  if (feeAdminTab === "deleted" && !isAdmin) feeAdminTab = "records";

  const todayIST = istToday();
  const defaultPeriod = istMonthPeriod();
  const nextPeriod = istMonthPeriod(Date.now(), 1);
  const istYear = Number(todayIST.slice(0, 4)) || new Date().getFullYear();
  const sessionLabel = `Session ${istYear}-${String(istYear + 1).slice(-2)}`;

  // v122: Fees data is NEVER cached — always live from Supabase so new students,
  // class changes, rates, payments, and totals reflect instantaneously.
  const [plansRes, enrRes, pageRes, sumRes, cntRes, delRes] = await Promise.all([
    sb.from("fee_plans").select("class_id,fee_type,amount"),
    feeAdminTab === "create"
      ? sb.from("enrollments").select("user_id,class_id")
      : Promise.resolve({ data: [] }),
    sb.rpc("ta_fee_page", {
      p_class: feeFilterClass ? +feeFilterClass : null,
      p_status: feeFilterStatus,
      p_search: feeSearch.trim(),
      p_offset: feePage * FEE_PAGE_SIZE,
      p_size: FEE_PAGE_SIZE,
      p_with_ledger: true,
    }),
    fetchFeeSummarySafe(defaultPeriod, feeFilterClass || null),
    sb.rpc("ta_fee_filtered_count", {
      p_class: feeFilterClass ? +feeFilterClass : null,
      p_status: feeFilterStatus,
      p_search: feeSearch.trim(),
    }),
    feeAdminTab === "deleted" && isAdmin
      ? sb.from("fee_records")
          .select("id,student_id,class_id,fee_type,period,amount,paid_amount,deleted_at,delete_reason")
          .not("deleted_at", "is", null)
          .order("deleted_at", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [] }),
  ]);
  if (mySeq !== navSeq || myFeeSeq !== feeRenderSeq) return;

  const plans = plansRes.data || [];
  const enrAll = enrRes.data || [];
  const recs = pageRes.data || [];
  const deletedRecs = delRes.data || [];
  const firstFeeErr = pageRes.error || sumRes.error || plansRes.error || enrRes.error || delRes.error;
  const feeErr = firstFeeErr ? friendlyErr(firstFeeErr) : "";
  const sm = (sumRes.data && sumRes.data[0]) || {
    paid: 0, due: 0, month_paid: 0, record_count: 0, unpaid_count: 0, partial_count: 0, paid_count: 0,
  };

  const totalPaid = +sm.paid || 0;
  const totalDue = +sm.due || 0;
  const grandTotal = totalPaid + totalDue;
  const colPct = grandTotal ? Math.round((totalPaid / grandTotal) * 100) : 0;
  const thisMonthPaid = +(sm.month_collected != null ? sm.month_collected : sm.month_paid) || 0;
  const cntAll = +sm.record_count || 0;
  const cntPend = +sm.unpaid_count || 0;
  const cntPart = +sm.partial_count || 0;
  const cntPaid = +sm.paid_count || 0;
  const cntFiltered = cntRes && !cntRes.error && cntRes.data != null ? +cntRes.data : cntAll;
  const totalPages = Math.max(1, Math.ceil(cntFiltered / FEE_PAGE_SIZE));

  // v122: Auto-recover if deleting/paying the last item on Page N makes current page empty.
  if (feePage > totalPages - 1) {
    feePage = Math.max(0, totalPages - 1);
    if (!retryingPage && cntFiltered > 0 && recs.length === 0) {
      return renderFees(true);
    }
  }
  if (feePage < 0) feePage = 0;

  // Fresh student profiles only when needed for Create or Deleted tabs.
  const needProfIds = feeAdminTab === "create"
    ? [...new Set(enrAll.map(e => e.user_id).filter(Boolean))]
    : feeAdminTab === "deleted"
      ? [...new Set(deletedRecs.map(r => r.student_id).filter(Boolean))]
      : [];
  const { data: studs } = needProfIds.length
    ? await sb.from("profiles").select("id,full_name,phone").in("id", needProfIds)
    : { data: [] };
  if (mySeq !== navSeq || myFeeSeq !== feeRenderSeq) return;

  const recById = new Map(recs.map(r => [r.id, r]));
  const studById = new Map((studs || []).map(s => [s.id, s]));
  const clsNameOf = (cid) => (myClasses.find(c => c.id === cid) || {}).name || "";
  const TYPE_HI = {
    monthly: "मासिक फ़ीस",
    yearly: "वार्षिक फ़ीस",
    admission: "प्रवेश फ़ीस",
    exam: "परीक्षा फ़ीस",
    other: "अन्य फ़ीस",
  };
  const planOf = (cid, type) => (plans || []).find(p => p.class_id === cid && p.fee_type === type)?.amount ?? "";
  const nameOf = (id) => {
    const fromRec = recs.find(r => r.student_id === id);
    if (fromRec && fromRec.student_name) return fromRec.student_name;
    return (studById.get(id) || {}).full_name || "Student";
  };
  const phoneOf = (id) => {
    const fromRec = recs.find(r => r.student_id === id);
    if (fromRec && fromRec.student_phone) return fromRec.student_phone;
    return (studById.get(id) || {}).phone || "";
  };
  const ledgerOf = (rid) => {
    const r = recById.get(rid);
    return Array.isArray(r && r.ledger) ? r.ledger : [];
  };
  const fmtINR = (n) => Number(n || 0).toLocaleString("en-IN");
  const ledgerDate = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const isOverdue = (r) => {
    const due = Math.max(0, (+r.amount || 0) - (+r.paid_amount || 0));
    return due > 0 && r.due_date && String(r.due_date) < todayIST;
  };
  const waLink = (phone, text) => {
    const ph = (phone || "").replace(/\D/g, "");
    const num = ph.length === 10 ? "91" + ph : ph;
    return (num ? `https://wa.me/${num}` : "https://wa.me/") + `?text=${encodeURIComponent(text)}`;
  };
  const waMessage = (r) => {
    const due = Math.max(0, +r.amount - +r.paid_amount);
    const cls = clsNameOf(r.class_id);
    const tName = TYPE_HI[r.fee_type] || r.fee_type;
    if (+r.paid_amount > 0) {
      const pays = ledgerOf(r.id);
      const rcpt = pays.length && pays[pays.length - 1].id ? `#${pays[pays.length - 1].id}` : `#FR-${r.id}`;
      return `🙏 नमस्ते! Target Academy Coaching Centre — फ़ीस रसीद ✅\n\nरसीद नं.: ${rcpt}\nछात्र: ${nameOf(r.student_id)}${cls ? ` (${cls})` : ""}\nफ़ीस: ${tName} — ${periodLabel(r.period)}\nजमा: ₹${fmtINR(r.paid_amount)} / ₹${fmtINR(r.amount)}\n${due === 0 ? "स्थिति: पूरी फ़ीस जमा हो गई है ✅" : `बाकी: ₹${fmtINR(due)}`}\n\nधन्यवाद! 🙏`;
    }
    return `🙏 नमस्ते! Target Academy Coaching Centre — फ़ीस अनुस्मारक 🧾\n\nछात्र: ${nameOf(r.student_id)}${cls ? ` (${cls})` : ""}\nफ़ीस: ${tName} — ${periodLabel(r.period)}\nकुल: ₹${fmtINR(r.amount)}${+r.paid_amount > 0 ? ` | जमा: ₹${fmtINR(r.paid_amount)}` : ""}\nबकाया: ₹${fmtINR(due)}${r.due_date ? `\nदेय तिथि: ${r.due_date}` : ""}\n\nकृपया समय पर फ़ीस जमा करें। धन्यवाद! 🙏`;
  };

  const printFeeReceipt = (r) => {
    const pays = ledgerOf(r.id);
    const amt = +r.amount || 0;
    const paid = +r.paid_amount || 0;
    const due = Math.max(0, amt - paid);
    const cls = clsNameOf(r.class_id);
    const ph = phoneOf(r.student_id);
    let area = document.getElementById("printArea");
    if (!area) { area = document.createElement("div"); area.id = "printArea"; document.body.appendChild(area); }
    area.innerHTML = `<div class="pq"><div class="fee-receipt-box">
      <div class="pq-head">
        <div class="pq-name">TARGET ACADEMY COACHING CENTRE</div>
        <div class="pq-sub">Manikpur, Gopalganj (Bihar)</div>
        <div class="pq-title">🧾 फ़ीस रसीद • FEE RECEIPT (#FR-${r.id})</div>
      </div>
      <div class="fee-receipt-grid">
        <div><b>छात्र:</b> ${esc(nameOf(r.student_id))}</div>
        <div><b>दिनांक:</b> ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</div>
        <div><b>कक्षा:</b> ${esc(cls || "—")}</div>
        <div><b>फ़ोन:</b> ${esc(ph || "—")}</div>
        <div><b>फ़ीस प्रकार:</b> ${esc(TYPE_HI[r.fee_type] || r.fee_type)}</div>
        <div><b>अवधि:</b> ${esc(periodLabel(r.period))}</div>
      </div>
      <table>
        <tr><th>कुल फ़ीस</th><th>कुल जमा</th><th>शेष बकाया</th><th>स्थिति</th></tr>
        <tr><td><b>₹${fmtINR(amt)}</b></td><td><b>₹${fmtINR(paid)}</b></td><td><b>₹${fmtINR(due)}</b></td><td>${due === 0 ? "PAID ✅" : paid > 0 ? "PARTIAL" : "PENDING"}</td></tr>
      </table>
      ${pays.length ? `<h4 style="margin:14px 0 6px">भुगतान विवरण (Payment Ledger)</h4>
      <table><tr><th>रसीद #</th><th>तारीख़</th><th>राशि</th><th>माध्यम / नोट</th><th>प्राप्तकर्ता</th></tr>
      ${pays.map(p => `<tr><td>#${p.id}</td><td>${ledgerDate(p.created_at)}</td><td><b>₹${fmtINR(p.amount)}</b></td><td>${esc(p.note || "Cash")}</td><td>${esc(p.collector || "Staff")}</td></tr>`).join("")}
      </table>` : `<p class="pq-sub mt-10">अभी कोई भुगतान दर्ज नहीं है।</p>`}
      <p class="pq-sub mt-12">यह Target Academy द्वारा जनरेट की गई आधिकारिक फ़ीस रसीद है।</p>
    </div></div>`;
    document.body.classList.add("printmode");
    window.print();
    setTimeout(() => document.body.classList.remove("printmode"), 600);
  };

  const ledgerHtml = (r) => {
    const pays = ledgerOf(r.id);
    const sum = pays.reduce((s2, p) => s2 + (+p.amount || 0), 0);
    return `<div id="ledger-${r.id}" class="fee-ledger hidden">
      <div class="fee-ledger-h">🧾 भुगतान रजिस्टर (${pays.length} एंट्री • कुल ₹${fmtINR(sum)})</div>
      ${pays.length ? pays.map(p => `<div class="fee-lrow">
        <div>
          <b>₹${fmtINR(p.amount)}</b>
          <span class="fee-mode-tag">${esc(p.note || "Cash")}</span>
          <span>${ledgerDate(p.created_at)} • ${esc(p.collector || "Staff")}</span>
        </div>
        ${p.id ? `<button type="button" class="danger small" data-frev="${p.id}" data-frevamt="${+p.amount}" data-frevrec="${r.id}" title="गलत भुगतान वापस करें">↩ Reverse</button>` : ""}
      </div>`).join("") : `<div class="muted txt-sm">अभी कोई भुगतान दर्ज नहीं है।</div>`}
    </div>`;
  };

  const collectDrawerHtml = (r, due) => {
    const half = Math.max(1, Math.round(due / 2));
    return `<div id="paybox-${r.id}" class="fee-drawer hidden" data-paymode="Cash">
      <div class="fee-drawer-h">
        <span>💰 भुगतान दर्ज करें — ${esc(nameOf(r.student_id))}</span>
        <button type="button" class="light small" data-fdrawer-close="paybox-${r.id}">✕</button>
      </div>
      <div class="fee-mode-pills">
        ${[["Cash", "💵 Cash"], ["UPI", "📱 UPI"], ["Bank", "🏦 Bank"], ["Cheque", "🧾 Cheque"]].map(([val, lbl], i) =>
          `<button type="button" class="fee-mode-pill ${i === 0 ? "on" : ""}" data-pmode="${r.id}:${val}">${lbl}</button>`
        ).join("")}
      </div>
      <div class="row">
        <div style="flex:1 1 130px">
          <input type="number" id="payin-${r.id}" min="1" max="${due}" step="0.01" value="${due}" placeholder="राशि (₹)">
          ${due >= 100 ? `<div class="fee-quick-amts">
            <button type="button" class="light" data-pqamt="${r.id}:${half}">आधा (₹${fmtINR(half)})</button>
            <button type="button" class="light" data-pqamt="${r.id}:${due}">पूरा (₹${fmtINR(due)})</button>
          </div>` : ""}
        </div>
        <div style="flex:1.4 1 160px">
          <input type="text" id="paynote-${r.id}" maxlength="120" placeholder="नोट / UPI Ref (वैकल्पिक)">
        </div>
      </div>
      <div class="row mt-sm">
        <button type="button" class="gold small flex-1" data-fpay-save="${r.id}">✅ जमा दर्ज करें</button>
        <button type="button" class="light small" data-fdrawer-close="paybox-${r.id}">रद्द करें</button>
      </div>
    </div>`;
  };

  const editDrawerHtml = (r) => `<div id="editbox-${r.id}" class="fee-drawer hidden">
    <div class="fee-drawer-h">
      <span>✏️ फ़ीस संपादित करें — ${esc(nameOf(r.student_id))}</span>
      <button type="button" class="light small" data-fdrawer-close="editbox-${r.id}">✕</button>
    </div>
    <div class="fee-edit-grid">
      <div>
        <label>कुल राशि (₹) — न्यूनतम ₹${fmtINR(r.paid_amount)}</label>
        <input type="number" id="fe_amt_${r.id}" min="${Math.max(1, +r.paid_amount || 0)}" step="0.01" value="${+r.amount || 0}">
      </div>
      <div>
        <label>फ़ीस प्रकार</label>
        <select id="fe_type_${r.id}">
          ${Object.entries(TYPE_HI).map(([k, v]) => `<option value="${k}" ${r.fee_type === k ? "selected" : ""}>${esc(v)}</option>`).join("")}
        </select>
      </div>
      <div>
        <label>अवधि (Period)</label>
        <input type="text" id="fe_per_${r.id}" value="${esc(r.period || "")}" placeholder="जैसे Dec 2026">
      </div>
      <div>
        <label>देय तिथि (Due Date)</label>
        <input type="date" id="fe_due_${r.id}" value="${esc(r.due_date || "")}">
      </div>
    </div>
    <div class="error mt-xs" id="fe_err_${r.id}"></div>
    <div class="row mt-sm">
      <button type="button" class="gold small flex-1" data-fedit-save="${r.id}">💾 बदलाव सेव करें</button>
      <button type="button" class="light small" data-fdrawer-close="editbox-${r.id}">रद्द करें</button>
    </div>
  </div>`;

  const recordCard = (r) => {
    const amt = +r.amount || 0;
    const paid = +r.paid_amount || 0;
    const due = Math.max(0, amt - paid);
    const pct = amt ? Math.min(100, Math.round((paid / amt) * 100)) : 0;
    const isPaid = r.status === "paid" || due === 0;
    const overdue = isOverdue(r);
    const pillCls = isPaid ? "green" : r.status === "partial" ? "gold" : "red";
    const pillTxt = isPaid ? "Paid ✓" : r.status === "partial" ? "Partial" : "Pending";
    const sName = nameOf(r.student_id);
    const sPhone = phoneOf(r.student_id);
    const initial = (sName.trim()[0] || "S").toUpperCase();
    const paysCount = ledgerOf(r.id).length;

    return `<div class="fee-card">
      <div class="fee-top">
        <div class="fee-id-row">
          <div class="fee-av ${isPaid ? "paid" : overdue ? "overdue" : ""}">${esc(initial)}</div>
          <div class="flex-1-min">
            <div class="fee-sname">${esc(sName)}</div>
            <div class="fee-meta">
              ${clsNameOf(r.class_id) ? `<span>${esc(clsNameOf(r.class_id))}</span>•` : ""}
              <span>${esc(TYPE_HI[r.fee_type] || r.fee_type)}</span>•
              <span>${esc(periodLabel(r.period))}</span>
              ${r.due_date ? `• <span>देय: ${esc(r.due_date)}</span>` : ""}
              ${sPhone ? `• <span>📞 ${esc(sPhone)}</span>` : ""}
              ${overdue ? `<span class="fee-overdue">⚠️ Overdue</span>` : ""}
            </div>
          </div>
        </div>
        <span class="pill ${pillCls}">${pillTxt}</span>
      </div>

      <div class="fee-money-grid">
        <div class="fee-mcell"><span class="fee-mlbl">कुल फ़ीस</span><span class="fee-mval">₹${fmtINR(amt)}</span></div>
        <div class="fee-mcell"><span class="fee-mlbl">जमा</span><span class="fee-mval txt-ok">₹${fmtINR(paid)}</span></div>
        <div class="fee-mcell"><span class="fee-mlbl">बाकी</span><span class="fee-mval" style="color:${due > 0 ? "var(--bad)" : "var(--ok)"}">${due > 0 ? `₹${fmtINR(due)}` : "₹0 ✓"}</span></div>
      </div>
      <div class="prog fee-bar"><div style="width:${pct}%; background:${isPaid ? "var(--ok)" : "linear-gradient(90deg,var(--accent),var(--gold))"}"></div></div>

      <div class="fee-acts">
        ${!isPaid ? `<button type="button" class="small fee-act-main" data-fcollect="${r.id}">💰 Collect ₹${fmtINR(due)}</button>` : ""}
        <button type="button" class="light small" data-fprint="${r.id}">🖨 रसीद</button>
        <a class="fee-wa-link" href="${waLink(sPhone, waMessage(r))}" target="_blank" rel="noopener">📲 ${+r.paid_amount > 0 ? "Receipt" : "Remind"}</a>
        <button type="button" class="light small" data-ledger="${r.id}">🧾 Ledger${paysCount ? ` (${paysCount})` : ""}</button>
        <button type="button" class="light small" data-fedit="${r.id}">✏️ Edit</button>
        ${isAdmin ? `<button type="button" class="light small txt-bad" data-fdel="${r.id}" title="Delete Fee Record">🗑</button>` : ""}
      </div>
      ${!isPaid ? collectDrawerHtml(r, due) : ""}
      ${editDrawerHtml(r)}
      ${ledgerHtml(r)}
    </div>`;
  };

  const hasActiveFilter = !!(feeSearch.trim() || feeFilterClass || feeFilterStatus !== "all");
  const filterScopeLabel = feeFilterClass && sumRes.classScoped ? ` (${clsNameOf(+feeFilterClass)})` : "";

  host.innerHTML = `
    <div class="card fee-summary">
      <div class="fee-sum-head">
        <div>
          <h3 class="m-0">💰 Fee Management${esc(filterScopeLabel)}</h3>
          <p class="muted mt-4 mb-0 txt-sm">कुल ${cntAll} रिकॉर्ड • हर भुगतान व बदलाव पर छात्र को ऑटो नोटिफ़िकेशन</p>
        </div>
        <div class="fee-head-acts">
          <button type="button" class="gold small" id="feeQuickCreate">➕ नई फ़ीस</button>
          <button type="button" class="light small" id="feesCsvBtn">⬇ CSV</button>
        </div>
      </div>

      <div class="fee-kpi-grid">
        <div class="fee-kpi">
          <span class="fee-kpi-lbl">✅ कुल वसूली</span>
          <span class="fee-kpi-val txt-ok">₹${fmtINR(totalPaid)}</span>
          <span class="fee-kpi-sub">${cntPaid} पूरे जमा</span>
        </div>
        <div class="fee-kpi">
          <span class="fee-kpi-lbl">⏳ कुल बकाया</span>
          <span class="fee-kpi-val" style="color:${totalDue > 0 ? "var(--bad)" : "var(--ok)"}">₹${fmtINR(totalDue)}</span>
          <span class="fee-kpi-sub">${cntPend + cntPart} रिकॉर्ड बाकी</span>
        </div>
        <div class="fee-kpi">
          <span class="fee-kpi-lbl">📅 ${esc(defaultPeriod)}</span>
          <span class="fee-kpi-val">₹${fmtINR(thisMonthPaid)}</span>
          <span class="fee-kpi-sub">इस माह वसूली</span>
        </div>
        <div class="fee-kpi">
          <span class="fee-kpi-lbl">📊 स्थिति</span>
          <span class="fee-kpi-val">${colPct}%</span>
          <span class="fee-kpi-sub">${cntPend} बाकी • ${cntPart} आंशिक</span>
        </div>
      </div>

      <div class="fee-col-track">
        <div class="prog"><div style="width:${colPct}%"></div></div>
        <span class="fee-col-pct">${colPct}% वसूली</span>
      </div>
    </div>

    <div class="seg-tabs mb-14">
      <button type="button" class="${feeAdminTab === "records" ? "on" : ""}" data-fatab="records">📋 रिकॉर्ड (${cntAll})</button>
      <button type="button" class="${feeAdminTab === "create" ? "on" : ""}" data-fatab="create">➕ नई फ़ीस</button>
      <button type="button" class="${feeAdminTab === "plans" ? "on" : ""}" data-fatab="plans">⚙️ कक्षा रेट</button>
      ${isAdmin ? `<button type="button" class="${feeAdminTab === "deleted" ? "on" : ""}" data-fatab="deleted">🗑 हटाए गए</button>` : ""}
    </div>

    ${feeAdminTab === "records" ? `
      ${feeErr ? `<div class="card"><p class="txt-bad-b m-0">⚠️ ${esc(feeErr)}<br><span class="muted txt-xs">इंटरनेट जाँचकर पेज दोबारा खोलें — यह खाली लिस्ट नहीं है।</span></p></div>` : ""}
      <div class="card fee-toolbar">
        <div class="fee-filter-row">
          <input type="search" id="feeSearchIn" value="${esc(feeSearch)}" placeholder="🔍 छात्र, महीना, प्रकार या कक्षा खोजें…">
          <select id="feeClsFilter">
            <option value="">सभी कक्षाएँ</option>
            ${myClasses.map(c => `<option value="${c.id}" ${String(feeFilterClass) === String(c.id) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
          </select>
          ${hasActiveFilter ? `<button type="button" class="light small" id="feeClearFilters">✕ फ़िल्टर हटाएँ</button>` : ""}
        </div>
        <div class="fee-filter-pills">
          <button type="button" class="chip ${feeFilterStatus === "all" ? "on" : ""}" data-fst="all">सभी (${cntAll})</button>
          <button type="button" class="chip ${feeFilterStatus === "pending" ? "on" : ""}" data-fst="pending">🔴 बाकी (${cntPend})</button>
          <button type="button" class="chip ${feeFilterStatus === "partial" ? "on" : ""}" data-fst="partial">🟡 आंशिक (${cntPart})</button>
          <button type="button" class="chip ${feeFilterStatus === "paid" ? "on" : ""}" data-fst="paid">🟢 जमा (${cntPaid})</button>
        </div>
      </div>

      <div class="fee-list">
        ${recs.map(recordCard).join("") || `<div class="card">${emptyStateHTML("🧾", hasActiveFilter ? "इस फ़िल्टर में कोई फ़ीस रिकॉर्ड नहीं मिला" : "अभी कोई फ़ीस रिकॉर्ड नहीं है", hasActiveFilter ? "खोज या फ़िल्टर बदलकर देखें।" : "ऊपर '➕ नई फ़ीस' दबाकर पहली फ़ीस बनाएँ।")}</div>`}
      </div>

      <div class="fee-pager">
        <button type="button" class="light small" data-fpage="-1" ${feePage <= 0 ? "disabled" : ""}>← पिछला</button>
        <span class="muted txt-sm">पेज ${feePage + 1} / ${totalPages} • ${cntFiltered} रिकॉर्ड</span>
        <button type="button" class="light small" data-fpage="1" ${feePage >= totalPages - 1 ? "disabled" : ""}>अगला →</button>
      </div>
    ` : ""}

    ${feeAdminTab === "create" ? `
      <div class="card">
        <h3 class="mt-0">➕ Create New Fee</h3>
        <p class="muted mt-0 mb-12 txt-sm">पूरी कक्षा, किसी एक छात्र, या चुने हुए छात्रों के लिए तुरंत फ़ीस जनरेट करें।</p>
        <div class="seg-tabs mb-12">
          <button type="button" class="${feeCreateMode === "class" ? "on" : ""}" data-fcmode="class">👥 पूरी कक्षा</button>
          <button type="button" class="${feeCreateMode === "student" ? "on" : ""}" data-fcmode="student">👤 एक छात्र</button>
          <button type="button" class="${feeCreateMode === "multi" ? "on" : ""}" data-fcmode="multi">☑️ चुने हुए छात्र</button>
        </div>
        <div class="row">
          <div><label>कक्षा</label><select id="fg_class">${myClasses.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></div>
          <div><label>फ़ीस प्रकार</label><select id="fg_type">
            <option value="monthly">मासिक • Monthly</option>
            <option value="yearly">वार्षिक • Yearly</option>
            <option value="admission">प्रवेश • Admission</option>
            <option value="exam">परीक्षा • Exam</option>
            <option value="other">अन्य • Other</option>
          </select></div>
        </div>
        ${feeCreateMode === "class" ? `<p class="muted txt-sm mt-xs mb-8" id="fg_cls_cnt"></p>` : ""}
        ${feeCreateMode === "student" ? `<div id="fg_stud_wrap"><label>छात्र चुनें</label><select id="fg_student"></select></div>` : ""}
        ${feeCreateMode === "multi" ? `<div id="fg_multi_wrap" class="mt-sm">
          <div class="fee-multi-bar">
            <b id="fg_multi_cnt">0 छात्र चुने गए</b>
            <span style="display:flex; gap:6px">
              <button type="button" class="light small" id="fg_multi_all">सभी चुनें</button>
              <button type="button" class="light small" id="fg_multi_none">हटाएँ</button>
            </span>
          </div>
          <div id="fg_multi_list" class="fee-multi-box"></div>
        </div>` : ""}
        <label>अवधि (Period)</label>
        <div class="fee-filter-pills mb-8">
          <button type="button" class="tut-pill" data-fper="${esc(defaultPeriod)}">📅 ${esc(defaultPeriod)}</button>
          <button type="button" class="tut-pill" data-fper="${esc(nextPeriod)}">⏭ ${esc(nextPeriod)}</button>
          <button type="button" class="tut-pill" data-fper="${esc(sessionLabel)}">🎓 ${esc(sessionLabel)}</button>
        </div>
        <div class="row">
          <div><label>अवधि लिखें</label><input id="fg_period" value="${esc(defaultPeriod)}" placeholder="जैसे Dec 2026"></div>
          <div><label>राशि (₹)</label><input id="fg_amount" type="number" min="1" step="0.01" placeholder="जैसे 800"></div>
          <div><label>देय तिथि (वैकल्पिक)</label><input id="fg_due" type="date"></div>
        </div>
        <div class="error mt-xs" id="fg_err"></div>
        <div class="row mt-sm">
          <button type="button" class="gold flex-1" id="fg_gen">${feeCreateMode === "class" ? "👥 पूरी कक्षा की फ़ीस बनाएँ" : feeCreateMode === "multi" ? "☑️ चुने छात्रों की फ़ीस बनाएँ" : "👤 छात्र की फ़ीस बनाएँ"}</button>
          <button type="button" class="light" id="fg_cancel">रीसेट</button>
        </div>
      </div>
    ` : ""}

    ${feeAdminTab === "plans" ? `
      <div class="card">
        <h3 class="mt-0">⚙️ Class-wise Fee Rates</h3>
        <p class="muted mt-0 mb-12 txt-sm">हर कक्षा का मासिक व वार्षिक रेट तय करें — नई फ़ीस बनाते समय राशि अपने-आप भर जाएगी। रेट हटाने के लिए बॉक्स खाली छोड़कर Save दबाएँ।</p>
        <div class="fee-plan-grid">
          ${myClasses.map(c => `<div class="fee-plan-card">
            <div class="fee-plan-name">
              <span>🎓 ${esc(c.name)}</span>
              ${planOf(c.id, "monthly") || planOf(c.id, "yearly") ? `<span class="pill green">Set</span>` : `<span class="pill grey">Not Set</span>`}
            </div>
            <div class="row">
              <div><label>मासिक (₹)</label><input type="number" min="1" step="0.01" id="fp_m_${c.id}" value="${planOf(c.id, "monthly")}" placeholder="खाली = सेट नहीं"></div>
              <div><label>वार्षिक (₹)</label><input type="number" min="1" step="0.01" id="fp_y_${c.id}" value="${planOf(c.id, "yearly")}" placeholder="खाली = सेट नहीं"></div>
            </div>
            <button type="button" class="gold small w-full mt-sm" data-fpsave="${c.id}">💾 रेट सेव करें</button>
          </div>`).join("") || `<p class="muted">अभी कोई कक्षा नहीं है।</p>`}
        </div>
      </div>
    ` : ""}

    ${feeAdminTab === "deleted" && isAdmin ? `
      <div class="card">
        <h3 class="mt-0">🗑 Deleted Fee Records (Audit Log)</h3>
        <p class="muted mt-0 mb-12 txt-sm">सुरक्षा व ऑडिट के लिए सॉफ्ट-डिलीट किए गए पिछले 50 फ़ीस रिकॉर्ड यहाँ सुरक्षित रहते हैं।</p>
        <div class="fee-list mb-0">
          ${deletedRecs.length ? deletedRecs.map(d => `<div class="fee-del-card">
            <div class="fee-top">
              <div class="flex-1-min">
                <div class="fee-sname">${esc(nameOf(d.student_id))}</div>
                <div class="fee-meta">${clsNameOf(d.class_id) ? esc(clsNameOf(d.class_id)) + " • " : ""}${esc(TYPE_HI[d.fee_type] || d.fee_type)} • ${esc(periodLabel(d.period))}</div>
              </div>
              <span class="pill red">Deleted</span>
            </div>
            <div class="fee-meta mt-xs">कुल: <b>₹${fmtINR(d.amount)}</b> • जमा था: <b>₹${fmtINR(d.paid_amount)}</b> • हटाया: ${d.deleted_at ? ledgerDate(d.deleted_at) : "—"}</div>
            <div class="fee-meta mt-xs"><b>कारण:</b> ${esc(d.delete_reason || "—")}</div>
          </div>`).join("") : emptyStateHTML("✅", "कोई हटाया गया फ़ीस रिकॉर्ड नहीं है", "डिलीट किए गए रिकॉर्ड ऑडिट कारण के साथ यहाँ दिखेंगे।")}
        </div>
      </div>
    ` : ""}`;

  // Top & tab switchers
  const quickCreate = document.getElementById("feeQuickCreate");
  if (quickCreate) quickCreate.onclick = () => { feeAdminTab = "create"; renderFees(); };
  host.querySelectorAll("[data-fatab]").forEach(b => b.onclick = () => { feeAdminTab = b.dataset.fatab; renderFees(); });
  host.querySelectorAll("[data-fcmode]").forEach(b => b.onclick = () => { feeCreateMode = b.dataset.fcmode; renderFees(); });

  // Search & filters
  const sIn = document.getElementById("feeSearchIn");
  if (sIn) {
    sIn.oninput = () => {
      feeSearch = sIn.value;
      clearTimeout(sIn._t);
      sIn._t = setTimeout(async () => {
        feePage = 0;
        await renderFees();
        const n = document.getElementById("feeSearchIn");
        if (n) { n.focus(); const v = n.value; n.setSelectionRange(v.length, v.length); }
      }, 240);
    };
  }
  const cSel = document.getElementById("feeClsFilter");
  if (cSel) cSel.onchange = () => { feeFilterClass = cSel.value; feePage = 0; renderFees(); };
  const clrF = document.getElementById("feeClearFilters");
  if (clrF) clrF.onclick = () => { feeSearch = ""; feeFilterClass = ""; feeFilterStatus = "all"; feePage = 0; renderFees(); };
  host.querySelectorAll("[data-fst]").forEach(b => b.onclick = () => { feeFilterStatus = b.dataset.fst; feePage = 0; renderFees(); });
  host.querySelectorAll("[data-fpage]").forEach(b => b.onclick = () => { feePage += +b.dataset.fpage; renderFees(); });

  // Inline drawer close buttons
  host.querySelectorAll("[data-fdrawer-close]").forEach(b => b.onclick = () => {
    const el = document.getElementById(b.dataset.fdrawerClose);
    if (el) el.classList.add("hidden");
  });

  // Toggle Collect drawer (closes Edit/Ledger drawers on same card)
  host.querySelectorAll("[data-fcollect]").forEach(b => b.onclick = () => {
    const rid = b.dataset.fcollect;
    const box = document.getElementById("paybox-" + rid);
    const ed = document.getElementById("editbox-" + rid);
    if (ed) ed.classList.add("hidden");
    if (box) {
      box.classList.toggle("hidden");
      if (!box.classList.contains("hidden")) {
        const inp = document.getElementById("payin-" + rid);
        if (inp) { inp.focus(); inp.select(); }
      }
    }
  });

  // Payment mode pills + quick amount chips
  host.querySelectorAll("[data-pmode]").forEach(b => b.onclick = () => {
    const [rid, mode] = b.dataset.pmode.split(":");
    const box = document.getElementById("paybox-" + rid);
    if (!box) return;
    box.dataset.paymode = mode;
    box.querySelectorAll("[data-pmode]").forEach(x => x.classList.toggle("on", x === b));
  });
  host.querySelectorAll("[data-pqamt]").forEach(b => b.onclick = () => {
    const [rid, amt] = b.dataset.pqamt.split(":");
    const inp = document.getElementById("payin-" + rid);
    if (inp) inp.value = amt;
  });

  // Atomic payment recording with mode/note + backward-compatible fallback
  let payBusy = false;
  const recordPayment = async (rec, rawAmt, mode, remark, triggerBtn) => {
    if (payBusy) return;
    const due = Math.max(0, roundCurrency((+rec.amount || 0) - (+rec.paid_amount || 0)) || 0);
    const vNum = roundCurrency(rawAmt);
    if (!vNum) return toast("सही राशि डालें (0 से बड़ी संख्या)");
    if (vNum > due) return toast(`राशि बकाया ₹${fmtINR(due)} से ज़्यादा नहीं हो सकती`);
    const noteText = formatPayNote(mode, remark);
    const isFull = Math.abs(vNum - due) < 0.01;
    const ok = await taConfirm(
      `${nameOf(rec.student_id)} की ₹${fmtINR(vNum)} ${isFull ? "(पूरी बकाया)" : "(आंशिक)"} फ़ीस जमा दर्ज करें?\n\nमाध्यम: ${noteText}`,
      { title: "💰 भुगतान की पुष्टि", okText: `✅ ₹${fmtINR(vNum)} जमा करें` },
    );
    if (!ok) return;

    const reqKey = `ta_payreq_${rec.id}_${vNum}`;
    let reqId = null;
    try { reqId = sessionStorage.getItem(reqKey); } catch (_) {}
    if (!reqId) {
      reqId = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : null;
      try { if (reqId) sessionStorage.setItem(reqKey, reqId); } catch (_) {}
    }
    if (!reqId) return toast("भुगतान शुरू नहीं हो पाया — कृपया दोबारा प्रयास करें");

    payBusy = true;
    const prevTxt = triggerBtn ? triggerBtn.textContent : "";
    if (triggerBtn) { triggerBtn.disabled = true; triggerBtn.textContent = "⏳ दर्ज हो रहा है…"; }
    try {
      let res = await sb.rpc("ta_record_fee_payment", {
        p_fee_id: rec.id, p_amount: vNum, p_request: reqId, p_note: noteText,
      });
      // Backward compatibility before optional 4-arg migration is applied
      if (res.error && /PGRST202|could not find the function|does not exist/i.test(res.error.message || "")) {
        res = await sb.rpc("ta_record_fee_payment", { p_fee_id: rec.id, p_amount: vNum, p_request: reqId });
      }
      if (res.error) return toast("त्रुटि: " + friendlyErr(res.error), 5000);
      try { sessionStorage.removeItem(reqKey); } catch (_) {}
      const row = Array.isArray(res.data) ? res.data[0] : res.data;
      const paid = row && row.paid_amount != null ? +row.paid_amount : (+rec.paid_amount || 0) + vNum;
      const dueLeft = Math.max(0, (+rec.amount || 0) - paid);
      const nres = await notifyUsers(
        [rec.student_id],
        "fee",
        "💰 फ़ीस जमा हुई",
        `आपकी ${TYPE_HI[rec.fee_type] || rec.fee_type} (${periodLabel(rec.period)}) में ₹${fmtINR(vNum)} (${noteText}) जमा हुए। कुल जमा: ₹${fmtINR(paid)} / ₹${fmtINR(rec.amount)}${dueLeft > 0 ? ` • बाकी: ₹${fmtINR(dueLeft)}` : " • पूरी फ़ीस जमा ✅"}`,
      );
      toastWithNotify(`₹${fmtINR(vNum)} जमा दर्ज हो गया ✅`, nres);
      renderFees();
    } finally {
      payBusy = false;
      if (triggerBtn) { triggerBtn.disabled = false; triggerBtn.textContent = prevTxt; }
    }
  };

  host.querySelectorAll("[data-fpay-save]").forEach(b => {
    const rid = +b.dataset.fpaySave;
    const submitCollect = async () => {
      const rec = recById.get(rid);
      const box = document.getElementById("paybox-" + rid);
      const inp = document.getElementById("payin-" + rid);
      const noteIn = document.getElementById("paynote-" + rid);
      if (rec && inp) await recordPayment(rec, inp.value, box?.dataset.paymode || "Cash", noteIn?.value || "", b);
    };
    b.onclick = submitCollect;
    const inp = document.getElementById("payin-" + rid);
    if (inp) inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); submitCollect(); } };
  });

  // Print receipt
  host.querySelectorAll("[data-fprint]").forEach(b => b.onclick = () => {
    const rec = recById.get(+b.dataset.fprint);
    if (rec) printFeeReceipt(rec);
  });

  // Ledger toggle
  host.querySelectorAll("[data-ledger]").forEach(b => b.onclick = () => {
    const el = document.getElementById("ledger-" + b.dataset.ledger);
    if (el) el.classList.toggle("hidden");
  });

  // Payment reversal
  host.querySelectorAll("[data-frev]").forEach(b => b.onclick = async () => {
    const rec = recById.get(+b.dataset.frevrec);
    if (!(await taConfirm(`${rec ? nameOf(rec.student_id) : "छात्र"} का ₹${fmtINR(b.dataset.frevamt)} भुगतान वापस (reverse) करें?\n\nजमा राशि उतनी घट जाएगी और बकाया फिर दिखेगा।`, { title: "↩ भुगतान वापस करें", okText: "↩ हाँ, Reverse करें" }))) return;
    const reason = await taPrompt("वापस करने का कारण लिखें (ऑडिट के लिए ज़रूरी):");
    if (!reason || !reason.trim()) return;
    const { error } = await withBusy(b, () => sb.rpc("ta_reverse_fee_payment", { p_payment_id: +b.dataset.frev, p_reason: reason.trim() })) || {};
    if (error) return toast(/function|schema cache|not find/i.test(error.message || "") ? "⚠️ Reverse की सुविधा सर्वर पर अभी चालू नहीं है" : "त्रुटि: " + friendlyErr(error), 6000);
    toast("भुगतान वापस हो गया ↩ — बकाया फिर से दिखेगा");
    if (rec) {
      await notifyUsers(
        [rec.student_id],
        "fee",
        "↩ फ़ीस भुगतान संशोधित",
        `₹${fmtINR(b.dataset.frevamt)} की गलत एंट्री वापस कर दी गई है (${TYPE_HI[rec.fee_type] || rec.fee_type} — ${periodLabel(rec.period)})।`,
      );
    }
    renderFees();
  });

  // Inline Edit drawer toggle + save (amount, type, period, due_date + notification + audit)
  host.querySelectorAll("[data-fedit]").forEach(b => b.onclick = () => {
    const rid = b.dataset.fedit;
    const ed = document.getElementById("editbox-" + rid);
    const pb = document.getElementById("paybox-" + rid);
    if (pb) pb.classList.add("hidden");
    if (ed) ed.classList.toggle("hidden");
  });
  host.querySelectorAll("[data-fedit-save]").forEach(b => b.onclick = async () => {
    const rid = +b.dataset.feditSave;
    const rec = recById.get(rid);
    if (!rec) return;
    const errEl = document.getElementById("fe_err_" + rid);
    if (errEl) errEl.textContent = "";
    const amount = roundCurrency(document.getElementById("fe_amt_" + rid)?.value);
    const feeType = document.getElementById("fe_type_" + rid)?.value || rec.fee_type;
    const period = normalizePeriod((document.getElementById("fe_per_" + rid)?.value || "").trim());
    const dueDate = document.getElementById("fe_due_" + rid)?.value || null;
    if (!amount) { if (errEl) errEl.textContent = "राशि 0 से बड़ी सही संख्या रखें"; return; }
    if (!period) { if (errEl) errEl.textContent = "Period sahi format me likhen — jaise Dec 2026"; return; }
    if (amount < (+rec.paid_amount || 0)) {
      if (errEl) errEl.textContent = `राशि जमा ₹${fmtINR(rec.paid_amount)} से कम नहीं हो सकती — पहले गलत भुगतान Reverse करें`;
      return;
    }
    const status = computeFeeStatus(amount, rec.paid_amount);
    const { data: upd, error } = await withBusy(b, () =>
      sb.from("fee_records").update({ amount, fee_type: feeType, period, due_date: dueDate, status }).eq("id", rec.id).select("id")
    ) || {};
    if (error) { if (errEl) errEl.textContent = friendlyErr(error); return; }
    if (!upd || !upd.length) { if (errEl) errEl.textContent = "बदलाव सेव नहीं हुआ — अनुमति जाँचें"; return; }
    const nres = await notifyUsers(
      [rec.student_id],
      "fee",
      "✏️ फ़ीस रिकॉर्ड अपडेट",
      `${TYPE_HI[feeType] || feeType} (${period}): कुल राशि ₹${fmtINR(amount)}${dueDate ? ` • देय तिथि: ${dueDate}` : ""}।`,
    );
    toastWithNotify("फ़ीस रिकॉर्ड अपडेट हो गया ✅", nres);
    renderFees();
  });

  // Soft-delete (Admin only)
  if (isAdmin) {
    host.querySelectorAll("[data-fdel]").forEach(b => b.onclick = async () => {
      const rec = recById.get(+b.dataset.fdel);
      if (!rec) return;
      const warn = +rec.paid_amount > 0 ? `\n\n⚠️ चेतावनी: इस रिकॉर्ड पर ₹${fmtINR(rec.paid_amount)} जमा है!` : "";
      if (!(await taConfirm(`फ़ीस रिकॉर्ड डिलीट करें?\n\n${nameOf(rec.student_id)} — ${TYPE_HI[rec.fee_type] || rec.fee_type} (${periodLabel(rec.period)}) • ₹${fmtINR(rec.amount)}${warn}`, { title: "🗑 फ़ीस डिलीट करें", okText: "🗑 हाँ, डिलीट करें" }))) return;
      const reason = await taPrompt("डिलीट करने का कारण लिखें (ऑडिट लॉग के लिए ज़रूरी):");
      if (!reason || !reason.trim()) return;
      const { error } = await withBusy(b, () => sb.rpc("soft_delete_fee_record", { p_fee_record_id: rec.id, p_reason: reason.trim() })) || {};
      if (error) return toast("त्रुटि: " + friendlyErr(error), 5000);
      toast("फ़ीस रिकॉर्ड हटाया गया 🗑 (Audit Log में सुरक्षित)");
      renderFees();
    });
  }

  // Class Rates save (supports BOTH upserting set rates AND deleting cleared rates!)
  host.querySelectorAll("[data-fpsave]").forEach(b => {
    const cid = +b.dataset.fpsave;
    const mEl = document.getElementById("fp_m_" + cid);
    const yEl = document.getElementById("fp_y_" + cid);
    const initM = mEl ? mEl.value : "";
    const initY = yEl ? yEl.value : "";
    guardForm(b, [mEl, yEl], () => (mEl && mEl.value !== initM) || (yEl && yEl.value !== initY));
    b.onclick = async () => {
      const toUpsert = [];
      const toDelete = [];
      for (const [type, el, initVal] of [["monthly", mEl, initM], ["yearly", yEl, initY]]) {
        const raw = (el ? el.value : "").trim();
        if (raw === "") {
          if (initVal !== "") toDelete.push(type);
          continue;
        }
        const num = roundCurrency(raw);
        if (!num) return toast((type === "monthly" ? "मासिक" : "वार्षिक") + " रेट 0 से बड़ी सही संख्या रखें");
        toUpsert.push({ class_id: cid, fee_type: type, amount: num });
      }
      if (!toUpsert.length && !toDelete.length) return toast("कोई बदलाव नहीं है");
      const res = await withBusy(b, async () => {
        if (toUpsert.length) {
          const { error } = await sb.from("fee_plans").upsert(toUpsert, { onConflict: "class_id,fee_type" });
          if (error) return { error };
        }
        if (toDelete.length) {
          const { error } = await sb.from("fee_plans").delete().eq("class_id", cid).in("fee_type", toDelete);
          if (error) return { error };
        }
        return { error: null };
      });
      if (!res || res.error) return toast("त्रुटि: " + friendlyErr(res?.error || "error"), 5000);
      toast(toDelete.length && !toUpsert.length ? "फ़ीस रेट हटा दिया गया ✅" : "कक्षा फ़ीस रेट सेव हो गए 💰");
      renderFees();
    };
  });

  // Create Fee tab wiring (Whole Class / Single Student / Multi-Student)
  const fgClass = document.getElementById("fg_class");
  const fgType = document.getElementById("fg_type");
  const fgStud = document.getElementById("fg_student");
  const fgAmt = document.getElementById("fg_amount");
  const fgMultiList = document.getElementById("fg_multi_list");
  const fgMultiCnt = document.getElementById("fg_multi_cnt");
  const fgClsCnt = document.getElementById("fg_cls_cnt");
  const multiSelected = new Set();
  let syncFg = () => {};

  const classStudentIds = (cid) => [...new Set((enrAll || []).filter(e => e.class_id === cid).map(e => e.user_id))]
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b), "en-IN"));

  const syncMultiCount = () => {
    if (fgMultiCnt) fgMultiCnt.textContent = `${multiSelected.size} छात्र चुने गए`;
    syncFg();
  };

  const syncStudents = () => {
    if (!fgClass) return;
    const cid = +fgClass.value;
    const ids = classStudentIds(cid);
    if (fgClsCnt) fgClsCnt.textContent = ids.length ? `इस कक्षा में ${ids.length} छात्र नामांकित हैं — सभी के लिए फ़ीस बनेगी।` : "⚠️ इस कक्षा में अभी कोई छात्र नामांकित नहीं है।";
    if (fgStud) {
      fgStud.innerHTML = ids.length
        ? ids.map(id => `<option value="${esc(id)}">${esc(nameOf(id))}${phoneOf(id) ? ` (${esc(phoneOf(id))})` : ""}</option>`).join("")
        : `<option value="">इस कक्षा में कोई छात्र नहीं है</option>`;
    }
    if (fgMultiList) {
      multiSelected.clear();
      fgMultiList.innerHTML = ids.length
        ? ids.map(id => `<label class="checkrow"><input type="checkbox" class="fg-mcb" value="${esc(id)}"><span><b>${esc(nameOf(id))}</b>${phoneOf(id) ? ` <span class="muted">• ${esc(phoneOf(id))}</span>` : ""}</span></label>`).join("")
        : `<p class="muted my-6">इस कक्षा में कोई छात्र नामांकित नहीं है।</p>`;
      fgMultiList.querySelectorAll(".fg-mcb").forEach(cb => cb.onchange = () => {
        if (cb.checked) multiSelected.add(cb.value); else multiSelected.delete(cb.value);
        syncMultiCount();
      });
      syncMultiCount();
    }
  };

  const syncAmt = () => {
    if (!fgClass || !fgType) return;
    const p = (plans || []).find(x => x.class_id === +fgClass.value && x.fee_type === fgType.value);
    if (fgAmt) {
      if (p) {
        fgAmt.value = p.amount;
        fgAmt.dataset.auto = "1";
      } else if (fgAmt.dataset.auto === "1") {
        // Clear stale auto-filled rate when switching to Admission/Exam/Other
        fgAmt.value = "";
        fgAmt.dataset.auto = "";
      }
    }
    syncStudents();
    syncFg();
  };

  if (fgAmt) fgAmt.addEventListener("input", () => { fgAmt.dataset.auto = ""; });
  if (fgClass) fgClass.onchange = syncAmt;
  if (fgType) fgType.onchange = syncAmt;
  const multiAllBtn = document.getElementById("fg_multi_all");
  const multiNoneBtn = document.getElementById("fg_multi_none");
  if (multiAllBtn && fgMultiList) multiAllBtn.onclick = () => {
    fgMultiList.querySelectorAll(".fg-mcb").forEach(cb => { cb.checked = true; multiSelected.add(cb.value); });
    syncMultiCount();
  };
  if (multiNoneBtn && fgMultiList) multiNoneBtn.onclick = () => {
    fgMultiList.querySelectorAll(".fg-mcb").forEach(cb => { cb.checked = false; });
    multiSelected.clear();
    syncMultiCount();
  };

  syncFg = guardForm("fg_gen", ["fg_period", "fg_amount", "fg_class", "fg_student"], () =>
    fv("fg_period").length > 0 &&
    +fv("fg_amount") > 0 &&
    (feeCreateMode !== "student" || !!fv("fg_student")) &&
    (feeCreateMode !== "multi" || multiSelected.size > 0)
  );
  syncAmt();

  const fgCancel = document.getElementById("fg_cancel");
  if (fgCancel) fgCancel.onclick = () => {
    clearFields(["fg_amount", "fg_due"]);
    if (fgAmt) fgAmt.dataset.auto = "";
    const per = document.getElementById("fg_period");
    if (per) per.value = defaultPeriod;
    const e2 = document.getElementById("fg_err");
    if (e2) e2.textContent = "";
    syncAmt();
  };
  host.querySelectorAll("[data-fper]").forEach(b => b.onclick = () => {
    const inp = document.getElementById("fg_period");
    if (inp) { inp.value = b.dataset.fper; inp.dispatchEvent(new Event("input", { bubbles: true })); }
  });

  const fgGen = document.getElementById("fg_gen");
  if (fgGen) fgGen.onclick = async () => {
    const err = document.getElementById("fg_err");
    err.textContent = "";
    const cid = +fgClass.value;
    const type = fgType.value;
    const period = normalizePeriod(document.getElementById("fg_period").value.trim());
    const amount = roundCurrency(document.getElementById("fg_amount").value);
    const due = document.getElementById("fg_due").value || null;
    if (!period || !amount) { err.textContent = "Period sahi format me likhen (jaise Dec 2026) aur amount 0 se bada rakhen"; return; }

    let targets = [];
    if (feeCreateMode === "student") {
      const sid = fgStud && fgStud.value;
      if (!sid) { err.textContent = "कृपया एक छात्र चुनें"; return; }
      targets = [sid];
    } else if (feeCreateMode === "multi") {
      targets = [...multiSelected];
      if (!targets.length) { err.textContent = "कम से कम एक छात्र चुनें"; return; }
    } else {
      targets = classStudentIds(cid);
      if (!targets.length) { err.textContent = "इस कक्षा में कोई छात्र नामांकित नहीं है"; return; }
    }

    const prevTxt = fgGen.textContent;
    fgGen.disabled = true;
    fgGen.textContent = "⏳ फ़ीस बन रही है…";
    try {
      // Check existing active records first (works cleanly with BOTH full and partial unique indexes!)
      const { data: existing, error: exErr } = await sb.from("fee_records")
        .select("student_id")
        .in("student_id", targets)
        .eq("fee_type", type)
        .eq("period", period)
        .is("deleted_at", null);
      if (exErr) { err.textContent = friendlyErr(exErr); return; }
      const existingSet = new Set((existing || []).map(x => x.student_id));
      const newTargets = targets.filter(sid => !existingSet.has(sid));
      const already = targets.length - newTargets.length;
      if (!newTargets.length) {
        toast(`सभी ${already} छात्रों के पास ${period} की यह फ़ीस पहले से मौजूद है।`, 4500);
        return;
      }
      const rows = newTargets.map(sid => ({
        student_id: sid, class_id: cid, fee_type: type, period, amount, due_date: due, recorded_by: me.id,
      }));
      const { data: inserted, error } = await sb.from("fee_records").insert(rows).select("student_id");
      if (error) {
        if (/duplicate key|unique constraint/i.test(error.message || "")) {
          err.textContent = "यह फ़ीस पहले डिलीट की गई थी — इसे दोबारा बनाने के लिए DB का Partial Unique Index अपडेट लागू करना होगा (या अवधि बदलकर बनाएँ)।";
        } else {
          err.textContent = friendlyErr(error);
        }
        return;
      }
      const newIds = (inserted || []).map(r => r.student_id);
      const nres = newIds.length ? await notifyUsers(
        newIds,
        "fee",
        "🧾 नई फ़ीस जारी",
        `${TYPE_HI[type] || type} (${period}): ₹${fmtINR(amount)}${due ? ` • अंतिम तिथि: ${due}` : ""} — कृपया समय पर जमा करें।`,
      ) : null;
      toastWithNotify(
        already
          ? `फ़ीस बन गई — ${newIds.length} नए, ${already} के पास पहले से थी 🧾`
          : `फ़ीस बन गई — ${newIds.length} छात्र के लिए 🧾`,
        nres,
      );
      feeAdminTab = "records";
      feePage = 0;
      renderFees();
    } finally {
      fgGen.disabled = false;
      fgGen.textContent = prevTxt;
    }
  };

  // CSV Export (with phone + truncation warning past 5,000 rows)
  const csvBtn = document.getElementById("feesCsvBtn");
  if (csvBtn) csvBtn.onclick = async () => {
    csvBtn.disabled = true;
    const all = [];
    let truncated = false;
    try {
      for (let off = 0; off < 5000; off += 100) {
        const { data, error } = await sb.rpc("ta_fee_page", {
          p_class: feeFilterClass ? +feeFilterClass : null,
          p_status: feeFilterStatus,
          p_search: feeSearch.trim(),
          p_offset: off,
          p_size: 100,
          p_with_ledger: false,
        });
        if (error) { toast("त्रुटि: " + friendlyErr(error)); return; }
        all.push(...(data || []));
        if (!data || data.length < 100) break;
        if (off === 4900 && data.length === 100) truncated = true;
      }
      if (!all.length) { toast("डाउनलोड करने के लिए कोई फ़ीस रिकॉर्ड नहीं है"); return; }
      downloadCSV(
        "fees.csv",
        ["Student", "Phone", "Class", "Type", "Period", "Amount", "Paid", "Balance", "Status", "Due Date"],
        all.map(r => [
          r.student_name || "",
          r.student_phone || "",
          clsNameOf(r.class_id),
          r.fee_type,
          r.period,
          r.amount,
          r.paid_amount,
          Math.max(0, (+r.amount || 0) - (+r.paid_amount || 0)),
          r.status,
          r.due_date || "",
        ]),
      );
      toast(truncated ? "CSV डाउनलोड हो गई (पहले 5,000 रिकॉर्ड) ⬇" : "CSV डाउनलोड हो गई ⬇");
    } finally { csvBtn.disabled = false; }
  };
}

/* ---------------- Question Bank (staff only) ---------------- */
let qBankSearch = "";
let qBankLimit = 50, qBankClass = "", qBankSubject = ""; // v99 pagination/filter
let qEditId = null;
let qEditReturnY = null; // v101: edit ke baad list ki wahi jagah
async function renderQBank(subjects, chapters) {
  const host = document.getElementById("qbank");
  if (!host) return;
  let qQuery = sb.from("questions").select("id,class_id,subject_id,chapter_id,question_text,qtype,options,marks,correct_answer,explanation,difficulty").order("created_at", { ascending: false }).limit(qBankLimit);
  if (qBankSearch.trim()) qQuery = qQuery.ilike("question_text", "%" + qBankSearch.trim().replace(/[%_]/g, "") + "%");
  if (qBankClass) qQuery = qQuery.eq("class_id", +qBankClass);
  if (qBankSubject) qQuery = qQuery.eq("subject_id", +qBankSubject);
  const { data: qs, error: qLoadErr } = await qQuery;
  if (qLoadErr) { host.innerHTML = `<div class="card pol-sec"><h3>❓ Question Bank</h3><p class="txt-bad-b">⚠️ Questions load नहीं हो पाए — ये खाली bank नहीं है।<br><span class="muted">${esc(friendlyErr(qLoadErr))}</span></p><button class="gold w-full" id="q_retry">Retry</button></div>`; const rb = document.getElementById("q_retry"); if (rb) rb.onclick = () => renderQBank(subjects, chapters); return; }
  const subName = (id) => (subjects.find(s => s.id === id) || {}).name || "";
  host.innerHTML = `
    <div class="card pol-sec"><h3>❓ Question Bank (${qs ? qs.length : 0} ${qBankSearch.trim() ? "मिले" : "हाल के"})</h3>
      <p>यहाँ के प्रश्न tests में इस्तेमाल होंगे। सही जवाब सिर्फ़ staff को दिखते हैं — छात्रों को कभी नहीं। गलत प्रश्न/key मिले तो ✏️ Edit से यहीं ठीक करें।</p>
      <div class="row mb-10"><input type="search" id="q_search" value="${esc(qBankSearch)}" placeholder="🔍 प्रश्न खोजें…" style="flex:2"><button class="light" id="q_search_btn">Search</button>${qBankSearch ? `<button class="light" id="q_search_clear">Clear</button>` : ""}</div>
      <div class="row mb-10">
        <select id="q_fclass" style="flex:1"><option value="">सभी कक्षाएँ</option>${myClasses.map(c => `<option value="${c.id}" ${String(qBankClass) === String(c.id) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
        <select id="q_fsubject" style="flex:1"><option value="">All Subjects</option>${subjects.filter(s => !qBankClass || s.class_id === +qBankClass).map(s => `<option value="${s.id}" ${String(qBankSubject) === String(s.id) ? "selected" : ""}>${esc(subjLabel(s))}</option>`).join("")}</select>
      </div>
      <div id="q_edit_banner" class="hidden" style="background:#fdf3d7;border-radius:10px;padding:8px 12px;margin-bottom:10px"></div>
      <label>Type</label>
      <select id="q_type">
        <option value="mcq_single">MCQ (one correct answer)</option>
        <option value="mcq_multi">MCQ (more than one correct answer)</option>
        <option value="true_false">True / False</option>
        <option value="fill_blank">Fill in the blank</option>
        <option value="short">Short answer (teacher will check)</option>
        <option value="descriptive">Long answer (teacher will check)</option>
      </select>
      <label>Class</label><select id="q_class">${myClasses.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
      <label>Subject</label><select id="q_subject"><option value="">—</option></select>
      <label>Chapter</label><select id="q_chapter" disabled><option value="">— पहले विषय चुनें —</option></select>
      <label>Question</label><textarea id="q_text" placeholder="Write the question here…"></textarea>
      <div id="q_opts">
        <label>Options (for MCQ)</label>
        <div class="row"><input id="q_oA" placeholder="A"><input id="q_oB" placeholder="B"></div>
        <div class="row"><input id="q_oC" placeholder="C"><input id="q_oD" placeholder="D"></div>
        <div id="q_multi_wrap" class="hidden"><label>Correct Answers (tick all that are correct)</label>
        <div class="row">${["A","B","C","D"].map(k => `<label class="checkrow"><input type="checkbox" class="q_multi_corr" value="${k}"><span>${k}</span></label>`).join("")}</div></div>
      </div>
      <label>Correct Answer</label>
      <select id="q_correct_sel">
        <option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="D">D</option>
        <option value="true">True</option><option value="false">False</option>
      </select>
      <input id="q_correct_text" class="hidden" placeholder="Write the correct answer (for fill in the blank)">
      <div id="q_model_wrap" class="hidden"><label>Model Answer (teacher grading के लिए)</label><textarea id="q_model" placeholder="सही जवाब का model — grading screen पर teacher को दिखेगा"></textarea></div>
      <label>Explanation (shown after the result)</label><textarea id="q_expl" placeholder="Why is this answer correct…"></textarea>
      <div class="row">
        <div><label>Marks</label><input id="q_marks" type="number" value="1" min="0" step="0.5"></div>
        <div><label>Difficulty</label><select id="q_diff"><option>easy</option><option selected>medium</option><option>hard</option></select></div>
      </div>
      <div class="error" id="q_err"></div>
      <button class="gold w-full" id="q_add">Add Question</button>
      <button class="light w-full mt-sm" id="q_clear">Clear</button>
      <button class="light hidden w-full mt-sm" id="q_cancel_edit">Cancel Edit</button>
      <div class="v45rows mt-10">
      ${(qs || []).map(q => `<div class="item" id="qrow-${q.id}"><div><div class="t txt-md">${esc(q.question_text.slice(0, 90))}${q.question_text.length > 90 ? "…" : ""}</div>
        <div class="s">${esc(qtypeLabel(q.qtype))} • ${esc(subName(q.subject_id))} • ${plural(q.marks, "mark", "marks")} • सही जवाब: ${esc(correctLabel(q))}</div></div>
        <span style="display:flex;gap:6px"><button class="light small" data-qedit="${q.id}">✏️ Edit</button><button class="danger small" data-qdel="${q.id}">✕</button></span></div>`).join("") || `<p class="muted">कोई प्रश्न नहीं मिला।</p>`}
      </div>
      ${(qs || []).length >= qBankLimit ? `<button class="light w-full mt-10" id="q_more">Load More Questions (${qBankLimit} shown)</button>` : ""}
    </div>`;
  const qMore = document.getElementById("q_more");
  if (qMore) qMore.onclick = () => { qBankLimit += 50; renderQBank(subjects, chapters); };
  const qFc = document.getElementById("q_fclass"), qFs = document.getElementById("q_fsubject");
  if (qFc) qFc.onchange = () => { qBankClass = qFc.value; qBankSubject = ""; qBankLimit = 50; qEditId = null; renderQBank(subjects, chapters); };
  if (qFs) qFs.onchange = () => { qBankSubject = qFs.value; qBankLimit = 50; qEditId = null; renderQBank(subjects, chapters); };
  const typeSel = document.getElementById("q_type");
  const syncQ = () => {
    const t = typeSel.value;
    document.getElementById("q_opts").classList.toggle("hidden", t !== "mcq_single" && t !== "mcq_multi");
    document.getElementById("q_correct_sel").classList.toggle("hidden", t === "fill_blank" || t === "short" || t === "descriptive" || t === "mcq_multi");
    // v90 (M9): correct-answer choices type ke hisaab se — MCQ me True nahi
    const cs = document.getElementById("q_correct_sel");
    const cur = cs.value;
    cs.innerHTML = t === "true_false"
      ? `<option value="true">True</option><option value="false">False</option>`
      : `<option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="D">D</option>`;
    if ([...cs.options].some(o => o.value === cur)) cs.value = cur;
    document.getElementById("q_multi_wrap").classList.toggle("hidden", t !== "mcq_multi");
    document.getElementById("q_correct_text").classList.toggle("hidden", t !== "fill_blank");
    document.getElementById("q_model_wrap").classList.toggle("hidden", t !== "short" && t !== "descriptive");
  };
  typeSel.onchange = () => { syncQ(); syncQGuard(); }; syncQ();
  // v101: class -> subject -> chapter cascade
  const qClassSel = document.getElementById("q_class"), qSubjSel = document.getElementById("q_subject"), qChapSel = document.getElementById("q_chapter");
  const syncQCascade = (keepSubj, keepChap) => {
    fillSubjectSelect(qSubjSel, subjects, qClassSel.value, "—");
    if (keepSubj) qSubjSel.value = keepSubj;
    fillChapterSelect(qChapSel, chapters, qSubjSel.value, "— कोई नहीं —");
    if (keepChap) qChapSel.value = keepChap;
  };
  qClassSel.onchange = () => { syncQCascade(); syncQGuard(); };
  qSubjSel.onchange = () => { fillChapterSelect(qChapSel, chapters, qSubjSel.value, "— कोई नहीं —"); syncQGuard(); };
  syncQCascade();
  const syncQGuard = guardForm("q_add",
    ["q_type", "q_class", "q_subject", "q_text", "q_oA", "q_oB", "q_oC", "q_oD", "q_correct_sel", "q_correct_text", "q_model", "q_expl", "q_marks", ".q_multi_corr"],
    () => {
      const t = typeSel.value;
      if (!fv("q_text") || !(+fv("q_marks") > 0)) return false;
      if (t === "mcq_single" || t === "mcq_multi") {
        if (["q_oA", "q_oB", "q_oC", "q_oD"].some(id => !fv(id))) return false;
        if (t === "mcq_multi" && !host.querySelector(".q_multi_corr:checked")) return false;
      }
      if (t === "fill_blank" && (!fv("q_correct_text") || !fv("q_text").includes("_____"))) return false;
      if ((t === "short" || t === "descriptive") && !fv("q_model")) return false;
      if (["mcq_single", "mcq_multi", "true_false", "fill_blank"].includes(t) && !fv("q_expl")) return false;
      return true;
    });
  const resetQForm = () => {
    qEditId = null;
    clearFields(["q_text", "q_oA", "q_oB", "q_oC", "q_oD", "q_correct_text", "q_model", "q_expl"]);
    host.querySelectorAll(".q_multi_corr").forEach(cb => cb.checked = false);
    document.getElementById("q_marks").value = 1;
    typeSel.value = "mcq_single"; syncQ();
    syncQCascade();
    document.getElementById("q_add").textContent = "Add Question";
    document.getElementById("q_cancel_edit").classList.add("hidden");
    const bn = document.getElementById("q_edit_banner"); bn.classList.add("hidden"); bn.innerHTML = "";
    const er = document.getElementById("q_err"); if (er) er.textContent = "";
    syncQGuard();
  };
  document.getElementById("q_clear").onclick = resetQForm;
  host.querySelectorAll("[data-qdel]").forEach(b => b.onclick = () => {
    toast("Question delete नहीं होता \u2014 पुराने results बचे रहें। Question को test से हटा दें।", 4200);
  });
  const doQSearch = () => { qEditId = null; qBankLimit = 50; qBankSearch = document.getElementById("q_search").value; renderQBank(subjects, chapters); }; // v93: poora Manage refetch nahi
  document.getElementById("q_search_btn").onclick = doQSearch;
  document.getElementById("q_search").onkeydown = (e) => { if (e.key === "Enter") doQSearch(); };
  const qClear = document.getElementById("q_search_clear");
  if (qClear) qClear.onclick = () => { qEditId = null; qBankSearch = ""; renderQBank(subjects, chapters); };
  host.querySelectorAll("[data-qedit]").forEach(b => b.onclick = () => {
    const q = (qs || []).find(x => x.id === +b.dataset.qedit); if (!q) return;
    // v99: asamanya format wala question edit-save par chup-chaap bigad
    // sakta tha (key default "A", options katna) — aise ko yahan se
    // edit hi nahi karne denge.
    const knownTypes = ["mcq_single", "mcq_multi", "true_false", "fill_blank", "short", "descriptive"];
    const corrArr = Array.isArray(q.correct_answer) ? q.correct_answer.map(String) : null;
    const optKeys = Array.isArray(q.options) ? q.options.map(o => String(o && o.key)) : null;
    let unsafe = "";
    if (!knownTypes.includes(q.qtype)) unsafe = "question का type (" + q.qtype + ") इस form में नहीं है";
    else if (!corrArr || !corrArr.length || corrArr.some(v => v === "")) unsafe = "correct_answer का format असामान्य है";
    else if ((q.qtype === "mcq_single" || q.qtype === "mcq_multi")) {
      if (!optKeys || optKeys.length !== 4 || optKeys.some(k => !["A", "B", "C", "D"].includes(k)) || new Set(optKeys).size !== 4) unsafe = "options 4 (A–D) नहीं हैं";
      else if (corrArr.some(k => !optKeys.includes(k))) unsafe = "सही जवाब options में नहीं है";
      else if (q.qtype === "mcq_single" && corrArr.length !== 1) unsafe = "एक से ज़्यादा सही जवाब दर्ज हैं";
    } else if (q.qtype === "true_false" && (corrArr.length !== 1 || !["true", "false"].includes(corrArr[0]))) unsafe = "True/False जवाब असामान्य है";
    else if ((q.qtype === "fill_blank" || q.qtype === "short" || q.qtype === "descriptive") && corrArr.length !== 1) unsafe = "एक से ज़्यादा जवाब दर्ज हैं — बाकी खो जाएँगे";
    if (unsafe) { toast("⛔ ये question यहाँ से edit नहीं होगा: " + unsafe + "। Save करने से key/options बिगड़ सकते हैं — कृपया एडमिन से संपर्क करें।", 7000); return; }
    qEditId = q.id; qEditReturnY = window.scrollY;
    typeSel.value = ["mcq_single","mcq_multi","true_false","fill_blank","short","descriptive"].includes(q.qtype) ? q.qtype : "mcq_single";
    syncQ();
    document.getElementById("q_class").value = q.class_id || "";
    syncQCascade(q.subject_id || "", q.chapter_id || "");
    document.getElementById("q_text").value = q.question_text || "";
    const opts = Array.isArray(q.options) ? q.options : [];
    ["A","B","C","D"].forEach((k, i) => { const el = document.getElementById("q_o" + k); if (el) el.value = (opts.find(o => String(o.key) === k) || opts[i] || {}).text || ""; });
    const corr = Array.isArray(q.correct_answer) ? String(q.correct_answer[0] ?? "") : "";
    if (q.qtype === "fill_blank") document.getElementById("q_correct_text").value = corr;
    if (q.qtype === "short" || q.qtype === "descriptive") document.getElementById("q_model").value = corr;
    else document.getElementById("q_correct_sel").value = corr;
    if (q.qtype === "mcq_multi" && Array.isArray(q.correct_answer)) host.querySelectorAll(".q_multi_corr").forEach(cb => cb.checked = q.correct_answer.map(String).includes(cb.value));
    document.getElementById("q_expl").value = q.explanation || "";
    document.getElementById("q_marks").value = q.marks ?? 1;
    document.getElementById("q_diff").value = q.difficulty || "medium";
    document.getElementById("q_add").textContent = "💾 Save Changes";
    document.getElementById("q_cancel_edit").classList.remove("hidden");
    const banner = document.getElementById("q_edit_banner");
    banner.classList.remove("hidden");
    banner.innerHTML = "✏️ <b>Edit हो रहा है:</b> " + esc((q.question_text || "").slice(0, 80)) + " — बदलाव save करने पर आगे के tests में सही key लगेगी। " + `<button type="button" class="light small" id="q_back_list">↩ Back to List</button>`;
    document.getElementById("q_back_list").onclick = () => { resetQForm(); if (qEditReturnY != null) window.scrollTo({ top: qEditReturnY, behavior: "smooth" }); };
    syncQGuard();
    host.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  document.getElementById("q_cancel_edit").onclick = async () => { qEditId = null; await renderQBank(subjects, chapters); if (qEditReturnY != null) window.scrollTo({ top: qEditReturnY }); };
  document.getElementById("q_add").onclick = async () => {
    const err = document.getElementById("q_err"); err.textContent = "";
    const t = typeSel.value;
    const text = document.getElementById("q_text").value.trim();
    if (!text) { err.textContent = "Write the question"; return; }
    let options = null, correct = null;
    if (t === "mcq_single" || t === "mcq_multi") {
      options = ["A", "B", "C", "D"].map(k => ({ key: k, text: document.getElementById("q_o" + k).value.trim() }));
      if (options.some(o => !o.text)) { err.textContent = "Write all four options"; return; }
      if (t === "mcq_multi") {
        correct = [...host.querySelectorAll(".q_multi_corr:checked")].map(cb => cb.value);
        if (!correct.length) { err.textContent = "Tick at least one correct answer"; return; }
      } else {
        correct = [document.getElementById("q_correct_sel").value];
        if (!["A","B","C","D"].includes(correct[0])) { err.textContent = "सही जवाब A, B, C या D चुनें"; return; }
      }
    } else if (t === "true_false") {
      options = [{ key: "true", text: "True" }, { key: "false", text: "False" }];
      const cv = document.getElementById("q_correct_sel").value;
      if (cv !== "true" && cv !== "false") { err.textContent = "सही जवाब True या False चुनें"; return; }
      correct = [cv];
    } else if (t === "short" || t === "descriptive") {
      const mv = document.getElementById("q_model").value.trim();
      if (!mv) { err.textContent = "Model answer लिखें — grading के समय teacher को यही दिखेगा"; return; }
      correct = [mv];
    } else if (t === "fill_blank") {
      const v = document.getElementById("q_correct_text").value.trim();
      if (!v) { err.textContent = "Write the correct answer"; return; }
      if (!text.includes("_____")) { err.textContent = "Fill-blank question must contain _____ in the question text"; return; }
      correct = [v];
    }
    // v90 (M9/M15): explanation, marks, class-subject-chapter match, match layout
    const expl = document.getElementById("q_expl").value.trim();
    if (["mcq_single","mcq_multi","true_false","fill_blank"].includes(t) && !expl) { err.textContent = "Explanation लिखें — submit के बाद छात्र को यही दिखता है"; return; }
    const qMarks = Number(document.getElementById("q_marks").value);
    if (!Number.isFinite(qMarks) || qMarks <= 0) { err.textContent = "Marks 0 से ज़्यादा होने चाहिए"; return; }
    const qClassId = +document.getElementById("q_class").value;
    const qSubjId = document.getElementById("q_subject").value ? +document.getElementById("q_subject").value : null;
    const qChapId = document.getElementById("q_chapter").value ? +document.getElementById("q_chapter").value : null;
    const subjRow = subjects.find(x => x.id === qSubjId);
    if (subjRow && subjRow.class_id !== qClassId) { err.textContent = "Subject इस class का नहीं है — सही class/subject चुनें"; return; }
    const chapRow = chapters.find(x => x.id === qChapId);
    if (chapRow && qSubjId && chapRow.subject_id !== qSubjId) { err.textContent = "Chapter इस subject का नहीं है"; return; }
    const qRow = {
      ...(qEditId ? {} : { teacher_id: me.id }),
      class_id: +document.getElementById("q_class").value,
      subject_id: document.getElementById("q_subject").value ? +document.getElementById("q_subject").value : null,
      chapter_id: document.getElementById("q_chapter").value ? +document.getElementById("q_chapter").value : null,
      qtype: t, question_text: text, options, correct_answer: correct,
      explanation: expl || null,
      ta_match_layout: t === "mcq_single" && text.startsWith("Match the following"),
      marks: qMarks,
      difficulty: document.getElementById("q_diff").value,
      ...(qEditId ? {} : { status: "published" }), // edit par purana status bana rahe
    };
    if (qEditId) {
      const { count: usedIn } = await sb.from("test_questions").select("test_id", { count: "exact", head: true }).eq("question_id", qEditId);
      if (usedIn && !(await taConfirm(`ये question ${usedIn} test(s) में इस्तेमाल हो रहा है। बदलाव आगे के attempts पर लगेगा; पुराने results नहीं बदलेंगे।\n\nSave करें?`))) return;
    }
    const addBtn = document.getElementById("q_add");
    const res = await withBusy(addBtn, () => qEditId
      ? sb.from("questions").update(qRow).eq("id", qEditId).select("id")
      : sb.from("questions").insert(qRow).select("id"));
    const { data: savedQ, error } = res || {};
    if (error) { err.textContent = error.message; return; }
    if (!savedQ || !savedQ.length) { err.textContent = "सेव नहीं हुआ — कृपया अनुमति या नेटवर्क जाँचें"; return; }
    toast(qEditId ? "Question ठीक हो गया ✅" : "Question added ❓");
    const wasEdit = !!qEditId;
    qEditId = null;
    pickerCache.clear();
    await renderQBank(subjects, chapters);
    if (wasEdit && qEditReturnY != null) window.scrollTo({ top: qEditReturnY });
  };
}

/* ---------------- Users & enrollment (admin) ---------------- */
async function renderUsers() {
  $app.innerHTML = skeletonHTML("list");
  const usersRes = await Promise.all([
    sb.from("profiles").select("id,full_name,role,phone,father_name,mother_name,dob,admission_date,address,photo_path,roll_number,session,created_at,is_active").order("created_at", { ascending: false }),
    sb.from("enrollments").select("user_id,class_id"),
  ]);
  if (firstErr(...usersRes)) { showLoadError("👥 Users", renderUsers); return; }
  const [{ data: users }, { data: enr }] = usersRes;
  const enrOf = (uid) => (enr || []).filter(e => e.user_id === uid).map(e => e.class_id);
  const className = (id) => (myClasses.find(c => c.id === id) || {}).name || "?";
  // v101: duplicate/test account par sirf badge — delete/hide kabhi nahi
  const dupKey = (u) => String(u.full_name || "").trim().toLowerCase() + "|" + enrOf(u.id).slice().sort().join(",");
  const dupCounts = {};
  (users || []).forEach(u => { const k = dupKey(u); dupCounts[k] = (dupCounts[k] || 0) + 1; });
  const dupBadge = (u) => (dupCounts[dupKey(u)] > 1 || /test/i.test(u.full_name || ""))
    ? ` <span class="pill gold" title="Another account with the same name and class, or Test in the name — please check">⚠️ duplicate/test?</span>` : "";
  const urlMap = {};
  const photoPaths = (users || []).filter(u => u.photo_path).map(u => u.photo_path);
  if (photoPaths.length) {
    const { data: signed } = await taCached("avatar_urls:" + (() => { let h = 0; const j = photoPaths.join("|"); for (let i = 0; i < j.length; i++) h = ((h << 5) - h + j.charCodeAt(i)) | 0; return h; })(), 1800000, () => sb.storage.from("avatars").createSignedUrls(photoPaths, 3600));
    (signed || []).forEach(s => { if (s.path && s.signedUrl) urlMap[s.path] = s.signedUrl; });
  }

  $app.innerHTML = `
    <div class="card pol-sec"><h3>➕ Add a New Student Yourself</h3>
      <p>The student doesn't need to sign up — create the account yourself and give them the login details.</p>
      <label>Student's Name</label><input id="ns_name" placeholder="e.g. Rahul Kumar">
      <label>Email (student's or parent's)</label><input id="ns_email" type="email" placeholder="student@example.com">
      <label>Password (you decide — you will need to tell this to the student)</label><input id="ns_pass" type="text" placeholder="मज़बूत password रखें (कम से कम 6 अक्षर)">
      <label>Father's Name</label><input id="ns_father" placeholder="Father's name">
      <label>Mother's Name (optional)</label><input id="ns_mother" placeholder="Mother's name">
      <div class="row">
        <div><label>Date of Birth</label><input id="ns_dob" type="date"></div>
        <div><label>Admission Date</label><input id="ns_adm" type="date"></div>
      </div>
      <label>Mobile Number</label><input id="ns_phone" type="tel" placeholder="10-digit number">
      <label>Address</label><input id="ns_addr" placeholder="Village / locality, district">
      <label>Add to Class</label><select id="ns_class"><option value="">— Will add later —</option>${myClasses.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
      <div class="error" id="ns_err"></div>
      <div id="ns_done"></div>
      <button class="gold w-full" id="ns_add">Create Student</button>
      <button class="light w-full mt-sm" id="ns_cancel">Cancel</button>
    </div>
    <div class="card v45rows"><h3>👥 All Users (${(users || []).length})</h3>
    <p>Change roles and add students to classes from here.</p>
    <div class="v45-tools">
      <input type="search" id="uSearch" placeholder="🔍 नाम, फ़ोन या क्लास खोजें…">
      <select id="uRoleFilter"><option value="">सभी • All Roles</option><option value="student">छात्र • Student</option><option value="teacher">शिक्षक • Teacher</option><option value="parent">अभिभावक • Parent</option><option value="admin">एडमिन • Admin</option></select>
      <button class="light small" id="usersCsvBtn">⬇ CSV Download</button>
      <span class="muted txt-sm">दिख रहे: <b id="uCount">${(users || []).length}</b></span>
    </div>
    ${(users || []).map(u => `
      <div class="item" data-urow data-urole="${esc(u.role)}" data-usearch="${esc((u.full_name + " " + (u.phone || "") + " " + (u.roll_number || "") + " " + (u.session || "") + " " + enrOf(u.id).map(className).join(" ") + " " + roleName(u.role)).toLowerCase())}" style="align-items:flex-start">
        ${u.photo_path && urlMap[u.photo_path]
          ? `<img src="${urlMap[u.photo_path]}" alt="" class="zoomable" title="Tap to view larger" data-zoom="${urlMap[u.photo_path]}" style="width:44px; height:44px; border-radius:50%; object-fit:cover; flex:0 0 auto" loading="lazy" decoding="async">`
          : `<div class="avatar" style="width:44px; height:44px; font-size:17px">${esc(((u.full_name || "?").trim()[0] || "?").toUpperCase())}</div>`}
        <div style="flex:1; cursor:pointer" data-udetail="${u.id}" title="विवरण देखें">
          <div class="t">${esc(u.full_name)} ${u.id === me.id ? '<span class="pill gold">You</span>' : ""}${dupBadge(u)}</div>
          <div class="s">${esc(roleName(u.role))}${u.role === "student" ? " • " + (enrOf(u.id).map(className).join(", ") || "No class") : ""}
          ${u.roll_number ? `<br>Roll Number: ${esc(u.roll_number)}` : ""}${u.session ? ` • Session: ${esc(u.session)}` : ""}
          ${u.father_name ? `<br>Father: ${esc(u.father_name)}` : ""}${u.dob ? ` • Born: ${esc(u.dob)}` : ""}${u.admission_date ? `<br>Admission: ${esc(u.admission_date)}` : ""}${u.phone ? ` • 📞 ${esc(u.phone)}` : ""}</div>
          <div id="edit-${u.id}" class="hidden mt-sm">
            <label>Name</label><input id="e_name-${u.id}" value="${esc(u.full_name)}">
            <label>Father's Name</label><input id="e_father-${u.id}" value="${esc(u.father_name || "")}">
            <label>Mother's Name</label><input id="e_mother-${u.id}" value="${esc(u.mother_name || "")}">
            <div class="row">
              <div><label>Date of Birth</label><input id="e_dob-${u.id}" type="date" value="${esc(u.dob || "")}"></div>
              <div><label>Admission Date</label><input id="e_adm-${u.id}" type="date" value="${esc(u.admission_date || "")}"></div>
            </div>
            <label>Mobile</label><input id="e_phone-${u.id}" value="${esc(u.phone || "")}">
            <label>Address</label><input id="e_addr-${u.id}" value="${esc(u.address || "")}">
            <div class="row">
              <div><label>Roll Number</label><input id="e_roll-${u.id}" value="${esc(u.roll_number || "")}" placeholder="e.g. 12"></div>
              <div><label>Session</label><input id="e_session-${u.id}" value="${esc(u.session || "")}" placeholder="e.g. 2026-27"></div>
            </div>
            <label>Profile Photo</label><input id="e_photo-${u.id}" type="file" accept="image/*">
            <label>Role</label>
            <select data-role="${u.id}" ${u.id === me.id ? "disabled title=\"अपना role खुद नहीं बदल सकते\"" : ""}>
              ${["student","teacher","parent","admin"].map(r => `<option value="${r}" ${u.role === r ? "selected" : ""}>${r}</option>`).join("")}
            </select>
            <div class="row mt-sm"><button class="gold small" data-save="${u.id}">💾 Save</button><button class="light small" data-editcancel="${u.id}">Cancel</button></div>
          </div>
        </div>
        <div style="display:flex; flex-direction:column; gap:6px; align-items:flex-end">
          ${u.role === "student" ? enrOf(u.id).map(cid => `<button class="light small" data-unenroll="${u.id}:${cid}" title="Remove from class">${esc(className(cid))} ✕</button>`).join("") : ""}
          ${u.role === "student" ? `<select data-enroll="${u.id}" style="width:auto; padding:7px">
            <option value="">+ Class…</option>
            ${myClasses.filter(c => !enrOf(u.id).includes(c.id)).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}
          </select>` : ""}
          ${u.is_active === false ? `<span class="pill red">Suspended</span>` : ""}
          ${u.id !== me.id ? `<button class="light small" data-suspend="${u.id}" data-suspend-to="${u.is_active === false ? "1" : "0"}">${u.is_active === false ? "\u25b6 Resume" : "\u23f8 Suspend"}</button>` : ""}
          <button class="light small" data-edit="${u.id}">✏️ Edit</button>
          ${u.id !== me.id ? `<button class="danger small" data-deluser="${u.id}" data-delname="${esc(u.full_name)}">🗑 Delete</button>` : ""}
        </div>
      </div>`).join("")}
  </div>`;

  $app.querySelectorAll("[data-role]").forEach(sel => {
    sel.dataset.prev = sel.value;
    sel.onchange = async () => {
      const prev = sel.dataset.prev, next = sel.value;
      const revert = () => { sel.value = prev; };
      if (sel.dataset.role === me.id) { toast("अपना role खुद नहीं बदल सकते"); revert(); return; }
      const target = (users || []).find(u => u.id === sel.dataset.role);
      if (prev === "admin" && next !== "admin" && (users || []).filter(u => u.role === "admin").length <= 1) {
        toast("आख़िरी admin का role नहीं बदल सकते — पहले किसी और को admin बनाएँ", 4200); revert(); return;
      }
      if (!(await taConfirm(`${target ? target.full_name : "User"} का role "${prev}" से "${next}" करें?`))) { revert(); return; }
      const { data: upd, error } = await sb.from("profiles").update({ role: next }).eq("id", sel.dataset.role).select("id,role");
      if (error || !upd || !upd.length) { toast("Role नहीं बदला — " + (error ? friendlyErr(error) : "अनुमति जाँचें")); revert(); return; }
      sel.dataset.prev = next;
      toast("Role changed ✅"); renderUsers();
    };
  });
  $app.querySelectorAll("[data-unenroll]").forEach(b => b.onclick = async () => {
    const [uid, cid] = b.dataset.unenroll.split(":");
    if (!(await taConfirm(`Remove this student from ${className(+cid)}? Their old results, fees and attendance will stay saved.`))) return;
    const { data: del, error } = await sb.from("enrollments").delete().eq("user_id", uid).eq("class_id", +cid).select("user_id");
    if (error) return toast("Error: " + friendlyErr(error));
    if (!del || !del.length) return toast("हटाया नहीं गया — अनुमति जाँचें");
    toast("Removed from class ✅"); renderUsers();
  });
  $app.querySelectorAll("[data-enroll]").forEach(sel => sel.onchange = async () => {
    if (!sel.value) return;
    const { error } = await sb.from("enrollments").insert({ user_id: sel.dataset.enroll, class_id: +sel.value });
    if (error) return toast("Error: " + error.message);
    const { data: cls } = await sb.from("classes").select("name").eq("id", +sel.value).single();
    const nres = await notifyUsers([sel.dataset.enroll], "admission", "✅ Admission Done",
      `You have got admission in ${cls?.name || "your class"}. Now you will find Notes, Tests and Homework in this app itself. 🎓`);
    toastWithNotify("Student added to the class 🎓", nres); renderUsers();
  });
  $app.querySelectorAll("[data-deluser]").forEach(b => b.onclick = async () => {
    const targetU = (users || []).find(u => u.id === b.dataset.deluser);
    if (targetU && targetU.role === "admin" && (users || []).filter(u => u.role === "admin").length <= 1)
      return toast("आख़िरी admin को delete नहीं कर सकते — पहले किसी और को admin बनाएँ", 4500);
    const name = b.dataset.delname;
    if (!(await taConfirm(`Delete "${name}"? Their fees, results, attendance, submissions — all data will be deleted and they will no longer be able to log in.`))) return;
    if (!(await taConfirm("Are you sure? This cannot be undone."))) return;
    const { data: gone, error } = await sb.rpc("ta_delete_account", { p_user_id: b.dataset.deluser });
    if (error) return toast("Error: " + error.message);
    if (gone !== true) return toast("❌ Not deleted — please tell me");
    toast("User deleted 🗑"); renderUsers();
  });
  $app.querySelectorAll("[data-suspend]").forEach(b => b.onclick = async () => {
    const toActive = b.dataset.suspendTo === "1";
    if (b.dataset.suspend === me.id) return toast("अपना खाता खुद suspend नहीं कर सकते");
    const targetU = (users || []).find(u => u.id === b.dataset.suspend);
    if (!toActive && targetU && targetU.role === "admin" && (users || []).filter(u => u.role === "admin" && u.is_active !== false).length <= 1)
      return toast("आख़िरी सक्रिय admin को suspend नहीं कर सकते — पहले किसी और को admin बनाएँ", 4500);
    if (!toActive && !(await taConfirm("इस खाते को suspend करें? User login के बाद app नहीं खोल पाएगा, जब तक Resume न करें।"))) return;
    const { data: upd, error } = await sb.from("profiles").update({ is_active: toActive }).eq("id", b.dataset.suspend).select("id");
    if (error) return toast("Error: " + friendlyErr(error));
    if (!upd || !upd.length) return toast("बदलाव नहीं हुआ — अनुमति जाँचें");
    toast(toActive ? "Account resumed \u2705" : "Account suspended \u23f8"); renderUsers();
  });
  $app.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => {
    document.getElementById("edit-" + b.dataset.edit).classList.toggle("hidden");
  });
  $app.querySelectorAll('input[id^="e_photo-"]').forEach(i => enhanceFilePicker(i, { imageOnly: true }));
  $app.querySelectorAll("[data-save]").forEach(b => b.onclick = async () => {
    const uid = b.dataset.save;
    try {
      let photo_path;
      const file0 = document.getElementById("e_photo-" + uid).files[0];
      if (file0) {
        const file = await prepareUploadFile(file0);
        const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
        photo_path = `${uid}/${Date.now()}.${ext}`;
        const { error: ue } = await sb.storage.from("avatars").upload(photo_path, file, { upsert: true });
        if (ue) throw ue;
      }
      const upd = {
        full_name: document.getElementById("e_name-" + uid).value.trim(),
        father_name: document.getElementById("e_father-" + uid).value.trim() || null,
        mother_name: document.getElementById("e_mother-" + uid).value.trim() || null,
        dob: document.getElementById("e_dob-" + uid).value || null,
        admission_date: document.getElementById("e_adm-" + uid).value || null,
        phone: document.getElementById("e_phone-" + uid).value.trim() || null,
        address: document.getElementById("e_addr-" + uid).value.trim() || null,
        roll_number: document.getElementById("e_roll-" + uid).value.trim() || null,
        session: document.getElementById("e_session-" + uid).value.trim() || null,
      };
      if (photo_path) upd.photo_path = photo_path;
      const { data: savedU, error } = await sb.from("profiles").update(upd).eq("id", uid).select("id");
      if (error) throw error;
      if (!savedU || !savedU.length) throw new Error("सेव नहीं हुआ — कृपया अनुमति या नेटवर्क जाँचें");
      toast("Details saved ✅"); renderUsers();
    } catch (e) { toast("Error: " + e.message); }
  });
  document.getElementById("ns_add").onclick = async () => {
    const err = document.getElementById("ns_err");
    const done = document.getElementById("ns_done");
    err.textContent = ""; done.innerHTML = "";
    const name = document.getElementById("ns_name").value.trim();
    const email = document.getElementById("ns_email").value.trim();
    const pass = document.getElementById("ns_pass").value;
    const classId = document.getElementById("ns_class").value;
    if (!name || !email || !pass) { err.textContent = "कृपया नाम, ईमेल और पासवर्ड — तीनों भरें"; return; }
    if (pass.length < 6) { err.textContent = "पासवर्ड कम से कम 6 अक्षरों का रखें"; return; }
    const btn = document.getElementById("ns_add");
    btn.disabled = true; btn.textContent = "Creating…";
    try {
      // Separate throwaway client so the admin's own login session is untouched.
      const sbNew = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, storageKey: "sb-student-create" } });
      const { data, error } = await sbNew.auth.signUp({ email, password: pass, options: { data: { full_name: name } } });
      await sbNew.auth.signOut();
      if (error) throw error;
      const newId = data?.user?.id;
      if (!newId) throw new Error("Account not created — this email may already exist");
      // v99: maujooda email par Supabase obfuscated user deta hai jiske
      // identities khaali hote hain — aage badhe to purane user ka data
      // overwrite ho jata. Yahi rok do.
      if (!data.user.identities || !data.user.identities.length) {
        throw new Error("ये email पहले से registered है — नया account नहीं बना, पुराना data सुरक्षित है। छात्र को वही email से login करने को कहें या दूसरा email दें।");
      }
      let partial = "";
      if (classId) {
        const { error: e2 } = await sb.from("enrollments").insert({ user_id: newId, class_id: +classId });
        if (e2) partial = "class में जोड़ना बाकी है (" + friendlyErr(e2) + ") — Users list से जोड़ दें";
      }
      const details = {
        father_name: document.getElementById("ns_father").value.trim() || null,
        mother_name: document.getElementById("ns_mother").value.trim() || null,
        dob: document.getElementById("ns_dob").value || null,
        admission_date: document.getElementById("ns_adm").value || new Date().toISOString().slice(0, 10),
        phone: document.getElementById("ns_phone").value.trim() || null,
        address: document.getElementById("ns_addr").value.trim() || null,
      };
      const { data: savedP, error: e3 } = await sb.from("profiles").update(details).eq("id", newId).select("id");
      if (e3) partial = (partial ? partial + "; " : "") + "details save नहीं हुए (" + friendlyErr(e3) + ") — Users list में Edit से भर दें";
      else if (!savedP || !savedP.length) partial = (partial ? partial + "; " : "") + "profile row नहीं मिला — विवरण सेव नहीं हो पाए, कृपया एडमिन को सूचित करें";
      const { data: clsN } = classId ? await sb.from("classes").select("name").eq("id", +classId).single() : { data: null };
      const nres = await notifyUsers([newId], "welcome", "🎉 Welcome to Target Academy!",
        `Your account has been created${clsN?.name ? ` and you have got admission in ${clsN.name}` : ""}. Here you will find Notes, Tests, Homework and Fees — everything in one place. Best wishes for your studies! 📚`);
      // v99: password card tab tak rahe jab tak admin khud band na kare —
      // pehle 4 second me gayab ho jata tha aur password kho jata tha.
      done.innerHTML = `<div class="card card-ok" style="margin:10px 0">
        <b>✅ Student created!</b><br>Give these details to the student —<br>
        📧 Email: <b>${esc(email)}</b><br>🔑 Password: <b>${esc(pass)}</b><br>
        🔗 Link: ashutoshkumarjpg67-ai.github.io/target-academy-platform
        ${partial ? `<br><span class="txt-bad-b">⚠️ Account बन गया, पर: ${esc(partial)}</span>` : ""}
        <div class="row mt-10"><button type="button" class="light small" id="ns_copy">📋 Copy Details</button><button type="button" class="gold small" id="ns_done_btn">Done — Show List</button></div></div>`;
      document.getElementById("ns_copy").onclick = async () => {
        const txt = `Target Academy login\nEmail: ${email}\nPassword: ${pass}\nLink: https://ashutoshkumarjpg67-ai.github.io/target-academy-platform/`;
        try { await navigator.clipboard.writeText(txt); toast("📋 Details copy हो गई"); }
        catch (_) { toast("Copy नहीं हुआ — ऊपर से लिख लें", 4000); }
      };
      document.getElementById("ns_done_btn").onclick = () => renderUsers();
      toastWithNotify(partial ? "Student बना, कुछ काम बाकी है ⚠️" : "Student created 🎓", nres);
      btn.disabled = false; btn.textContent = "Create Student";
    } catch (e) {
      err.textContent = e.message;
      btn.disabled = false; btn.textContent = "Create Student";
    }
  };
  // v101: student detail modal (loaded data + fees/attendance summary)
  $app.querySelectorAll("[data-udetail]").forEach(el => el.onclick = async (ev) => {
    if (ev.target.closest("input,select,textarea,button,label")) return;
    const u = (users || []).find(x => x.id === el.dataset.udetail); if (!u) return;
    const ov = document.createElement("div");
    ov.className = "pal-overlay";
    const row = (k, v) => v ? `<div class="drow"><span class="dl">${k}</span><span class="dv">${esc(v)}</span></div>` : "";
    ov.innerHTML = `<div class="pal-sheet" role="dialog" aria-modal="true" style="max-height:86vh; overflow:auto">
      <div class="pal-head"><b>👤 ${esc(u.full_name)}${dupBadge(u)}</b></div>
      ${row("Role", roleName(u.role))}
      ${row("Class", enrOf(u.id).map(className).join(", "))}
      ${row("Phone", u.phone)}
      ${row("Father", u.father_name)}
      ${row("Mother", u.mother_name)}
      ${row("Roll Number", u.roll_number)}
      ${row("Session", u.session)}
      ${row("Date of Birth", u.dob)}
      ${row("Admission", u.admission_date)}
      ${row("Address", u.address)}
      ${row("Status", u.is_active === false ? "Suspended" : "Active")}
      <div class="drow"><span class="dl">फ़ीस बकाया</span><span class="dv" id="udFee">⏳</span></div>
      <div class="drow"><span class="dl">उपस्थिति</span><span class="dv" id="udAtt">⏳</span></div>
      <button class="light w-full mt-md" data-udclose>Close</button>
    </div>`;
    document.body.appendChild(ov);
    ov.querySelector("[data-udclose]").onclick = () => ov.remove();
    ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
    try {
      const [feeRes, attRes] = await Promise.all([
        sb.from("fee_records").select("amount,paid_amount").eq("student_id", u.id).is("deleted_at", null),
        sb.from("attendance").select("status").eq("student_id", u.id),
      ]);
      const feeEl = ov.querySelector("#udFee"), attEl = ov.querySelector("#udAtt");
      if (feeEl) feeEl.textContent = feeRes.error ? "—" : "₹" + (feeRes.data || []).reduce((sm, r) => sm + Math.max(0, +r.amount - +r.paid_amount), 0).toLocaleString("en-IN");
      if (attEl) {
        const rows = attRes.data || [];
        attEl.textContent = attRes.error || !rows.length ? "—" : Math.round(rows.filter(r => r.status === "present").length / rows.length * 100) + "% (" + rows.filter(r => r.status === "present").length + "/" + rows.length + ")";
      }
    } catch (_) {}
  });
  $app.querySelectorAll("[data-editcancel]").forEach(b => b.onclick = () => {
    document.getElementById("edit-" + b.dataset.editcancel).classList.add("hidden");
  });
  // v101: edit Save tabhi jab naam bhara ho
  $app.querySelectorAll("[data-save]").forEach(b => {
    guardForm(b, ["e_name-" + b.dataset.save], () => fv("e_name-" + b.dataset.save).length > 0);
  });
  guardForm("ns_add", ["ns_name", "ns_email", "ns_pass"], () =>
    fv("ns_name").length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fv("ns_email")) && fv("ns_pass").length >= 6);
  document.getElementById("ns_cancel").onclick = () => {
    clearFields(["ns_name", "ns_email", "ns_pass", "ns_father", "ns_mother", "ns_dob", "ns_adm", "ns_phone", "ns_addr", "ns_class"]);
    document.getElementById("ns_err").textContent = "";
  };
  const applyUFilter = () => {
    const q = (document.getElementById("uSearch")?.value || "").trim().toLowerCase();
    const rf = document.getElementById("uRoleFilter")?.value || "";
    let shown = 0;
    $app.querySelectorAll("[data-urow]").forEach(row => {
      const ok = (!rf || row.dataset.urole === rf) && (!q || (row.dataset.usearch || "").includes(q));
      row.style.display = ok ? "" : "none";
      if (ok) shown++;
    });
    const cnt = document.getElementById("uCount");
    if (cnt) cnt.textContent = shown;
  };
  document.getElementById("uSearch").oninput = applyUFilter;
  document.getElementById("uRoleFilter").onchange = applyUFilter;
  document.getElementById("usersCsvBtn").onclick = () => {
    const studs = (users || []).filter(u => u.role === "student");
    if (!studs.length) return toast("No students to download");
    // Email column dropped: profiles holds no email (it lives in Auth), so it was always blank.
    downloadCSV("students.csv", ["Name", "Class", "Phone", "Father Name", "Date of Birth", "Admission Date", "Address"],
      studs.map(u => [u.full_name, enrOf(u.id).map(className).join(", "), u.phone || "", u.father_name || "", u.dob || "", u.admission_date || "", u.address || ""]));
    toast("CSV downloaded ⬇");
  };
}

/* ---------------- Study: Notes + Materials ---------------- */
let studyClassId = null;
let matFilter = "all";
let studyQuery = "";
let studyLesson = null;
let studyTab = "notes";
let studySubjId = null;
let studyChapId = null;
const KIND_ICON = { pdf: "📕", worksheet: "📝", practice: "✍️", summary: "📋", revision: "🔁", question_bank: "❓", sample_paper: "📄", pyq: "🗂️", image: "🖼️", video_link: "🎬", doc: "📘" };

async function openStoredFile(bucket, path) {
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, 3600);
  if (error) return toast("Could not open the file: " + error.message);
  const w = window.open(data.signedUrl, "_blank", "noopener");
  if (!w) toast("Popup band hai — browser me popup allow karke dobara try karein", 4500);
}
async function uploadTo(bucket, classId, file) {
  file = await prepareUploadFile(file);
  const safe = file.name.replace(/[^\w.\-]+/g, "_");
  const path = `${classId}/${Date.now()}_${safe}`;
  const { error } = await sb.storage.from(bucket).upload(path, file);
  if (error) throw error;
  return path;
}

let studyDataCache = null; // v93: filter/tab/search par refetch nahi
async function renderStudy(force) {
  const mySeq = navSeq;
  const studyClassIds = myClasses.map(c => c.id);
  const studyClsQ = (qb) => studyClassIds.length ? qb.in("class_id", studyClassIds) : qb.eq("class_id", -1);
  let subjects, chapters, notes, materials, bms, prog;
  if (!force && studyDataCache && Date.now() - studyDataCache.t < 60000) {
    ({ subjects, chapters, notes, materials, bms, prog } = studyDataCache);
  } else {
    $app.innerHTML = skeletonHTML("list");
    // v93: subjects/chapters cache se, baaki sab EK parallel round me
    // (pehle subjects sequential tha, phir dusra round).
    const notesQ = isStaff()
      ? sb.from("notes").select("id,class_id,subject_id,chapter_id,title,description,body,file_path,status,created_at").order("created_at", { ascending: false })
      : studyClsQ(sb.from("notes").select("id,class_id,subject_id,chapter_id,title,description,body,file_path,status,created_at").eq("status", "published").order("created_at", { ascending: false }));
    const matsQ = isStaff()
      ? sb.from("materials").select("id,class_id,subject_id,chapter_id,title,description,kind,file_path,external_url,difficulty,status,created_at").order("created_at", { ascending: false })
      : studyClsQ(sb.from("materials").select("id,class_id,subject_id,chapter_id,title,description,kind,file_path,external_url,difficulty,status,created_at").eq("status", "published").order("created_at", { ascending: false }));
    const studyRes = await Promise.all([
      fetchSubjects(), fetchChapters(), notesQ, matsQ,
      sb.from("bookmarks").select("item_type,item_id").eq("user_id", me.id),
      sb.from("content_progress").select("item_type,item_id,completed,last_opened_at").eq("user_id", me.id),
    ]);
    if (mySeq !== navSeq) return;
    if (firstErr(studyRes[0], studyRes[1], studyRes[2], studyRes[3])) { showLoadError("📚 Study Material", () => renderStudy(true)); return; }
    subjects = (studyRes[0].data || []).filter(x => isStaff() || studyClassIds.includes(x.class_id));
    const subjIdSet = new Set(subjects.map(x => x.id));
    chapters = (studyRes[1].data || []).filter(c => isStaff() || subjIdSet.has(c.subject_id));
    notes = studyRes[2].data; materials = studyRes[3].data;
    bms = studyRes[4].data; prog = studyRes[5].data;
    studyDataCache = { t: Date.now(), subjects, chapters, notes, materials, bms, prog };
  }
  const subName = (id) => (subjects || []).find(s => s.id === id)?.name || "";
  const chapName = (id) => (chapters || []).find(c => c.id === id)?.name || "";
  const clsName = (id) => (myClasses.find(c => c.id === id) || {}).name || "";
  const isBm = (type, id) => (bms || []).some(b => b.item_type === type && b.item_id === id);
  const isDone = (type, id) => (prog || []).some(p => p.item_type === type && p.item_id === id && p.completed);
  // v93 optimistic: tap turant dikhe, server write background me;
  // fail ho to fresh data ke saath wapas sahi haal.
  const toggleBm = (type, id) => {
    const had = isBm(type, id);
    if (studyDataCache) studyDataCache.bms = had
      ? (studyDataCache.bms || []).filter(x => !(x.item_type === type && x.item_id === id))
      : [...(studyDataCache.bms || []), { item_type: type, item_id: id }];
    renderStudy();
    const write = had
      ? sb.from("bookmarks").delete().eq("user_id", me.id).eq("item_type", type).eq("item_id", id)
      : sb.from("bookmarks").insert({ user_id: me.id, item_type: type, item_id: id });
    Promise.resolve(write).then(({ error }) => { if (error) { toast("Bookmark save nahi hua — dobara try karein"); renderStudy(true); } }).catch(() => renderStudy(true));
  };
  const setDone = (type, id, val) => {
    if (studyDataCache) {
      const rest = (studyDataCache.prog || []).filter(p => !(p.item_type === type && p.item_id === id));
      studyDataCache.prog = [...rest, { item_type: type, item_id: id, completed: val, last_opened_at: new Date().toISOString() }];
    }
    renderStudy();
    sb.from("content_progress").upsert(
      { user_id: me.id, item_type: type, item_id: id, completed: val, last_opened_at: new Date().toISOString() },
      { onConflict: "user_id,item_type,item_id" })
      .then(({ error }) => { if (error) { toast("Save nahi hua — dobara try karein"); renderStudy(true); } })
      .catch(() => renderStudy(true));
  };
  if (studyClassId && !myClasses.some(c => c.id === studyClassId)) studyClassId = null;
  const inClass = (x) => !studyClassId || x.class_id === studyClassId;
  const ytIdOf = (u = "") => (String(u).match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/) || [])[1] || null;
  const qLow = studyQuery.trim().toLowerCase();
  const matchQ = (x) => !qLow || (x.title || "").toLowerCase().includes(qLow) || subName(x.subject_id).toLowerCase().includes(qLow);
  const myNotes = (notes || []).filter(inClass).filter(matchQ);
  const myMats = (materials || []).filter(inClass).filter(matchQ);

  // ---- Lesson view (video material, EduPlus-style) ----
  if (studyLesson) {
    const lm = (materials || []).find(m => m.id === studyLesson);
    if (!lm) { studyLesson = null; }
    else {
      const yt = ytIdOf(lm.external_url);
      const relNote = (notes || []).find(n => n.chapter_id && lm.chapter_id && n.chapter_id === lm.chapter_id && n.class_id === lm.class_id && n.body);
      $app.innerHTML = `
        <button class="light small" id="lessonBack">← Back to all Material</button>
        <div class="card" style="margin-top:12px; padding:0; overflow:hidden">
          ${yt ? `<div class="lesson-video"><iframe src="https://www.youtube-nocookie.com/embed/${yt}" title="${esc(lm.title)}" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`
               : `<div style="padding:26px 18px; text-align:center"><div style="font-size:44px">🎬</div><p class="muted">This video will open outside</p></div>`}
          <div style="padding:16px">
            <h3 style="border:0; padding-left:0; margin-top:0">🎬 ${esc(lm.title)}</h3>
            <p class="muted">${esc(clsName(lm.class_id))} • ${esc(subName(lm.subject_id))}${lm.chapter_id ? " • " + esc(chapName(lm.chapter_id)) : ""}</p>
            ${lm.description ? `<p>${esc(lm.description)}</p>` : ""}
            <div class="row mt-10">
              ${lm.external_url ? `<button class="gold" id="lessonExt">Open on YouTube ↗</button>` : ""}
              ${!isStaff() ? `<button class="light" id="lessonDone">${isDone("material", lm.id) ? "✓ Read" : "Mark as Read"}</button>` : ""}
            </div>
          </div>
        </div>
        ${relNote ? `<div class="card"><h3>📝 Key Points — Linked Note</h3>
          <div style="font-weight:800">${esc(relNote.title)}</div>
          <div class="note-body" id="lessonNoteBody"></div></div>` : ""}`;
      document.getElementById("lessonBack").onclick = () => { studyLesson = null; renderStudy(); };
      const le = document.getElementById("lessonExt");
      if (le) le.onclick = () => openSafeLink(lm.external_url);
      const ld = document.getElementById("lessonDone");
      if (ld) ld.onclick = () => setDone("material", lm.id, !isDone("material", lm.id));
      const nb = document.getElementById("lessonNoteBody");
      if (nb && relNote) nb.textContent = relNote.body || "";
      return;
    }
  }
  // ---- Student Study (Phase 1 redesign — design photo 4) ----
  if (!isStaff()) {
    // v100: filter sirf tab reset karo jab subject/chapter asal me
    // maujood hi na ho. Content na hona reset ki wajah NAHI hai — Home
    // se Biology card dabane par filter Biology hi rehna chahiye, chahe
    // uske notes abhi khaali hon (pehle yahi reset "सभी" kar deta tha).
    const selSubj = studySubjId ? (subjects || []).find(s => s.id === studySubjId) : null;
    if (studySubjId && (!selSubj || (studyClassId && selSubj.class_id !== studyClassId))) { studySubjId = null; studyChapId = null; }
    if (studyChapId && !(chapters || []).some(c => c.id === studyChapId && (!studySubjId || c.subject_id === studySubjId))) studyChapId = null;
    const inSubj = (x) => !studySubjId || x.subject_id === studySubjId;
    const inChap = (x) => !studyChapId || x.chapter_id === studyChapId;
    const fNotes = myNotes.filter(inSubj).filter(inChap);
    const fMats = myMats.filter(inSubj).filter(inChap);
    const tabList = studyTab === "notes" ? fNotes.map(x => ({ ...x, _t: "note" }))
      : studyTab === "pdf" ? [...fNotes.filter(n => n.file_path).map(x => ({ ...x, _t: "note" })), ...fMats.filter(m => m.file_path).map(x => ({ ...x, _t: "material" }))]
      : studyTab === "videos" ? fMats.filter(m => m.kind === "video_link" || m.external_url).map(x => ({ ...x, _t: "material" }))
      : studyTab === "more" ? fMats.filter(m => !["worksheet","video_link"].includes(m.kind)).map(x => ({ ...x, _t: "material" }))
      : fMats.filter(m => m.kind === "worksheet").map(x => ({ ...x, _t: "material" }));
    const kindMeta = (x) => {
      if (x._t === "note") return x.file_path ? ["📕", "#fdecea", "PDF"] : ["📗", "#e2f4ec", "Notes"];
      return ({ pdf: ["📕", "#fdecea", "PDF"], doc: ["📘", "#e8f1fe", "Document"], worksheet: ["📝", "#efe7fd", "Worksheet"], video_link: ["🎬", "#fdecea", "Video"], image: ["🖼️", "#e8f1fe", "Image"], practice: ["✍️", "#fdf3d7", "Practice"], summary: ["📋", "#e2f4ec", "Summary"], revision: ["🔁", "#e2f4ec", "Revision"], question_bank: ["❓", "#fdf3d7", "Question Bank"], sample_paper: ["📄", "#e8f1fe", "Sample Paper"], pyq: ["🗂️", "#efe7fd", "PYQ"] })[x.kind] || ["📄", "#eef2fa", "Material"];
    };
    const rowHTML = (x, inRecent = false) => {
      const [ic, bg, kl] = kindMeta(x);
      const dt = x.created_at ? new Date(x.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric" }).replace(/\//g, "-") : "";
      return `<div class="sitem">
        <div class="sicon" style="background:${bg}">${ic}</div>
        <div class="stx" data-openrow="${x._t}:${x.id}">
          <div class="st-t">${esc(x.title)}</div>
          <div class="st-s">${kl}${dt ? " • " + dt : ""}${x.chapter_id ? " • अध्याय: " + esc(chapName(x.chapter_id)) : ""}${x.subject_id ? " • " + esc(subName(x.subject_id)) : ""}</div>
        </div>
        <div class="sacts">
          <button class="sact" data-bm="${x._t}:${x.id}" title="Bookmark">${isBm(x._t, x.id) ? "★" : "☆"}</button>
          ${x.file_path ? `<button class="sact" data-open="${x._t}:${x.id}" title="Open / Download">⬇</button>` : ""}
          ${!isDone(x._t, x.id) ? `<button class="sact" data-done="${x._t}:${x.id}" title="Marked as Read">✓</button>` : `<span class="sact isdone" title="Marked as Read">✓</span>`}
        </div>
        ${x._t === "note" && x.body && !inRecent ? `<div class="note-body sbody hidden" id="sbody-${x.id}"></div>` : ""}
      </div>`;
    };
    const recentProg = (prog || []).filter(p => p.last_opened_at).sort((a, b) => new Date(b.last_opened_at) - new Date(a.last_opened_at)).slice(0, 3);
    const recentItems = recentProg.map(p => { const src = p.item_type === "note" ? (notes || []).find(n => n.id === p.item_id) : (materials || []).find(m => m.id === p.item_id); return src ? { ...src, _t: p.item_type } : null; }).filter(Boolean).filter(inSubj);
    // v100: dropdown me class ke SAARE subjects (sirf content wale nahi) —
    // warna Biology jaisa khaali subject chuna hi nahi ja sakta tha.
    const subjOpts = (subjects || []).filter(s => !studyClassId || s.class_id === studyClassId);
    const chapOpts = studySubjId ? (chapters || []).filter(c => c.subject_id === studySubjId) : [];
    const tabNoun = { notes: "notes", pdf: "PDF", worksheet: "worksheet", videos: "videos", more: "material" }[studyTab] || "material";
    const emptyMsg = studySubjId
      ? `${esc(subName(studySubjId))} में अभी ${tabNoun} नहीं हैं — जल्द आएँगे।`
      : studyTab === "worksheet" ? "अभी कोई वर्कशीट नहीं है — जल्द आएगी।" : "इस श्रेणी में अभी कुछ नहीं है — जल्द आएगा।";
    const progressHTML = subjOpts.map(s => {
          const si = [...(notes || []).filter(n => n.subject_id === s.id && inClass(n)).map(n => ({ ...n, type: "note" })), ...(materials || []).filter(m => m.subject_id === s.id && inClass(m)).map(m => ({ ...m, type: "material" }))];
          if (!si.length) return "";
          const sd = si.filter(x => isDone(x.type, x.id)).length;
          const p = Math.round((sd / si.length) * 100);
          const st = subjStyle(s.name);
          return `<div class="subj mb-8"><div class="sic" style="background:${st.c}">${st.i}</div><div class="flex-1"><div class="st">${esc(s.name)}</div><div class="ss">${sd}/${si.length} पढ़ा</div><div class="bar"><div style="width:${p}%; background:${st.c}"></div></div></div><div class="sp">${p}%</div></div>`;
        }).join("");
    $app.innerHTML = `
      <div class="searchbar"><span>🔍</span><input id="studyQ" placeholder="नोट्स, PDF, विषय खोजें…" value="${esc(studyQuery)}"><button class="small gold" id="studyGo">Search</button></div>
      <div class="seg-tabs">
        ${[["notes", "Notes"], ["pdf", "PDF"], ["worksheet", "Worksheets"], ["videos", "Videos"], ["more", "More"]].map(([k, l]) => `<button class="${studyTab === k ? "on" : ""}" data-stab="${k}">${l}</button>`).join("")}
      </div>
      <div class="filter-row">
        <select id="fCls" aria-label="कक्षा"><option value="">कक्षा: सभी</option>${myClasses.map(c => `<option value="${c.id}" ${c.id === studyClassId ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
        <select id="fSubj" aria-label="विषय"><option value="">विषय: सभी</option>${subjOpts.map(s => `<option value="${s.id}" ${s.id === studySubjId ? "selected" : ""}>${esc(subjLabel(s))}</option>`).join("")}</select>
        <select id="fChap" aria-label="अध्याय" ${studySubjId ? "" : "disabled"}><option value="">${studySubjId ? "अध्याय: सभी" : "अध्याय: पहले विषय चुनें"}</option>${chapOpts.map(c => `<option value="${c.id}" ${c.id === studyChapId ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
      </div>
      ${recentItems.length && !qLow && studyTab === "notes" ? `<div class="card"><h3>🕘 Recently Viewed</h3>${recentItems.map(x => rowHTML(x, true)).join("")}</div>` : ""}
      <div class="card"><h3>${{notes:"📗 Notes",pdf:"📕 PDF",worksheet:"📝 Worksheets",videos:"🎬 Videos",more:"📚 More Material"}[studyTab] || "📚 Material"} (${tabList.length})</h3>
        ${tabList.map(x => rowHTML(x)).join("") || `<p class="muted m-0">${emptyMsg}</p>`}
      </div>
      <div class="card"><h3>📊 My Subject Progress</h3>
        ${progressHTML || `<p class="muted m-0">${studySubjId ? `${esc(subName(studySubjId))} में अभी notes/material नहीं हैं — आते ही प्रगति यहाँ दिखेगी।` : "अभी notes/material नहीं हैं — आते ही प्रगति यहाँ दिखेगी।"}</p>`}
      </div>`;
    document.getElementById("fCls").onchange = (e) => { studyClassId = e.target.value ? +e.target.value : null; studySubjId = null; studyChapId = null; renderStudy(); };
    document.getElementById("fSubj").onchange = (e) => { studySubjId = e.target.value ? +e.target.value : null; studyChapId = null; renderStudy(); };
    document.getElementById("fChap").onchange = (e) => { studyChapId = e.target.value ? +e.target.value : null; renderStudy(); };
    $app.querySelectorAll("[data-stab]").forEach(b => b.onclick = () => { studyTab = b.dataset.stab; renderStudy(); });
    const sq2 = document.getElementById("studyQ");
    const applyQ2 = () => { studyQuery = (sq2?.value || "").trim(); renderStudy(); };
    document.getElementById("studyGo")?.addEventListener("click", applyQ2);
    sq2?.addEventListener("keydown", (e) => { if (e.key === "Enter") applyQ2(); });
    $app.querySelectorAll("[data-openrow]").forEach(el => el.onclick = () => {
      const [type, id] = el.dataset.openrow.split(":");
      const src = type === "note" ? (notes || []).find(n => n.id === +id) : (materials || []).find(m => m.id === +id);
      if (!src) return;
      if (type === "material" && (src.kind === "video_link" || ytIdOf(src.external_url))) { studyLesson = src.id; renderStudy(); return; }
      // v100: khulne par note ke TOP (title + Close button) par scroll
      // karo — pehle poori body par "nearest" scroll top ko paar kar
      // jata tha aur Close button upar chhup jata tha.
      if (src.body) { const b = document.getElementById("sbody-" + id); if (b) { const show = b.classList.contains("hidden"); b.classList.toggle("hidden", !show); b.innerHTML = ""; if (show) { const cb = document.createElement("button"); cb.type = "button"; cb.className = "light small sbody-close"; cb.textContent = "✕ Close"; cb.onclick = (ev) => { ev.stopPropagation(); b.classList.add("hidden"); b.innerHTML = ""; }; const tx = document.createElement("div"); tx.textContent = src.body; b.append(cb, tx); (el.closest(".sitem") || b).scrollIntoView({ behavior: "smooth", block: "start" }); } } return; }
      if (src.file_path) { openStoredFile(type === "note" ? "notes-files" : "materials", src.file_path); return; }
      if (src.external_url) openSafeLink(src.external_url);
    });
    $app.querySelectorAll("[data-open]").forEach(b => b.onclick = () => {
      const [type, id] = b.dataset.open.split(":");
      const src = type === "note" ? (notes || []).find(n => n.id === +id) : (materials || []).find(m => m.id === +id);
      if (src?.file_path) openStoredFile(type === "note" ? "notes-files" : "materials", src.file_path);
    });
    $app.querySelectorAll("[data-bm]").forEach(b => b.onclick = () => { const [type, id] = b.dataset.bm.split(":"); toggleBm(type, +id); });
    $app.querySelectorAll("[data-done]").forEach(b => b.onclick = () => { const [type, id] = b.dataset.done.split(":"); setDone(type, +id, true); });
    return;
  }

  const dispMats = matFilter === "pdfs" ? myMats.filter(m => m.file_path)
    : matFilter === "videos" ? myMats.filter(m => m.external_url || m.kind === "video_link")
    : myMats;
  const mySubjs = (subjects || []).filter(s => !studyClassId || s.class_id === studyClassId);

  const itemCard = (x, type) => `
    <div class="item">
      <div>
        <div class="t">${type === "material" ? (KIND_ICON[x.kind] || "📄") + " " : "📗 "}${esc(x.title)}</div>
        <div class="s">${esc(clsName(x.class_id))} • ${esc(subName(x.subject_id))}${x.chapter_id ? " • " + esc(chapName(x.chapter_id)) : ""}${x.difficulty ? " • " + esc(x.difficulty) : ""}${x.description ? "<br>" + esc(x.description) : ""}</div>
        ${type === "note" && x.body ? `<div class="note-body" id="body-${x.id}"></div>` : ""}
      </div>
      <div style="display:flex; flex-direction:column; gap:6px; align-items:flex-end">
        ${isStaff() ? `<span class="pill ${x.status === "published" ? "green" : ""}">${esc(x.status)}</span>` : ""}
        <div class="row" style="flex-wrap:nowrap">
          <button class="light small" data-bm="${type}:${x.id}">${isBm(type, x.id) ? "★" : "☆"}</button>
          ${type === "note" && x.body ? `<button class="small" data-body="${x.id}">Read</button>` : ""}
          ${x.file_path ? `<button class="small" data-open="${type}:${x.id}">Open</button>` : ""}
          ${x.external_url ? (type === "material" && (x.kind === "video_link" || ytIdOf(x.external_url)) ? `<button class="small" data-lesson="${x.id}">▶ Lesson</button>` : `<button class="small" data-ext="${x.id}">Open</button>`) : ""}
        </div>
        ${isStaff() ? `<div class="row" style="flex-wrap:nowrap">
          <button class="light small" data-sedit="${type}:${x.id}">✏️ Edit</button>
          <button class="light small" data-spub="${type}:${x.id}:${x.status}">${x.status === "published" ? "Unpublish" : "Publish"}</button>
        </div>` : ""}
        ${!isStaff() ? `<button class="light small" data-done="${type}:${x.id}">${isDone(type, x.id) ? "✓ Read" : "Mark as Read"}</button>` : ""}
      </div>
    </div>`;

  $app.innerHTML = `
    <div class="card"><h3>🎓 Choose a Class</h3>
      <div class="row">
        <button class="${!studyClassId ? "" : "light"}" data-cls="">All Classes</button>
        ${myClasses.map(c => `<button class="${c.id === studyClassId ? "" : "light"}" data-cls="${c.id}">${esc(c.name)}</button>`).join("")}
      </div>
      <p class="muted" style="margin-bottom:0">Notes and Material are shown separately for each class.</p>
    </div>
    <div class="card"><h3>📚 Subjects</h3>
      <div class="subj-grid">${mySubjs.map(s => {
        const st = subjStyle(s.name);
        return `<div class="subj"><div class="sic" style="background:${st.c}">${st.i}</div>
          <div class="flex-1"><div class="st">${esc(subjDisplay(s))}</div>
          <div class="ss">${esc(clsName(s.class_id))} • ${plural((chapters || []).filter(c => c.subject_id === s.id).length, "Chapter", "Chapters")} • ${plural(myNotes.filter(n => n.subject_id === s.id).length + myMats.filter(m => m.subject_id === s.id).length, "item", "items")}</div></div></div>`;
      }).join("") || `<p class="muted">This class has no subjects yet.</p>`}</div>
    </div>
    ${isStaff() ? `
    <div class="card"><h3>➕ Add Note / Material</h3>
      <label>Type</label>
      <select id="n_kind"><option value="note">📗 Note (written / PDF)</option><option value="material">📕 Study Material (file / link)</option></select>
      <label>Title</label><input id="n_title" placeholder="e.g. Photosynthesis — Summary">
      <label>Class</label><select id="n_class">${myClasses.map(c => `<option value="${c.id}" ${c.id === studyClassId ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
      <label>Subject</label><select id="n_subject"><option value="">— None —</option></select>
      <label>Chapter</label><select id="n_chapter" disabled><option value="">— पहले विषय चुनें —</option></select>
      <div id="matKindWrap" class="hidden"><label>Material Type</label>
        <select id="n_matkind">${Object.keys(KIND_ICON).map(k => `<option value="${k}">${k}</option>`).join("")}</select></div>
      <label>Note text (only for a Note, may be left blank)</label><textarea id="n_body" placeholder="Write the note here…"></textarea>
      <label>File (PDF / image / doc) — or a link below</label><input id="n_file" type="file">
      <label>External link (video etc.)</label><input id="n_url" placeholder="https://…">
      <label>Status</label><select id="n_status"><option value="published">Published (visible to students)</option><option value="draft">Draft (staff only)</option></select>
      <div class="error" id="n_err"></div>
      <button class="gold w-full" id="n_add">Add</button>
      <button class="light w-full mt-sm" id="n_cancel">Cancel</button>
    </div>` : ""}
    <div class="searchbar"><span>🔍</span><input id="studyQ" placeholder="Search by title or subject…" value="${esc(studyQuery)}"><button class="small gold" id="studyGo">Search</button></div>
    ${qLow ? `<div class="card" style="padding:12px 16px"><b>🔍 “${esc(studyQuery)}”</b> <span class="muted">— ${myNotes.length + myMats.length} results in total</span><button class="link" id="studyClear" style="float:right">✖ Clear search</button></div>` : ""}
    <div class="mtabs">
      ${[["all", "All"], ["notes", "📗 Notes"], ["pdfs", "📕 PDFs / Files"], ["videos", "🎬 Videos"]].map(([k, l]) =>
        `<button class="chip ${matFilter === k ? "on" : ""}" data-mf="${k}">${l}</button>`).join("")}
    </div>
    ${matFilter === "all" || matFilter === "notes" ? `
    <div class="card"><h3>📗 Notes (${myNotes.length})</h3>
      ${myNotes.map(n => itemCard(n, "note")).join("") || "<p>Notes for this class are coming soon.</p>"}</div>` : ""}
    ${matFilter !== "notes" ? `
    <div class="card"><h3>📚 Study Material (${dispMats.length})</h3>
      ${dispMats.map(m => itemCard(m, "material")).join("") || "<p>Material for this class is coming soon.</p>"}</div>` : ""}`;

  const noteById = (id) => (notes || []).find(n => n.id === id);
  const matById = (id) => (materials || []).find(m => m.id === id);
  $app.querySelectorAll("[data-cls]").forEach(b => b.onclick = () => { studyClassId = b.dataset.cls ? +b.dataset.cls : null; studyLesson = null; renderStudy(); });
  $app.querySelectorAll("[data-mf]").forEach(b => b.onclick = () => { matFilter = b.dataset.mf; studyLesson = null; renderStudy(); });
  const sq = document.getElementById("studyQ");
  const applyQ = () => { studyQuery = (sq?.value || "").trim(); renderStudy(); };
  document.getElementById("studyGo")?.addEventListener("click", applyQ);
  sq?.addEventListener("keydown", (e) => { if (e.key === "Enter") applyQ(); });
  document.getElementById("studyClear")?.addEventListener("click", () => { studyQuery = ""; renderStudy(); });
  $app.querySelectorAll("[data-lesson]").forEach(b => b.onclick = () => { studyLesson = +b.dataset.lesson; renderStudy(); });
  $app.querySelectorAll("[data-open]").forEach(b => b.onclick = () => {
    const [type, id] = b.dataset.open.split(":");
    if (type === "note") openStoredFile("notes-files", noteById(+id).file_path);
    else openStoredFile("materials", matById(+id).file_path);
  });
  $app.querySelectorAll("[data-ext]").forEach(b => b.onclick = () => openSafeLink(matById(+b.dataset.ext)?.external_url));
  $app.querySelectorAll("[data-spub]").forEach(b => b.onclick = async () => {
    const [type, id, st] = b.dataset.spub.split(":");
    const { error } = await sb.from(type === "note" ? "notes" : "materials").update({ status: st === "published" ? "draft" : "published" }).eq("id", +id);
    if (error) return toast("Error: " + error.message);
    toast(st === "published" ? "Unpublished — अब सिर्फ़ staff को दिखेगा" : "Published ✅"); renderStudy(true);
  });
  $app.querySelectorAll("[data-sedit]").forEach(b => b.onclick = async () => {
    const [type, id] = b.dataset.sedit.split(":");
    const src = type === "note" ? noteById(+id) : matById(+id); if (!src) return;
    const title = await taPrompt("Title", src.title || ""); if (title === null) return;
    if (!title.trim()) return toast("Title खाली नहीं हो सकता");
    const patch = { title: title.trim() };
    if (type === "note") {
      const body = await taPrompt("Note text", src.body || ""); if (body === null) return;
      patch.body = body.trim() || null;
    } else {
      const desc = await taPrompt("Description", src.description || ""); if (desc === null) return;
      patch.description = desc.trim() || null;
      const url = await taPrompt("External link (खाली = कोई link नहीं)", src.external_url || ""); if (url === null) return;
      if (url.trim() && !safeLink(url.trim())) return toast("Link https:// से शुरू होना चाहिए");
      patch.external_url = safeLink(url.trim()) || null;
    }
    const { error } = await sb.from(type === "note" ? "notes" : "materials").update(patch).eq("id", +id);
    if (error) return toast("Error: " + error.message);
    toast("Saved ✅"); renderStudy(true);
  });
  $app.querySelectorAll("[data-body]").forEach(b => b.onclick = () => {
    const el = document.getElementById("body-" + b.dataset.body);
    el.textContent = el.textContent ? "" : (noteById(+b.dataset.body).body || "");
  });
  $app.querySelectorAll("[data-bm]").forEach(b => b.onclick = () => { const [type, id] = b.dataset.bm.split(":"); toggleBm(type, +id); });
  $app.querySelectorAll("[data-done]").forEach(b => b.onclick = () => { const [type, id] = b.dataset.done.split(":"); setDone(type, +id, !isDone(type, +id)); });

  if (isStaff()) {
    const kindSel = document.getElementById("n_kind");
    enhanceFilePicker(document.getElementById("n_file"));
    kindSel.onchange = () => document.getElementById("matKindWrap").classList.toggle("hidden", kindSel.value !== "material");
    // v101: class -> subject -> chapter cascade + form guard/cancel
    const nClassSel = document.getElementById("n_class"), nSubjSel = document.getElementById("n_subject"), nChapSel = document.getElementById("n_chapter");
    const syncNCascade = () => {
      fillSubjectSelect(nSubjSel, subjects, nClassSel.value, "— None —");
      fillChapterSelect(nChapSel, chapters, nSubjSel.value, "— None —");
    };
    nClassSel.onchange = syncNCascade;
    nSubjSel.onchange = () => fillChapterSelect(nChapSel, chapters, nSubjSel.value, "— None —");
    syncNCascade();
    guardForm("n_add", ["n_title", "n_class"], () => fv("n_title").length > 0 && !!fv("n_class"));
    document.getElementById("n_cancel").onclick = () => {
      clearFields(["n_title", "n_body", "n_url", "n_file", "n_kind", "n_status"]);
      document.getElementById("matKindWrap").classList.add("hidden");
      syncNCascade();
      document.getElementById("n_err").textContent = "";
    };
    document.getElementById("n_add").onclick = async () => {
      const err = document.getElementById("n_err"); err.textContent = "";
      const kind = kindSel.value;
      const title = document.getElementById("n_title").value.trim();
      const class_id = +document.getElementById("n_class").value;
      const subject_id = document.getElementById("n_subject").value ? +document.getElementById("n_subject").value : null;
      const chapter_id = document.getElementById("n_chapter").value ? +document.getElementById("n_chapter").value : null;
      const status = document.getElementById("n_status").value;
      const file = document.getElementById("n_file").files[0];
      if (!title) { err.textContent = "Enter a title"; return; }
      try {
        if (kind === "note" && document.getElementById("n_url").value.trim()) { err.textContent = "External link के लिए Type में 'Study Material' चुनें — Note में link save नहीं होता"; return; }
        if (kind === "note") {
          let file_path = null;
          if (file) file_path = await uploadTo("notes-files", class_id, file);
          const { error } = await sb.from("notes").insert({
            teacher_id: me.id, class_id, subject_id, chapter_id, title,
            body: document.getElementById("n_body").value.trim() || null, file_path, status });
          if (error) throw error;
        } else {
          let file_path = null;
          if (file) file_path = await uploadTo("materials", class_id, file);
          const rawUrl = document.getElementById("n_url").value.trim();
          if (rawUrl && !safeLink(rawUrl)) throw new Error("Link https:// से शुरू होना चाहिए");
          const { error } = await sb.from("materials").insert({
            teacher_id: me.id, class_id, subject_id, chapter_id, title,
            kind: document.getElementById("n_matkind").value, file_path,
            external_url: safeLink(rawUrl) || null, status });
          if (error) throw error;
        }
        toast("Added ✅"); renderStudy(true);
      } catch (e) { err.textContent = e.message; }
    };
  }
}

/* ---------------- Fees (student / parent section) ---------------- */
let feesTab = "monthly"; // v44: student fees tabs (monthly | history)
async function renderFeesStudent() {
  $app.innerHTML = skeletonHTML("list");
  let feeQ = sb.from("fee_records").select(profile.role === "parent"
    ? "id,student_id,class_id,amount,paid_amount,fee_type,period,due_date,status,updated_at"
    : "id,amount,paid_amount,fee_type,period,due_date,status,updated_at").order("created_at", { ascending: false }).is("deleted_at", null);
  // Phase 2: students fetch only their own rows (RLS already did this; the
  // explicit filter is defence-in-depth). Parents keep the unfiltered query
  // because RLS returns their linked children's rows, which .eq(student_id,
  // me.id) would wrongly empty.
  if (profile.role !== "parent") feeQ = feeQ.eq("student_id", me.id);
  const { data: records, error: feeStudErr } = await feeQ;
  if (feeStudErr) { showLoadError("💰 Fees", renderFeesStudent); return; }
  const recs = records || [];
  const clsName = (id) => (myClasses.find(c => c.id === id) || {}).name || "Class";
  // v99: bakaaya record-wise positive balances ka yog — ek mahine ka
  // zyada jama doosre mahine ka bakaaya nahi chhipayega; credit alag.
  const totalDue = recs.reduce((s, r) => s + Math.max(0, +r.amount - +r.paid_amount), 0);
  const totalCredit = recs.reduce((s, r) => s + Math.max(0, +r.paid_amount - +r.amount), 0);
  const totalPaid = recs.reduce((s, r) => s + +r.paid_amount, 0);
  const recById = Object.fromEntries(recs.map(r => [r.id, r]));
  // v93: ledger + bachchon ke naam EK saath (pehle sequential rounds)
  const kidIds = profile.role === "parent" ? [...new Set(recs.map(r => r.student_id))] : [];
  const [ledgerRes, kidsRes] = await Promise.all([
    recs.length ? sb.from("fee_payments").select("id,fee_record_id,amount,received_by,note,created_at").in("fee_record_id", recs.map(r => r.id)).order("created_at", { ascending: true }) : Promise.resolve({ data: [] }),
    kidIds.length ? sb.from("profiles").select("id,full_name").in("id", kidIds) : Promise.resolve({ data: [] }),
  ]);
  const ledger = ledgerRes.data;
  const ledgerErr = ledgerRes.error || null;
  const kids = kidsRes.data;
  const nameOf = (id) => (kids || []).find(k => k.id === id)?.full_name || "Student";
  const ledgerPays = ledger || [];
  const recvIds2 = [...new Set(ledgerPays.map(p => p.received_by).filter(Boolean))];
  const { data: recv2 } = recvIds2.length ? await sb.from("profiles").select("id,full_name").in("id", recvIds2) : { data: [] };
  const recvName2 = (id) => (recv2 || []).find(s => s.id === id)?.full_name || "Target Academy";
  const ledgerDate2 = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const ledgerSum = ledgerPays.reduce((s, p) => s + +p.amount, 0);
  const ledgerCard = `
      <div class="card"><h3 class="mt-0">🧾 Payment Ledger</h3>
        <p class="muted mt-0 mb-8">हर भुगतान की प्रविष्टि — सबसे पुरानी पहले। Ledger total ₹${ledgerSum.toLocaleString("en-IN")} • Record paid total ₹${totalPaid.toLocaleString("en-IN")}${ledgerPays.length ? (Math.abs(ledgerSum - totalPaid) < 0.01 ? " ✅" : " ⚠️ totals differ — please tell the academy") : ""}</p>
        ${ledgerErr ? `<p style="color:var(--bad); font-weight:700; margin:0">⚠️ भुगतान रजिस्टर load नहीं हो पाया — ये "कोई भुगतान नहीं" नहीं है। Internet जाँचकर दोबारा खोलें।</p>` : ledgerPays.map(p => { const r = recById[p.fee_record_id] || {}; return `<div class="item"><div style="display:flex; gap:10px; align-items:center">
          <div class="nicon t-green">🧾</div>
          <div><div class="t" style="font-size:14.5px">₹${(+p.amount).toLocaleString("en-IN")}</div>
          <div class="s">${esc(r.fee_type || "")} • ${esc(r.period || "")}${profile.role === "parent" ? ` • ${esc(nameOf(r.student_id))}` : ""} • ${ledgerDate2(p.created_at)}${p.note ? ` • ${esc(p.note)}` : ""} • Received by: ${esc(recvName2(p.received_by))}</div></div></div></div>`; }).join("") || `<p class="muted m-0">अभी कोई भुगतान दर्ज नहीं है।</p>`}
      </div>`;

  // Student view — monthly fees screen (photo 8)
  if (profile.role !== "parent") {
    const HN = ["जनवरी", "फरवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"];
    const EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const TYPE_HI = { monthly: "मासिक फ़ीस", yearly: "वार्षिक फ़ीस", admission: "प्रवेश फ़ीस", exam: "परीक्षा फ़ीस", other: "अन्य फ़ीस" };
    const pIdx = (r) => { const m = /^([A-Za-z]{3}) (\d{4})$/.exec((r.period || "").trim()); if (!m) return null; const i = EN.indexOf(m[1]); return i < 0 ? null : (+m[2]) * 12 + i; };
    const nowD = new Date(); const curIdx = nowD.getFullYear() * 12 + nowD.getMonth();
    const pillOf = (r) => {
      const amt = +r.amount, paid = +r.paid_amount;
      if (paid >= amt) return ["Paid • जमा", "green"];
      if (paid > 0) return ["Partial • आंशिक", "gold"];
      const pi = pIdx(r);
      if (pi !== null && pi > curIdx) return ["Upcoming • आगामी", "grey"];
      return ["Pending • बाकी", "red"];
    };
    const periodHi = (r) => { const pi = pIdx(r); return pi === null ? esc(r.period) : HN[pi % 12] + " " + Math.floor(pi / 12); };
    const nextDue = recs.filter(r => +r.amount - +r.paid_amount > 0 && r.due_date).sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))[0];
    const monthly = recs.filter(r => r.fee_type === "monthly").sort((a, b) => (pIdx(b) ?? -1) - (pIdx(a) ?? -1));
    const others = recs.filter(r => r.fee_type !== "monthly");
    const history = recs.filter(r => +r.paid_amount > 0).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
    const grandStud = recs.reduce((s, r) => s + (+r.amount || 0), 0);
    const paidCapped = recs.reduce((s, r) => s + Math.min(+r.paid_amount || 0, +r.amount || 0), 0);
    const paidPct = grandStud ? Math.round((paidCapped / grandStud) * 100) : 0;
    const feeRow = (r) => {
      const [pl, pc] = pillOf(r); const amt = +r.amount || 0; const paid = +r.paid_amount || 0; const bal = Math.max(0, amt - paid);
      const pct = amt ? Math.min(100, Math.round((paid / amt) * 100)) : 0;
      return `<div class="fee-card">
        <div class="fee-top">
          <div class="flex-1-min">
            <div class="fee-sname">${r.fee_type === "monthly" ? periodHi(r) : esc(TYPE_HI[r.fee_type] || r.fee_type) + " • " + esc(r.period)}</div>
            <div class="fee-meta">${esc(TYPE_HI[r.fee_type] || "")}${r.due_date ? ` • देय तिथि: ${new Date(r.due_date + "T00:00:00").toLocaleDateString("hi-IN", { day: "numeric", month: "short" })}` : ""}</div>
          </div>
          <span class="pill ${pc}">${pl}</span>
        </div>
        <div class="fee-amts">
          <span>जमा: <b>₹${paid.toLocaleString("en-IN")}</b> / ₹${amt.toLocaleString("en-IN")}</span>
          <span style="color:${bal > 0 ? "var(--bad)" : "var(--ok)"}; font-weight:800">${bal > 0 ? `बाकी ₹${bal.toLocaleString("en-IN")}` : "पूरा जमा ✅"}</span>
        </div>
        <div class="prog fee-bar"><div style="width:${pct}%; background:${bal === 0 ? "var(--ok)" : "linear-gradient(90deg,var(--accent),var(--gold))"}"></div></div>
      </div>`;
    };
    // v100: zero records par ₹0 totals / 0% bilkul mat dikhao — "All
    // Paid" jaisa jhootha signal milta tha. Sirf saaf khaali haal.
    $app.innerHTML = `
      <div class="card fee-summary">
        ${recs.length ? `
        <div class="fee-sum-head">
          <div>
            <div class="muted" style="font-size:12px; font-weight:700">कुल बकाया • Total Due</div>
            <div class="due-big" style="color:${totalDue > 0 ? "var(--bad)" : "var(--ok)"}">₹${Math.max(0, totalDue).toLocaleString("en-IN")}</div>
          </div>
          <span class="pill ${totalDue > 0 ? "red" : "green"}">${totalDue > 0 ? "Due" : "All Paid 🎉"}</span>
        </div>
        <div class="stats mt-md">
          <div class="stat"><div class="n">₹${grandStud.toLocaleString("en-IN")}</div><div class="l">कुल फ़ीस</div></div>
          <div class="stat"><div class="n txt-ok">₹${totalPaid.toLocaleString("en-IN")}</div><div class="l">जमा हो गई</div></div>
          <div class="stat"><div class="n">${paidPct}%</div><div class="l">पूरा हुआ</div></div>
        </div>
        <div class="prog mt-md"><div style="width:${paidPct}%"></div></div>`
        : `<div class="fee-sum-head"><div style="font-weight:800">💰 फ़ीस • Fees</div><span class="pill grey">No Records</span></div>
        <p class="muted" style="margin:10px 0 0; font-weight:700">अभी कोई फ़ीस रिकॉर्ड नहीं है — फ़ीस बनते ही यहाँ दिखेगी।</p>`}
        ${totalCredit > 0 ? `<p style="margin:10px 0 0; font-weight:700; color:var(--ok)">💚 ज़्यादा जमा (credit): ₹${totalCredit.toLocaleString("en-IN")} — ये अगली फ़ीस में समायोजित होगा, Academy से पक्का कर लें।</p>` : ""}
        ${nextDue ? `<p class="muted" style="margin:10px 0 0; font-weight:700">📅 अगली देय तिथि: ${new Date(nextDue.due_date + "T00:00:00").toLocaleDateString("hi-IN", { day: "numeric", month: "long", year: "numeric" })}</p>` : ""}
      </div>
      <div class="seg-tabs mb-14">
        <button type="button" class="${feesTab === "monthly" ? "on" : ""}" data-ftab="monthly">🗓️ Fee List (${recs.length})</button>
        <button type="button" class="${feesTab === "history" ? "on" : ""}" data-ftab="history">🧾 Receipts (${ledgerPays.length || history.length})</button>
      </div>
      ${feesTab === "monthly" ? `
        <div class="fee-list">${[...monthly, ...others].map(feeRow).join("") || `<div class="card"><p class="muted m-0 ta-center">अभी कोई फ़ीस रिकॉर्ड नहीं है।</p></div>`}</div>`
      : `
        <div class="card"><h3 class="mt-0">🧾 Payment Receipts</h3>
          ${ledgerErr ? `<p style="color:var(--bad); font-weight:700; margin:0">⚠️ रसीदें load नहीं हो पाईं — ये "कोई भुगतान नहीं" नहीं है। Internet जाँचकर दोबारा खोलें।</p>`
          : ledgerPays.length ? ledgerPays.slice().reverse().map(p => { const r = recById[p.fee_record_id] || {}; return `<div class="item"><div style="display:flex; gap:10px; align-items:center">
            <div class="nicon t-green">🧾</div>
            <div><div class="t" style="font-size:15px">₹${(+p.amount).toLocaleString("en-IN")} जमा</div>
            <div class="s">${esc(TYPE_HI[r.fee_type] || r.fee_type || "")} • ${esc(r.period || "")} • ${ledgerDate2(p.created_at)}${p.note ? ` • ${esc(p.note)}` : ""} • ${esc(recvName2(p.received_by))}</div></div></div>
            <span class="pill green">Paid ✅</span></div>`; }).join("")
          : history.length ? history.map(r => `<div class="item"><div style="display:flex; gap:10px; align-items:center">
            <div class="nicon t-green">💰</div>
            <div><div class="t" style="font-size:15px">₹${(+r.paid_amount).toLocaleString("en-IN")} जमा</div>
            <div class="s">${esc(TYPE_HI[r.fee_type] || r.fee_type)} • ${r.fee_type === "monthly" ? periodHi(r) : esc(r.period)} • ${new Date(r.updated_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</div></div></div>
            <span class="pill ${+r.paid_amount >= +r.amount ? "green" : "gold"}">${+r.paid_amount >= +r.amount ? "Paid ✅" : "Partial"}</span></div>`).join("")
          : `<p class="muted m-0">अभी कोई भुगतान दर्ज नहीं है।</p>`}
        </div>`}
      <div class="card" style="padding:14px 16px"><p class="muted" style="margin:0; font-size:13px">ℹ️ फ़ीस Academy कार्यालय (Manikpur, Gopalganj) में जमा करें — जमा होते ही रसीद यहाँ अपने आप दिखने लगेगी।</p></div>`;
    $app.querySelectorAll("[data-ftab]").forEach(b => b.onclick = () => { feesTab = b.dataset.ftab; renderFeesStudent(); });
    return;
  }
  const byClass = {};
  recs.forEach(r => { (byClass[r.class_id || 0] = byClass[r.class_id || 0] || []).push(r); });

  $app.innerHTML = `
    <div class="card"><h3>💰 ${profile.role === "parent" ? "Children's Fees" : "My Fees"}</h3>
      ${recs.length ? `<div class="stats">
        <div class="stat"><div class="si t-green">✅</div><div class="n">₹${totalPaid.toLocaleString("en-IN")}</div><div class="l">Total Collected</div></div>
        <div class="stat"><div class="si t-red">⏳</div><div class="n">₹${totalDue.toLocaleString("en-IN")}</div><div class="l">Total Due</div></div>
        <div class="stat"><div class="si t-blue">🧾</div><div class="n">${recs.length}</div><div class="l">Records</div></div>
      </div>` : ""}
      ${totalDue > 0 ? `<p class="txt-bad-b">⚠️ ₹${totalDue.toLocaleString("en-IN")} is due — please pay it at the academy.</p>` : recs.length ? `<p style="font-weight:700; color:var(--ok)">No dues 🎉</p>` : `<p class="muted fw-700">अभी कोई फ़ीस रिकॉर्ड नहीं है।</p>`}
      ${totalCredit > 0 ? `<p style="font-weight:700; color:var(--ok)">💚 ज़्यादा जमा (credit): ₹${totalCredit.toLocaleString("en-IN")}</p>` : ""}
    </div>
    ${recs.length ? ledgerCard : ""}
    ${Object.keys(byClass).length ? Object.entries(byClass).map(([cid, list]) => `
      <div class="card"><h3>🎓 ${esc(clsName(+cid))}</h3>
        ${list.map(r => `<div class="item"><div>
          <div class="t txt-md">${esc(r.fee_type)} — ${esc(periodLabel(r.period))}${profile.role === "parent" ? ` • ${esc(nameOf(r.student_id))}` : ""}</div>
          <div class="s">₹${r.paid_amount} of ₹${r.amount} paid${r.due_date ? ` • Due date: ${esc(r.due_date)}` : ""}${+r.amount - +r.paid_amount > 0 ? ` • <b style="color:var(--bad)">Due ₹${+r.amount - +r.paid_amount}</b>` : ""}</div></div>
          <span class="pill ${r.status === "paid" ? "green" : r.status === "partial" ? "gold" : "red"}">${r.status}</span></div>`).join("")}
      </div>`).join("") : `<div class="card"><p class="muted">No fee records yet. When a fee is created, it will appear here.</p></div>`}`;
}

/* ---------------- Test Center ---------------- */
let run = null; // live attempt runtime

let testViewTab = "list"; // list | create (staff)
let testFilterStatus = "all"; // student: all|pending|done ; staff: all|published|draft
let testFilterSubj = "";
let testSearch = "";

/* v93: picker ke sawal sirf Create tab khulne par, sirf chuni class/
   subject ke — pehle har Tests render par poora 4,298-question bank
   (5 sequential page) download hota tha, list dekhne par bhi. */
const pickerCache = new Map(); // key -> {t, v}; 5-min TTL
async function fetchPickerQuestions(classId, subjectId) {
  const key = classId + ":" + (subjectId || "");
  const hit = pickerCache.get(key);
  if (hit && Date.now() - hit.t < 300000) return hit.v;
  const all = [];
  for (let off = 0; off < 20000; off += 1000) {
    let q = sb.from("questions").select("id,class_id,subject_id,chapter_id,question_text,qtype,marks")
      .eq("class_id", classId).order("created_at", { ascending: false }).range(off, off + 999);
    if (subjectId) q = q.eq("subject_id", +subjectId);
    const { data, error } = await q;
    if (error) { toast("Questions load नहीं हुए — network जाँचकर दोबारा try करें", 4200); return all; } // partial/error cache NAHI
    if (!data || !data.length) break;
    all.push(...data);
    if (data.length < 1000) break;
  }
  pickerCache.set(key, { t: Date.now(), v: all });
  return all;
}
let testsDataCache = null; // v115: in-memory snapshot for local filter/search only — attempts/results always fetched fresh on navigation
async function renderTests(force, filterOnly = false) {
  if (run) { renderRun(); return; }
  const mySeq = navSeq;
  $tabbar.classList.remove("hidden");
  const useCache = filterOnly && !force && testsDataCache;
  if (!useCache) $app.innerHTML = skeletonHTML("dashboard");
  const testClassIds = myClasses.map(c => c.id);
  const testClsQ = (qb) => testClassIds.length ? qb.in("class_id", testClassIds) : qb.eq("class_id", -1);
  const testsQ = isStaff()
    ? sb.from("tests").select("id,class_id,subject_id,chapter_id,title,duration_minutes,total_marks,negative_marking,max_attempts,instant_feedback,status,starts_at,ends_at,created_at,passing_percent,result_release,results_released,shuffle_questions").neq("status", "archived").order("created_at", { ascending: false })
    : testClsQ(sb.from("tests").select("id,class_id,subject_id,chapter_id,title,duration_minutes,total_marks,negative_marking,max_attempts,instant_feedback,status,starts_at,ends_at,created_at,passing_percent,result_release,results_released,shuffle_questions").eq("status", "published").order("created_at", { ascending: false }));
  let tests, myAttempts, subjects, chapters, pendingAttemptIds;
  if (useCache) {
    ({ tests, myAttempts, subjects, chapters, pendingAttemptIds } = testsDataCache);
  } else {
    const testsRes = await Promise.all([
      testsQ,
      sb.from("test_attempts").select("id,test_id,status,score,max_score,percent,passed,submitted_at,started_at").eq("student_id", me.id).order("started_at", { ascending: false }),
      fetchSubjects(),
      fetchChapters(),
    ]);
    if (mySeq !== navSeq || run) return;
    if (firstErr(testsRes[0], testsRes[1], testsRes[2])) { showLoadError("📝 Tests", () => renderTests(true)); return; }
    tests = testsRes[0].data; myAttempts = testsRes[1].data;
    subjects = testsRes[2].data; chapters = testsRes[3].data;
    // v120: jin submitted attempts ke likhit jawabon ki jaanch baaki hai
    // (is_correct null + jawab diya hai) unke card par 0/95 ki jagah
    // "जाँच बाक़ी" dikhega — result screen jaisa hi.
    pendingAttemptIds = new Set();
    if (!isStaff()) {
      try {
        const subIds = (myAttempts || []).filter(a => a.status !== "in_progress").map(a => a.id);
        if (subIds.length) {
          const { data: pendRows } = await sb.from("attempt_responses")
            .select("attempt_id").in("attempt_id", subIds)
            .is("is_correct", null).not("answer", "is", null);
          (pendRows || []).forEach(r => pendingAttemptIds.add(r.attempt_id));
        }
      } catch (_) { /* pending na mile to purana score hi dikhega */ }
      if (mySeq !== navSeq || run) return;
    }
    testsDataCache = { t: Date.now(), tests, myAttempts, subjects, chapters, pendingAttemptIds };
  }
  const attemptsOf = (tid) => (myAttempts || []).filter(a => a.test_id === tid);
  const chapSortOf = (t) => {
    const ch = (chapters || []).find(c => c.id === t.chapter_id);
    if (ch && ch.sort_order) return +ch.sort_order;
    const m = String(t.title || "").match(/chapter\s*(\d+)/i);
    return m ? +m[1] : 9000;
  };
  const allTests = (tests || []).slice().sort((a, b) =>
    (a.class_id || 0) - (b.class_id || 0) ||
    chapSortOf(a) - chapSortOf(b) ||
    String(a.created_at || "").localeCompare(String(b.created_at || "")));

  const subById = {}; (subjects || []).forEach(s => { subById[s.id] = s; });
  const clsNameOf = (cid) => (myClasses.find(c => c.id === cid) || {}).name || "";
  // v126: Done = submitted, jaanch baaki nahi, adhura attempt bhi nahi.
  // Pending me adhure attempts aur jaanch-baaki dono gine jayenge.
  const isDoneTest = (t) => {
    const mine = attemptsOf(t.id);
    const submitted = mine.filter(a => a.status !== "in_progress");
    if (!submitted.length) return false;
    if (mine.some(a => a.status === "in_progress")) return false;
    const best = submitted.reduce((b, a) => (+a.percent || 0) > (+b.percent || 0) ? a : b);
    if (pendingAttemptIds && pendingAttemptIds.has(best.id)) return false;
    return true;
  };

  // Summary KPIs
  const totalCount = allTests.length;
  const doneCount = allTests.filter(isDoneTest).length;
  const pendingCount = totalCount - doneCount;
  const pubCount = allTests.filter(t => t.status === "published").length;
  const draftCount = totalCount - pubCount;
  const submittedAll = (myAttempts || []).filter(a => a.status !== "in_progress" && a.percent != null);
  const avgPct = submittedAll.length ? Math.round(submittedAll.reduce((s, a) => s + (+a.percent || 0), 0) / submittedAll.length) : 0;
  const donePct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

  // Subjects present in current tests
  const presentSubIds = [...new Set(allTests.map(t => t.subject_id).filter(Boolean))];
  // v96: 0-test wale subjects (Maths) bhi dropdown me — warna student ko
  // subject gayab lagta hai. Staff ko saare, student ko apni class ke.
  const presentSubs = (subjects || []).filter(s => isStaff() || testClassIds.includes(s.class_id));

  // Filter tests
  const q = testSearch.trim().toLowerCase();
  const filteredTests = allTests.filter(t => {
    if (isStaff()) {
      if (testFilterStatus === "published" && t.status !== "published") return false;
      if (testFilterStatus === "draft" && t.status !== "draft") return false;
    } else {
      if (testFilterStatus === "pending" && isDoneTest(t)) return false;
      if (testFilterStatus === "done" && !isDoneTest(t)) return false;
    }
    if (testFilterSubj && String(t.subject_id || "") !== String(testFilterSubj)) return false;
    if (q) {
      const sub = subById[t.subject_id];
      const hay = `${t.title} ${clsNameOf(t.class_id)} ${sub ? sub.name + " " + (sub.name_hi || "") : ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sched = (t) => {
    const now = Date.now();
    const st = t.starts_at ? new Date(t.starts_at).getTime() : null;
    const en = t.ends_at ? new Date(t.ends_at).getTime() : null;
    const fmt = (x) => new Date(x).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    if (st && en) return { state: now < st ? "upcoming" : now > en ? "ended" : "live", text: `🕒 ${fmt(st)} – ${fmt(en)}` };
    if (st) return { state: now < st ? "upcoming" : "live", text: `🕒 Starts ${fmt(st)}` };
    if (en) return { state: now > en ? "ended" : "live", text: `🕒 Ends ${fmt(en)}` };
    return null;
  };

  const testCard = (t) => {
    const mine = attemptsOf(t.id);
    const submitted = mine.filter(a => a.status !== "in_progress").sort((a, b) => new Date(b.submitted_at || 0) - new Date(a.submitted_at || 0));
    const live = mine.find(a => a.status === "in_progress");
    const sc = sched(t);
    const inWindow = !sc || sc.state === "live";
    const latest = submitted[0] || null;
    const pct = latest ? Math.min(100, Math.round(+latest.percent || 0)) : 0;
    const best = submitted.length ? submitted.reduce((b, a) => (+a.percent || 0) > (+b.percent || 0) ? a : b) : null;
    return `<div class="test-card">
      <div class="fee-top">
        <div class="flex-1-min">
          <div class="fee-sname">${esc(t.title)}</div>
          <div class="fee-meta">${esc(clsNameOf(t.class_id))}${sc ? ` • ${sc.text}` : ""}</div>
        </div>
        <div style="display:flex; gap:5px; flex-wrap:wrap; justify-content:flex-end">
          <span class="pill ${t.status === "published" ? "green" : "gold"}">${t.status === "published" ? "Live" : "Draft"}</span>
          ${sc && t.status === "published" ? `<span class="pill ${sc.state === "live" ? "green" : sc.state === "upcoming" ? "gold" : "red"}">${sc.state === "live" ? "🔴 Live" : sc.state === "upcoming" ? "⏳ Upcoming" : "⛔ Ended"}</span>` : ""}
        </div>
      </div>
      <div class="test-chips">
        <span class="tchip">⏱ ${isUnlimitedTime(t.duration_minutes) ? "Unlimited" : `${t.duration_minutes}m`}</span>
        <span class="tchip">🎯 ${t.total_marks} marks</span>
        ${t.passing_percent != null ? `<span class="tchip">✅ Pass ${t.passing_percent}%</span>` : ""}
        ${t.instant_feedback ? `<span class="tchip tchip-acc">⚡ Practice</span>` : ""}
        ${!t.max_attempts ? `<span class="tchip">♾️ Unlimited</span>` : `<span class="tchip">🔁 Max ${t.max_attempts}</span>`}
        ${+t.negative_marking ? `<span class="tchip tchip-bad">−${t.negative_marking}</span>` : ""}
      </div>
      ${live && !isStaff() ? `<div class="test-live-note">⏳ अधूरा प्रयास जारी है — Continue से आगे बढ़ें या सेव उत्तर सबमिट करें।</div>` : ""}
      ${latest && !isStaff() && ((t.result_release === "manual" && !t.results_released) || (t.result_release === "after_end" && t.ends_at && Date.now() < new Date(t.ends_at).getTime())) ? `<div class="test-score"><span class="muted">Result अभी जारी नहीं हुआ — जारी होते ही score और explanation दिखेगा।</span></div>` : latest && pendingAttemptIds && pendingAttemptIds.has(best.id) ? `<div class="test-score"><span>⏳ <b>जाँच बाक़ी है</b> — लिखित उत्तरों की जाँच के बाद score final होगा, ये zero नहीं है।</span></div>` : latest ? `<div class="test-score">
        <div class="test-sc-row">
          <span>🏆 सर्वश्रेष्ठ स्कोर: <b>${best.score}/${best.max_score}</b> (${Math.round(+best.percent || 0)}%)${latest.id !== best.id ? ` <span class="muted">• आख़िरी प्रयास: ${latest.score}/${latest.max_score} (${pct}%)</span>` : ""}</span>
          <span class="pill ${best.passed ? "green" : "red"}">${best.passed ? "Pass ✅" : "Retry 💪"}</span>
        </div>
        <div class="prog fee-bar"><div style="width:${Math.min(100, Math.round(+best.percent || 0))}%; background:${best.passed ? "var(--ok)" : "var(--bad)"}"></div></div>
        ${(+latest.max_score !== +t.total_marks || +best.max_score !== +t.total_marks) ? `<div class="fee-meta mt-xs">ℹ️ इस test के questions बाद में update हुए हैं — पुराना score ${best.max_score} marks पर था, अब test ${t.total_marks} marks का है।</div>` : ""}
        ${submitted.length >= 1 ? `<div class="fee-meta mt-xs">📊 पहला प्रयास: <b>${submitted[submitted.length - 1].score}/${submitted[submitted.length - 1].max_score} (${Math.round(+submitted[submitted.length - 1].percent || 0)}%)</b> • कुल ${submitted.length} ${submitted.length === 1 ? "attempt" : "attempts"}</div>
        <details style="margin-top:4px"><summary class="muted" style="cursor:pointer; font-size:12.5px">📜 पुराने attempts देखें</summary>
        ${submitted.map((a, i) => `<div class="fee-meta" style="display:flex; justify-content:space-between; gap:8px; padding:4px 0"><span>${i === 0 ? "Latest" : "Attempt " + (submitted.length - i)}${a.submitted_at ? " • " + new Date(a.submitted_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : ""}</span><span><b>${a.score}/${a.max_score} (${Math.round(+a.percent || 0)}%)</b> <button type="button" class="light small" data-tresult="${a.id}:${t.id}">Result</button></span></div>`).join("")}</details>` : ""}
      </div>` : ""}
      <div class="fee-acts">
        ${isStaff() ? `
          <button type="button" class="light small" data-tpreview="${t.id}">👁 Preview</button>
          <button type="button" class="small" data-tresults="${t.id}">📊 Results</button>
          <button type="button" class="light small" data-tinst="${t.id}:${t.instant_feedback ? 1 : 0}" title="Toggle Practice Mode">⚡ ${t.instant_feedback ? "ON" : "OFF"}</button>
          <button type="button" class="light small" data-tpub="${t.id}:${t.status}">${t.status === "published" ? "📝 Move to Draft" : "🚀 Publish"}</button>
          <button type="button" class="light small" data-tshuffle="${t.id}:${t.shuffle_questions ? 1 : 0}" title="Shuffle Questions">🔀 Shuffle ${t.shuffle_questions ? "ON" : "OFF"}</button>
          ${t.result_release && t.result_release !== "immediate" ? (t.results_released ? `<span class="pill green">Results Released</span>` : `<button type="button" class="gold small" data-trelease="${t.id}">Release Results</button>`) : ""}
          <button type="button" class="light small" data-tedit="${t.id}">✏️ Edit Test</button>
          <button type="button" class="light small txt-bad" data-tdel="${t.id}" title="Delete">🗑</button>
        ` : t.status === "published" ? (
          live
            ? `<button type="button" class="gold small" data-tstart="${t.id}">▶ Continue Test</button><button type="button" class="light small" data-tsubmitlive="${live.id}:${t.id}">✅ Submit Saved Answers</button>${latest ? `<button type="button" class="light small" data-tresult="${latest.id}:${t.id}">📊 View Result</button>` : ""}`
            : `${(inWindow && (!t.max_attempts || submitted.length < t.max_attempts)) ? `<button type="button" class="gold small" data-tstart="${t.id}">${latest ? (t.max_attempts ? `🔁 Retake (${submitted.length}/${t.max_attempts})` : "🔁 Retake") : "▶ Start Test"}</button>` : (!inWindow ? `<span class="muted txt-xs">${sc.state === "upcoming" ? "⏳ " + sc.text : "⛔ टेस्ट समाप्त हो गया"}</span>` : "")}${latest ? `<button type="button" class="light small" data-tresult="${latest.id}:${t.id}">📊 View Result</button>` : ""}`
        ) : ""}
      </div>
      ${isStaff() ? `<div id="tEdit-${t.id}" class="hidden mt-10"></div>` : ""}
    </div>`;
  };

  const groupedTests = () => {
    if (!filteredTests.length) {
      const selSub = testFilterSubj ? subById[testFilterSubj] : null;
      const eTitle = testSearch.trim() ? `“${testSearch.trim()}” के लिए कोई टेस्ट नहीं मिला` : selSub ? `${selSub.name} में अभी कोई टेस्ट नहीं है` : allTests.length ? "इस फ़िल्टर में कोई टेस्ट नहीं" : "अभी कोई टेस्ट उपलब्ध नहीं";
      const eSub = testSearch.trim() ? "नाम बदलकर या फ़िल्टर हटाकर देखें।" : "नए टेस्ट जुड़ते ही यहाँ दिखेंगे।";
      return `<div class="card">${emptyStateHTML("📝", eTitle, eSub)}</div>`;
    }
    const classIds = [...new Set(filteredTests.map(t => t.class_id))];
    return classIds.map(cid => {
      const inClass = filteredTests.filter(t => t.class_id === cid);
      const subsHere = (subjects || []).filter(s => s.class_id === cid);
      const knownIds = new Set(subsHere.map(s => s.id));
      let html = `<div class="test-cls-head">🎓 ${esc(clsNameOf(cid) || "Class")} <span class="pill blue">${inClass.length}</span></div>`;
      subsHere.forEach(s => {
        const inSub = inClass.filter(t => t.subject_id === s.id);
        if (!inSub.length) return;
        const st = subjStyle(s.name);
        html += `<details class="test-group" open>
          <summary class="test-subhead"><span class="ts-ic" style="background:${st.c}">${st.i}</span><span class="flex-1">${esc(s.name)}${s.name_hi && s.name_hi.trim().toLowerCase() !== s.name.trim().toLowerCase() ? ` • ${esc(s.name_hi)}` : ""}</span><span class="pill">${inSub.length} ${inSub.length === 1 ? "test" : "tests"}</span></summary>
          <div class="fee-list mt-10">${inSub.map(testCard).join("")}</div>
        </details>`;
      });
      const rest = inClass.filter(t => !t.subject_id || !knownIds.has(t.subject_id));
      if (rest.length) {
        html += `<details class="test-group" open>
          <summary class="test-subhead"><span class="ts-ic" style="background:var(--accent)">📝</span><span class="flex-1">Other Tests</span><span class="pill">${rest.length} ${rest.length === 1 ? "test" : "tests"}</span></summary>
          <div class="fee-list mt-10">${rest.map(testCard).join("")}</div>
        </details>`;
      }
      return html;
    }).join("");
  };

  $app.innerHTML = `
    <div class="card fee-summary">
      <div class="stats">
        ${isStaff() ? `
          <div class="stat"><div class="si t-blue">📝</div><div class="n">${totalCount}</div><div class="l">Total Tests</div></div>
          <div class="stat"><div class="si t-green">🟢</div><div class="n txt-ok">${pubCount}</div><div class="l">Live</div></div>
          <div class="stat"><div class="si t-amber">🟡</div><div class="n">${draftCount}</div><div class="l">Draft</div></div>
        ` : `
          <div class="stat"><div class="si t-blue">📝</div><div class="n">${totalCount}</div><div class="l">Total Tests</div></div>
          <div class="stat"><div class="si t-green">✅</div><div class="n txt-ok">${doneCount}</div><div class="l">Completed</div></div>
          <div class="stat"><div class="si t-amber">🏆</div><div class="n">${submittedAll.length ? avgPct + "%" : "—"}</div><div class="l">Average Score</div></div>
        `}
      </div>
      ${!isStaff() && totalCount ? `<div class="prog mt-md"><div style="width:${donePct}%"></div></div>` : ""}
    </div>

    ${isStaff() ? `<div class="seg-tabs mb-14">
      <button type="button" class="${testViewTab === "list" ? "on" : ""}" data-tvtab="list">📋 All Tests (${totalCount})</button>
      <button type="button" class="${testViewTab === "create" ? "on" : ""}" data-tvtab="create">➕ Create Test</button>
    </div>` : ""}

    ${(!isStaff() || testViewTab === "list") ? `
      <div class="card" style="padding:14px 16px">
        <div class="row mb-10">
          <input type="search" id="testSearchIn" value="${esc(testSearch)}" placeholder="🔍 Search tests…" style="flex:2 1 180px">
          ${presentSubs.length ? `<select id="testSubjFilter" style="flex:1 1 130px">
            <option value="">All Subjects</option>
            ${presentSubs.map(s => `<option value="${s.id}" ${String(testFilterSubj) === String(s.id) ? "selected" : ""}>${esc(subjLabel(s))}</option>`).join("")}
          </select>` : ""}
        </div>
        <div class="fee-filter-pills">
          ${isStaff() ? `
            <button type="button" class="chip ${testFilterStatus === "all" ? "on" : ""}" data-tst="all">All (${totalCount})</button>
            <button type="button" class="chip ${testFilterStatus === "published" ? "on" : ""}" data-tst="published">🟢 Live (${pubCount})</button>
            <button type="button" class="chip ${testFilterStatus === "draft" ? "on" : ""}" data-tst="draft">🟡 Draft (${draftCount})</button>
          ` : `
            <button type="button" class="chip ${testFilterStatus === "all" ? "on" : ""}" data-tst="all">All (${totalCount})</button>
            <button type="button" class="chip ${testFilterStatus === "pending" ? "on" : ""}" data-tst="pending">🆕 Pending (${pendingCount})</button>
            <button type="button" class="chip ${testFilterStatus === "done" ? "on" : ""}" data-tst="done">✅ Done (${doneCount})</button>
          `}
        </div>
        ${isStaff() ? "" : `<p class="muted txt-xs mt-8 mb-0">Pending = test abhi diya nahi, adhura retake chal raha hai, ya likhit jawabon ki jaanch baaki hai. Done = submit ho gaya aur kuch baaki nahi.</p>`}
      </div>
      ${(testSearch.trim() || testFilterSubj || (!isStaff() && testFilterStatus !== "all")) ? `<div class="card" style="padding:10px 14px; display:flex; justify-content:space-between; align-items:center; gap:8px"><span class="muted">🔍 Filter applied — showing ${filteredTests.length} of ${totalCount} tests</span><button type="button" class="light small" id="testClearFilters">✖ Clear filters</button></div>` : ""}
      ${groupedTests()}
      <div id="tResults"></div>
    ` : `
      <div class="card">
        <h3>➕ Create New Test</h3>
        <label>टेस्ट का नाम</label><input id="t_title" placeholder="जैसे — Science Chapter 5 Test">
        <div class="row">
          <div><label>कक्षा</label><select id="t_class">${myClasses.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></div>
          <div><label>समय (मिनट, 0 = Unlimited)</label><input id="t_dur" type="number" value="0" min="0"></div>
        </div>
        <div class="row">
          <div><label>Negative Marking</label><input id="t_neg" type="number" value="0" min="0" step="0.25"></div>
          <div><label>Pass %</label><input id="t_pass" type="number" value="40" min="0" max="100"></div>
          <div><label>Attempts (0 = Unlimited)</label><input id="t_max" type="number" value="0" min="0"></div>
        </div>
        <div class="row">
          <div><label>🕒 Start time (optional)</label><input id="t_start" type="datetime-local"></div>
          <div><label>🕒 End time (optional)</label><input id="t_end" type="datetime-local"></div>
        </div>
        <label class="checkrow"><input type="checkbox" id="t_instant" checked><span><b>⚡ Practice Mode</b> — तुरंत सही/गलत व व्याख्या</span></label>
        <label class="checkrow"><input type="checkbox" id="t_shuffle" checked><span><b>🔀 Shuffle</b> — हर छात्र को अलग क्रम में प्रश्न</span></label>
        <label>Result Release</label><select id="t_release"><option value="immediate">Immediately after submit</option><option value="manual">Manually (Release Results button)</option><option value="after_end">After test end time</option></select>
        <div class="v45-head mt-md">
          <label style="margin:0">प्रश्न चुनें (Question Bank)</label>
          <span class="pill blue" id="t_sel_cnt">0 questions • 0 marks</span>
        </div>
        <select id="t_qsubj" style="margin-bottom:8px"><option value="">सभी विषय के प्रश्न</option></select>
        <div id="t_picker" class="test-picker"></div>
        <div class="error" id="t_err"></div>
        <button type="button" class="gold w-full mt-sm" id="t_create">📝 Create Test (Draft)</button>
        <button type="button" class="light w-full mt-sm" id="t_cancel">Cancel</button>
        <p class="muted mt-xs">टेस्ट पहले Draft में बनेगा — छात्रों को दिखाने के लिए लिस्ट में 🚀 Publish दबाएँ।</p>
      </div>
    `}`;

  // Filter & tab wiring
  $app.querySelectorAll("[data-tvtab]").forEach(b => b.onclick = () => { testViewTab = b.dataset.tvtab; renderTests(false, true); });
  $app.querySelectorAll("[data-tst]").forEach(b => b.onclick = () => { testFilterStatus = b.dataset.tst; renderTests(false, true); });
  const tsIn = document.getElementById("testSearchIn");
  if (tsIn) tsIn.oninput = () => {
    testSearch = tsIn.value;
    clearTimeout(tsIn._deb);
    tsIn._deb = setTimeout(() => {
      const pos = tsIn.selectionStart;
      renderTests(false, true);
      const again = document.getElementById("testSearchIn");
      if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) {} }
    }, 120);
  };
  const tsSub = document.getElementById("testSubjFilter");
  if (tsSub) tsSub.onchange = () => { testFilterSubj = tsSub.value; renderTests(false, true); };
  const tClear = document.getElementById("testClearFilters");
  if (tClear) tClear.onclick = () => { testSearch = ""; testFilterSubj = ""; testFilterStatus = "all"; renderTests(false, true); };

  if (isStaff() && testViewTab === "create") {
    const picker = document.getElementById("t_picker");
    const classSel = document.getElementById("t_class");
    const qSubjSel = document.getElementById("t_qsubj");
    const selCnt = document.getElementById("t_sel_cnt");
    const pickedSet = new Set(); // v90 (M9): filter badalne par selection bacha rahe
    const pickedInfo = new Map(); // id -> question row (marks/subject/chapter)
    let pickerList = [], pickerShown = 200;
    let syncTGuard = () => {};
    const updateCount = () => {
      const ids = [...pickedSet];
      const mks = ids.reduce((s, id) => s + (+((pickedInfo.get(id) || {}).marks) || 1), 0);
      if (selCnt) selCnt.textContent = `${ids.length} questions • ${mks} marks`;
      syncTGuard();
    };
    const paintPicker = () => {
      const list = pickerList.slice(0, pickerShown);
      picker.innerHTML = (list.length ? list.map(q => `
        <label class="checkrow"><input type="checkbox" class="tq" value="${q.id}" ${pickedSet.has(q.id) ? "checked" : ""}>
        <span><b>${esc(q.question_text.slice(0, 90))}</b><br><span class="muted">${esc(qtypeLabel(q.qtype))} • ${plural(q.marks, "mark", "marks")}</span></span></label>`).join("")
        : `<p class="muted my-6">इस कक्षा/विषय में Question Bank में कोई प्रश्न नहीं है — पहले Manage → Question Bank में प्रश्न जोड़ें।</p>`)
        + (pickerList.length > pickerShown ? `<button type="button" class="light small w-full mt-sm" id="t_pick_more">Show More (${pickerList.length - pickerShown} aur sawal)</button>` : "");
      picker.querySelectorAll(".tq").forEach(cb => cb.onchange = () => { if (cb.checked) pickedSet.add(+cb.value); else pickedSet.delete(+cb.value); updateCount(); });
      const more = document.getElementById("t_pick_more");
      if (more) more.onclick = () => { pickerShown += 300; paintPicker(); };
      updateCount();
    };
    const drawPicker = async () => {
      const cid = +classSel.value;
      const sid = qSubjSel.value;
      picker.innerHTML = `<p class="muted my-6">⏳ सवाल load ho rahe hain…</p>`;
      pickerList = await fetchPickerQuestions(cid, sid);
      if (+classSel.value !== cid || qSubjSel.value !== sid) return;
      pickerList.forEach(q => pickedInfo.set(q.id, q));
      pickerShown = 200;
      paintPicker();
    };
    const syncSubjDrop = () => {
      const cid = +classSel.value;
      const subs = (subjects || []).filter(s => s.class_id === cid);
      qSubjSel.innerHTML = `<option value="">सभी विषय के प्रश्न</option>` + subs.map(s => `<option value="${s.id}">${esc(subjLabel(s))}</option>`).join("");
      drawPicker();
    };
    classSel.onchange = () => { pickedSet.clear(); syncSubjDrop(); };
    qSubjSel.onchange = drawPicker;
    syncSubjDrop();
    syncTGuard = guardForm("t_create", ["t_title"], () => fv("t_title").length > 0 && pickedSet.size > 0);
    document.getElementById("t_cancel").onclick = () => {
      clearFields(["t_title", "t_start", "t_end"]);
      pickedSet.clear(); paintPicker();
      const e3 = document.getElementById("t_err"); if (e3) e3.textContent = "";
      syncTGuard();
    };
    document.getElementById("t_create").onclick = async (ev) => {
      const err = document.getElementById("t_err"); err.textContent = "";
      const title = document.getElementById("t_title").value.trim();
      const picked = [...pickedSet];
      if (!title) { err.textContent = "टेस्ट का नाम लिखें"; return; }
      if (!picked.length) { err.textContent = "कम से कम एक प्रश्न चुनें"; return; }
      const durV = document.getElementById("t_dur").value.trim(), maxV = document.getElementById("t_max").value.trim();
      const negV = document.getElementById("t_neg").value.trim(), passV = document.getElementById("t_pass").value.trim();
      const durN = durV === "" ? 0 : Number(durV), maxN = maxV === "" ? 0 : Number(maxV);
      const negN = negV === "" ? 0 : Number(negV), passN = passV === "" ? 40 : Number(passV);
      if (!Number.isInteger(durN) || durN < 0 || durN > 10080) { err.textContent = "समय पूरा number रखें (0 = Unlimited)"; return; }
      if (!Number.isInteger(maxN) || maxN < 0) { err.textContent = "Attempts पूरा number रखें (0 = Unlimited)"; return; }
      if (!Number.isFinite(negN) || negN < 0) { err.textContent = "Negative marking 0 या ज़्यादा रखें"; return; }
      if (!Number.isFinite(passN) || passN < 0 || passN > 100) { err.textContent = "Pass % 0 से 100 के बीच रखें"; return; }
      const stV = document.getElementById("t_start").value, enV = document.getElementById("t_end").value;
      if (stV && enV && new Date(enV) <= new Date(stV)) { err.textContent = "End time, Start time के बाद होना चाहिए"; return; }
      const total = picked.reduce((s, id) => s + (+((pickedInfo.get(id) || {}).marks) || 1), 0);
      const pickedQs = picked.map(id => pickedInfo.get(id)).filter(Boolean);
      const subjIds = [...new Set(pickedQs.map(q => q.subject_id).filter(Boolean))];
      const chapIds = [...new Set(pickedQs.map(q => q.chapter_id).filter(Boolean))];
      const createBtn = ev.currentTarget; createBtn.disabled = true; createBtn.textContent = "⏳ Creating…";
      const { data: t, error } = await sb.from("tests").insert({
        teacher_id: me.id, class_id: +classSel.value, title,
        subject_id: subjIds.length === 1 ? subjIds[0] : null,
        chapter_id: chapIds.length === 1 ? chapIds[0] : null,
        duration_minutes: durN === 0 ? 99999 : durN,
        negative_marking: negN,
        passing_percent: passN,
        max_attempts: maxN,
        instant_feedback: document.getElementById("t_instant").checked,
        shuffle_questions: document.getElementById("t_shuffle").checked,
        result_release: document.getElementById("t_release").value,
        results_released: document.getElementById("t_release").value === "immediate",
        starts_at: stV ? new Date(stV).toISOString() : null,
        ends_at: enV ? new Date(enV).toISOString() : null,
        total_marks: total, status: "draft",
      }).select().single();
      if (error) { createBtn.disabled = false; createBtn.textContent = "📝 Create Test (Draft)"; err.textContent = error.message; return; }
      const { error: e2 } = await sb.from("test_questions").insert(picked.map((qid, i) => ({ test_id: t.id, question_id: qid, sort_order: i + 1 })));
      if (e2) {
        await sb.from("tests").update({ status: "archived" }).eq("id", t.id);
        createBtn.disabled = false; createBtn.textContent = "📝 Create Test (Draft)";
        err.textContent = "सवाल जुड़ नहीं पाए, खाली draft archive कर दिया गया: " + e2.message; return;
      }
      toast("टेस्ट बन गया 📝 — अब 🚀 Publish करें");
      testViewTab = "list";
      renderTests(true);
    };
  }

  if (isStaff() && testViewTab === "list") {
    $app.querySelectorAll("[data-tpub]").forEach(b => b.onclick = async () => {
      const [id, st] = b.dataset.tpub.split(":");
      const publishing = st !== "published";
      if (publishing) {
        const { count: qn } = await sb.from("test_questions").select("question_id", { count: "exact", head: true }).eq("test_id", +id);
        if (!qn) return toast("खाली test publish नहीं होगा — पहले questions जोड़ें", 4200);
      }
      const { data: upd, error } = await withBusy(b, () => sb.from("tests").update(publishTestPayload(publishing)).eq("id", +id).select("id,status")) || {};
      if (error) return toast("Error: " + error.message);
      if (!upd || !upd.length) return toast("बदलाव save नहीं हुआ — अनुमति जाँचें");
      if (publishing) {
        const t = allTests.find(x => x.id === +id);
        const nres = t ? await notifyClassStudents(t.class_id, "test", "📝 नया टेस्ट: " + t.title, "नया टेस्ट शुरू हो गया है — Tests सेक्शन में जाकर टेस्ट दें।") : null;
        toastWithNotify("Test publish हो गया 🚀", nres);
      } else toast("Test Draft में चला गया 📝");
      renderTests(true);
    });
    $app.querySelectorAll("[data-tdel]").forEach(b => b.onclick = async () => {
      if (!(await taConfirm("Test archive करें? Test list से हट जाएगा, पुराने results सुरक्षित रहेंगे।"))) return;
      const { data: upd, error } = await sb.from("tests").update({ status: "archived" }).eq("id", +b.dataset.tdel).select("id");
      if (error) return toast("Error: " + error.message);
      if (!upd || !upd.length) return toast("Archive नहीं हुआ — अनुमति जाँचें");
      toast("Test archived \ud83d\uddc4"); renderTests(true);
    });
    $app.querySelectorAll("[data-trelease]").forEach(b => b.onclick = async () => {
      if (!(await taConfirm("Release results for this test? Students will see score and explanations."))) return;
      const { data: upd, error } = await sb.from("tests").update({ results_released: true }).eq("id", +b.dataset.trelease).select("id");
      if (error) return toast("Error: " + error.message);
      if (!upd || !upd.length) return toast("Release नहीं हुआ — अनुमति जाँचें");
      toast("Results released ✅"); renderTests(true);
    });
    $app.querySelectorAll("[data-tshuffle]").forEach(b => b.onclick = async () => {
      const [id, on] = b.dataset.tshuffle.split(":");
      const { data: upd, error } = await sb.from("tests").update({ shuffle_questions: on !== "1" }).eq("id", +id).select("id");
      if (error) return toast("Error: " + error.message);
      if (!upd || !upd.length) return toast("बदलाव save नहीं हुआ — अनुमति जाँचें");
      toast(on === "1" ? "🔀 Shuffle OFF — sawal wahi kram me milenge" : "🔀 Shuffle ON"); renderTests(true);
    });
    $app.querySelectorAll("[data-tresults]").forEach(b => b.onclick = () => renderTestResults(+b.dataset.tresults));
    // Edit Test: naam, time, pass %, negative marking, schedule, add/remove questions
    // + accurate total_marks recalculation honoring test_questions.marks overrides.
    const toLocalDT = (iso) => {
      if (!iso) return "";
      const d = new Date(iso);
      if (isNaN(d.getTime())) return "";
      const p = (n) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
    };
    const recalcTestMarks = async (tid) => {
      const { data: rows, error: rErr } = await sb.from("test_questions").select("question_id,marks").eq("test_id", tid);
      if (rErr) return { error: rErr };
      const ids = (rows || []).map(r => r.question_id);
      const { data: qs, error: qErr2 } = ids.length ? await sb.from("questions").select("id,marks").in("id", ids) : { data: [] };
      if (qErr2) return { error: qErr2 };
      const qm = {}; (qs || []).forEach(q => { qm[q.id] = +q.marks || 0; });
      const newTotal = (rows || []).reduce((s, r) => s + (r.marks != null ? +r.marks : (qm[r.question_id] || 0)), 0);
      const { data: upd, error: uErr } = await sb.from("tests").update({ total_marks: newTotal }).eq("id", tid).select("id");
      if (uErr || !upd || !upd.length) return { error: uErr || new Error("permission denied"), total: newTotal };
      return { total: newTotal, count: ids.length };
    };
    $app.querySelectorAll("[data-tedit]").forEach(b => b.onclick = async () => {
      const t = allTests.find(x => x.id === +b.dataset.tedit); if (!t) return;
      const panel = document.getElementById("tEdit-" + t.id); if (!panel) return;
      if (!panel.classList.contains("hidden")) { panel.classList.add("hidden"); panel.innerHTML = ""; return; }
      panel.classList.remove("hidden");
      panel.innerHTML = `<p class="muted">⏳ Questions load हो रहे हैं…</p>`;
      const { data: tq, error: tqErr } = await sb.from("test_questions").select("question_id,sort_order,marks").eq("test_id", t.id).order("sort_order");
      if (tqErr) { panel.innerHTML = `<p class="txt-bad-b">⚠️ Load नहीं हुआ: ${esc(friendlyErr(tqErr))}</p>`; return; }
      const tqRows = tq || [];
      const qids = tqRows.map(r => r.question_id);
      const tqMarkById = {}; tqRows.forEach(r => { if (r.marks != null) tqMarkById[r.question_id] = +r.marks; });
      const maxSort = tqRows.reduce((m, r) => Math.max(m, +r.sort_order || 0), 0);
      const { data: qrows, error: qErr } = qids.length ? await sb.from("questions").select("id,question_text,marks").in("id", qids) : { data: [] };
      if (qErr) { panel.innerHTML = `<p class="txt-bad-b">⚠️ Load नहीं हुआ: ${esc(friendlyErr(qErr))}</p>`; return; }
      const qById = {}; (qrows || []).forEach(q => { qById[q.id] = q; });
      const effMarks = (qid) => tqMarkById[qid] != null ? tqMarkById[qid] : (+(qById[qid]?.marks) || 0);
      const curDur = isUnlimitedTime(t.duration_minutes) ? 0 : (+t.duration_minutes || 0);
      const isPub = t.status === "published";
      const clsSubs = (subjects || []).filter(s => s.class_id === t.class_id);
      panel.innerHTML = `<div style="border:1px solid var(--line,#e5e7eb); border-radius:12px; padding:12px">
        <b>✏️ Test Edit</b>
        <label>Test का नाम</label>
        <input id="teTitle-${t.id}" value="${esc(t.title)}">
        <div class="row mt-xs">
          <div><label>समय (मिनट, 0 = Unlimited)${isPub ? " 🔒" : ""}</label><input id="teDur-${t.id}" type="number" min="0" max="10080" value="${isPub ? 0 : curDur}" ${isPub ? "disabled" : ""}></div>
          <div><label>Pass %</label><input id="tePass-${t.id}" type="number" min="0" max="100" value="${t.passing_percent ?? 40}"></div>
        </div>
        <div class="row mt-xs">
          <div><label>Negative Marking</label><input id="teNeg-${t.id}" type="number" min="0" step="0.25" value="${t.negative_marking ?? 0}"></div>
          <div><label>Max Attempts (0 = Unlimited)${isPub ? " 🔒" : ""}</label><input id="teMax-${t.id}" type="number" min="0" value="${isPub ? 0 : (t.max_attempts ?? 0)}" ${isPub ? "disabled" : ""}></div>
        </div>
        ${isPub ? `<p class="muted" style="font-size:12px; margin:4px 0 0">♾️ Published test नियम: Unlimited time (99999) और Unlimited attempts (0) सुरक्षित रहेंगे।</p>` : ""}
        <div class="row mt-xs">
          <div><label>🕒 Start time (optional)</label><input id="teStart-${t.id}" type="datetime-local" value="${esc(toLocalDT(t.starts_at))}"></div>
          <div><label>🕒 End time (optional)</label><input id="teEnd-${t.id}" type="datetime-local" value="${esc(toLocalDT(t.ends_at))}"></div>
        </div>
        <div class="error mt-xs" id="teErr-${t.id}"></div>
        <div class="row mt-sm">
          <button type="button" class="gold small" id="teSave-${t.id}">💾 Save Settings</button>
          <button type="button" class="light small" id="teRecalc-${t.id}">🔄 Recalculate Marks</button>
          <button type="button" class="light small" id="teCancel-${t.id}">Close</button>
        </div>
        <details id="teAddBox-${t.id}" style="margin-top:12px; border-top:1px solid var(--line,#e5e7eb); padding-top:10px">
          <summary style="cursor:pointer; font-weight:700">➕ नए प्रश्न जोड़ें (Question Bank)</summary>
          <div class="mt-sm">
            <select id="teAddSubj-${t.id}" style="margin-bottom:8px">
              <option value="">इस कक्षा के सभी विषय</option>
              ${clsSubs.map(s => `<option value="${s.id}">${esc(subjLabel(s))}</option>`).join("")}
            </select>
            <div id="teAddList-${t.id}" class="test-picker" style="max-height:240px"></div>
            <button type="button" class="gold small w-full mt-sm" id="teAddBtn-${t.id}" disabled>➕ Add Selected Questions (0)</button>
          </div>
        </details>
        <p class="muted" style="font-size:12.5px; margin:12px 0 6px">Questions (${qids.length}) — कुल अंक: <b>${t.total_marks}</b>। प्रश्न जोड़ने या हटाने पर कुल अंक अपने-आप दोबारा गिने जाएँगे (पुराने results सुरक्षित रहेंगे)।</p>
        ${qids.map((qid, i) => { const q = qById[qid]; return `<div class="item"><div class="flex-1-min"><div class="t" style="font-size:13.5px">${i + 1}. ${esc((q?.question_text || "(question नहीं मिला)").slice(0, 90))}</div><div class="s">${plural(effMarks(qid), "mark", "marks")}${tqMarkById[qid] != null ? " (test override)" : ""}</div></div><button type="button" class="danger small" data-tqdel="${t.id}:${qid}">✕ Remove</button></div>`; }).join("") || `<p class="muted">इस test में कोई question नहीं है।</p>`}
      </div>`;
      guardForm("teSave-" + t.id, ["teTitle-" + t.id], () => fv("teTitle-" + t.id).length > 0);
      document.getElementById("teCancel-" + t.id).onclick = () => { panel.classList.add("hidden"); panel.innerHTML = ""; };
      document.getElementById("teSave-" + t.id).onclick = async (ev) => {
        const errEl = document.getElementById("teErr-" + t.id); if (errEl) errEl.textContent = "";
        const title = document.getElementById("teTitle-" + t.id).value.trim();
        const durV = document.getElementById("teDur-" + t.id).value.trim();
        const passV = document.getElementById("tePass-" + t.id).value.trim();
        const negV = document.getElementById("teNeg-" + t.id).value.trim();
        const maxV = document.getElementById("teMax-" + t.id).value.trim();
        const stV = document.getElementById("teStart-" + t.id).value;
        const enV = document.getElementById("teEnd-" + t.id).value;
        const durN = isPub ? 0 : (durV === "" ? 0 : Number(durV));
        const passN = passV === "" ? 40 : Number(passV);
        const negN = negV === "" ? 0 : Number(negV);
        const maxN = isPub ? 0 : (maxV === "" ? 0 : Number(maxV));
        if (!title) { if (errEl) errEl.textContent = "Test का नाम खाली नहीं हो सकता"; return; }
        if (!Number.isInteger(durN) || durN < 0 || durN > 10080) { if (errEl) errEl.textContent = "समय पूरा number रखें (0 = Unlimited)"; return; }
        if (!Number.isFinite(passN) || passN < 0 || passN > 100) { if (errEl) errEl.textContent = "Pass % 0 से 100 के बीच रखें"; return; }
        if (!Number.isFinite(negN) || negN < 0) { if (errEl) errEl.textContent = "Negative marking 0 या ज़्यादा रखें"; return; }
        if (!Number.isInteger(maxN) || maxN < 0) { if (errEl) errEl.textContent = "Max attempts पूरा number रखें (0 = Unlimited)"; return; }
        if (stV && enV && new Date(enV) <= new Date(stV)) { if (errEl) errEl.textContent = "End time, Start time के बाद होना चाहिए"; return; }
        const { data: upd, error } = await withBusy(ev.currentTarget, () => sb.from("tests").update({
          title,
          duration_minutes: isPub || durN === 0 ? 99999 : durN,
          passing_percent: passN,
          negative_marking: negN,
          max_attempts: isPub ? 0 : maxN,
          starts_at: stV ? new Date(stV).toISOString() : null,
          ends_at: enV ? new Date(enV).toISOString() : null,
        }).eq("id", t.id).select("id")) || {};
        if (error) { if (errEl) errEl.textContent = friendlyErr(error); return; }
        if (!upd || !upd.length) { if (errEl) errEl.textContent = "बदलाव save नहीं हुआ — अनुमति जाँचें"; return; }
        toast("Test settings अपडेट हो गईं ✅"); renderTests(true);
      };
      document.getElementById("teRecalc-" + t.id).onclick = async (ev) => {
        const res = await withBusy(ev.currentTarget, () => recalcTestMarks(t.id));
        if (!res || res.error) return toast("⚠️ कुल अंक अपडेट नहीं हो पाए: " + friendlyErr(res?.error || "error"), 5500);
        toast(`✅ कुल अंक अपडेट हो गए — ${res.total} marks (${res.count} questions)`);
        renderTests(true);
      };
      const addBox = document.getElementById("teAddBox-" + t.id);
      const addSubj = document.getElementById("teAddSubj-" + t.id);
      const addList = document.getElementById("teAddList-" + t.id);
      const addBtn = document.getElementById("teAddBtn-" + t.id);
      const existingSet = new Set(qids);
      const addSelected = new Set();
      let addLoaded = false;
      const syncAddBtn = () => {
        if (!addBtn) return;
        addBtn.disabled = addSelected.size === 0;
        addBtn.textContent = `➕ Add Selected Questions (${addSelected.size})`;
      };
      const loadAddCandidates = async () => {
        if (!addList) return;
        addList.innerHTML = `<p class="muted my-6">⏳ प्रश्न load हो रहे हैं…</p>`;
        const sid = addSubj ? addSubj.value : "";
        const bank = await fetchPickerQuestions(t.class_id, sid);
        const avail = (bank || []).filter(q => !existingSet.has(q.id));
        addList.innerHTML = avail.length
          ? avail.slice(0, 150).map(q => `<label class="checkrow"><input type="checkbox" class="te-addq" value="${q.id}" ${addSelected.has(q.id) ? "checked" : ""}><span><b>${esc((q.question_text || "").slice(0, 90))}</b><br><span class="muted">${esc(qtypeLabel(q.qtype))} • ${plural(q.marks, "mark", "marks")}</span></span></label>`).join("")
            + (avail.length > 150 ? `<p class="muted my-6">पहले 150 प्रश्न दिख रहे हैं — और देखने के लिए विषय फ़िल्टर चुनें।</p>` : "")
          : `<p class="muted my-6">इस विषय के सभी प्रश्न पहले से इस टेस्ट में जुड़े हैं या Question Bank खाली है।</p>`;
        addList.querySelectorAll(".te-addq").forEach(cb => cb.onchange = () => {
          if (cb.checked) addSelected.add(+cb.value); else addSelected.delete(+cb.value);
          syncAddBtn();
        });
        syncAddBtn();
      };
      if (addBox) addBox.ontoggle = () => { if (addBox.open && !addLoaded) { addLoaded = true; loadAddCandidates(); } };
      if (addSubj) addSubj.onchange = loadAddCandidates;
      if (addBtn) addBtn.onclick = async () => {
        const toAdd = [...addSelected];
        if (!toAdd.length) return;
        const rows = toAdd.map((qid, idx) => ({ test_id: t.id, question_id: qid, sort_order: maxSort + idx + 1 }));
        const { error: insErr } = await withBusy(addBtn, () => sb.from("test_questions").insert(rows)) || {};
        if (insErr) return toast("प्रश्न नहीं जुड़ पाए: " + friendlyErr(insErr), 5000);
        const rec = await recalcTestMarks(t.id);
        if (rec.error) return toast("⚠️ प्रश्न जुड़ गए, पर कुल अंक अपडेट नहीं हुए — कृपया 'Recalculate Marks' दबाएँ।", 6000);
        toast(`✅ ${toAdd.length} प्रश्न जुड़ गए — अब कुल ${rec.total} marks`);
        renderTests(true);
      };
      panel.querySelectorAll("[data-tqdel]").forEach(rb => rb.onclick = async () => {
        const [tid, qid] = rb.dataset.tqdel.split(":").map(Number);
        const q = qById[qid];
        if (!(await taConfirm(`Ye question test se hatayein?\n\n"${(q?.question_text || "").slice(0, 120)}"\n\nQuestion bank me rahega, sirf is test se hatega. Kul ank dobara gine jayenge.`))) return;
        const { data: del, error } = await withBusy(rb, () => sb.from("test_questions").delete().eq("test_id", tid).eq("question_id", qid).select("question_id")) || {};
        if (error) return toast("Error: " + friendlyErr(error));
        if (!del || !del.length) return toast("Question नहीं हटा — अनुमति जाँचें");
        const rec = await recalcTestMarks(tid);
        if (rec.error) return toast("⚠️ Question हट गया पर कुल अंक अपडेट नहीं हुए — कृपया 'Recalculate Marks' दबाएँ।", 6000);
        toast(`Question हट गया ✅ — अब कुल ${rec.total} marks`);
        renderTests(true);
      });
    });
    $app.querySelectorAll("[data-tpreview]").forEach(b => b.onclick = () => previewTest(allTests.find(x => x.id === +b.dataset.tpreview)));
    $app.querySelectorAll("[data-tinst]").forEach(b => b.onclick = async () => {
      const [id, on] = b.dataset.tinst.split(":");
      if (on !== "1") {
        const { count: liveN } = await sb.from("test_attempts").select("id", { count: "exact", head: true }).eq("test_id", +id).eq("status", "in_progress");
        if (liveN && !(await taConfirm(`${liveN} छात्र(ों) का attempt अभी चल रहा है। Practice Mode ON करने से उन्हें उत्तर चुनते ही सही उत्तर दिखने लगेगा।\n\nफिर भी ON करें?`))) return;
      }
      const { data: upd, error } = await sb.from("tests").update({ instant_feedback: on !== "1" }).eq("id", +id).select("id");
      if (error) return toast("Error: " + error.message);
      if (!upd || !upd.length) return toast("बदलाव save नहीं हुआ — अनुमति जाँचें");
      toast(on === "1" ? "⚡ Practice Mode बंद — उत्तर सबमिट के बाद दिखेंगे" : "⚡ Practice Mode चालू — उत्तर चुनते ही व्याख्या दिखेगी");
      renderTests(true);
    });
  }
  $app.querySelectorAll("[data-tstart]").forEach(b => b.onclick = () => {
    const t = allTests.find(x => x.id === +b.dataset.tstart);
    confirmStartTest(t, attemptsOf(t.id));
  });
  $app.querySelectorAll("[data-tresult]").forEach(b => b.onclick = () => {
    const [aid, tid] = b.dataset.tresult.split(":");
    showResult(+aid, allTests.find(x => x.id === +tid));
  });
  $app.querySelectorAll("[data-tsubmitlive]").forEach(b => b.onclick = async () => {
    const [aid, tid] = b.dataset.tsubmitlive.split(":");
    if (!await taConfirm("Saved answers submit कर दें?\n\nइसके बाद यह attempt बंद हो जाएगा और result/explanation दिखेगा। नया attempt फिर शुरू कर सकते हैं।", { okText: "✅ Yes, Submit" })) return;
    b.disabled = true; b.textContent = "⏳ Syncing & Submitting…";
    const syncErr = await taFlushOfflineQueue(+aid);
    if (syncErr) {
      b.disabled = false; b.textContent = "✅ Submit Saved Answers";
      return toast("⚠️ फ़ोन में सेव कुछ उत्तर सर्वर पर सिंक नहीं हो पाए — नेटवर्क जाँचकर दोबारा Submit दबाएँ।", 5000);
    }
    const { error } = await sb.rpc("submit_attempt", { p_attempt_id: +aid });
    if (error && !/already submitted/i.test(error.message || "")) {
      b.disabled = false; b.textContent = "✅ Submit Saved Answers";
      return toast("Submit नहीं हुआ: " + friendlyErr(error), 4500);
    }
    testsDataCache = null;
    taQueueClear(+aid);
    showResult(+aid, allTests.find(x => x.id === +tid));
  });
}

async function renderTestResults(testId) {
  const host = document.getElementById("tResults");
  host.innerHTML = skeletonHTML("list");
  const [attRes, testRes] = await Promise.all([
    sb.from("test_attempts").select("student_id,status,score,max_score,percent,passed,submitted_at,time_taken_seconds").eq("test_id", testId).order("percent", { ascending: false, nullsFirst: false }),
    sb.from("tests").select("title").eq("id", testId).maybeSingle(),
  ]);
  if (attRes.error || testRes.error) {
    host.innerHTML = `<div class="card pol-sec"><h3>🏆 Results</h3><p class="txt-bad-b">⚠️ Results load नहीं हो पाए — ये "किसी ने test नहीं दिया" नहीं है।<br><span class="muted">${esc(friendlyErr(attRes.error || testRes.error))}</span></p><button class="gold w-full" id="resRetry">Retry</button></div>`;
    const rb = document.getElementById("resRetry"); if (rb) rb.onclick = () => renderTestResults(testId);
    return;
  }
  const attempts = attRes.data, testRow = testRes.data;
  // Phase 2: names only for students who took this test (previously all
  // student profiles were downloaded).
  const resStudIds = [...new Set((attempts || []).map(a => a.student_id).filter(Boolean))];
  const { data: studs, error: studErr } = resStudIds.length ? await sb.from("profiles").select("id,full_name").in("id", resStudIds) : { data: [] };
  if (studErr) toast("⚠️ छात्रों के नाम load नहीं हुए — scores सही हैं", 5000);
  const nameOf = (id) => (studs || []).find(s => s.id === id)?.full_name || "Student";
  const testTitle = testRow?.title || "Test";
  const resStatus = (a) => a.status === "in_progress" ? "In Progress" : (a.passed ? "Pass" : "Fail");
  host.innerHTML = `<div class="card pol-sec v45rows">
    <div class="v45-head"><h3>🏆 Results — ${esc(testTitle)}</h3>
      <span style="display:flex; gap:6px"><button class="light small" id="resCsvBtn">⬇ CSV Download</button><button class="light small" id="resPrintBtn">🖨 Print</button></span></div>
    ${(attempts && attempts.length) ? attempts.map(a => `<div class="item"><div>
      <div class="t">${esc(nameOf(a.student_id))}</div>
      <div class="s">${a.status === "in_progress" ? "⏳ Test in progress" : `${new Date(a.submitted_at).toLocaleString("en-IN")} • ${(() => { const mm = Math.round((a.time_taken_seconds || 0) / 60); return mm > 1440 ? "1 din se zyada" : mm >= 60 ? `${Math.floor(mm / 60)} घंटे ${mm % 60} मिनट` : `${mm} min`; })()}`}</div></div>
      ${a.status === "in_progress" ? `<span class="pill gold">LIVE</span>` : `<span class="pill ${a.passed ? "green" : "red"}">${a.score}/${a.max_score} • ${a.percent}%</span>`}
    </div>`).join("") : `<p>No student has taken this test yet.</p>`}
  </div>`;
  document.getElementById("resCsvBtn").onclick = () => {
    const done = (attempts || []).filter(a => a.status !== "in_progress");
    if (!done.length) return toast("No completed results to download");
    downloadCSV("test-results.csv", ["Student", "Test", "Score", "Max Score", "%", "Status", "Submitted", "Time (min)"],
      done.map(a => [nameOf(a.student_id), testTitle, a.score, a.max_score, a.percent, resStatus(a), a.submitted_at ? new Date(a.submitted_at).toLocaleString("en-IN") : "", Math.round((a.time_taken_seconds || 0) / 60)]));
    toast("CSV downloaded ⬇");
  };
  document.getElementById("resPrintBtn").onclick = () => {
    const done = (attempts || []).filter(a => a.status !== "in_progress");
    if (!done.length) return toast("No completed results to print");
    let area = document.getElementById("printArea");
    if (!area) { area = document.createElement("div"); area.id = "printArea"; document.body.appendChild(area); }
    area.innerHTML = `<div class="pq">
      <div class="pq-head"><div class="pq-name">TARGET ACADEMY COACHING CENTRE</div>
        <div class="pq-sub">Manikpur, Gopalganj (Bihar)</div>
        <div class="pq-title">🏆 Test Results — ${esc(testTitle)}</div></div>
      <div class="table-wrap"><table><tr><th>#</th><th>Student</th><th>Score</th><th>%</th><th>Status</th><th>Submitted</th></tr>
      ${done.map((a, i) => `<tr><td>${i + 1}</td><td>${esc(nameOf(a.student_id))}</td><td>${a.score}/${a.max_score}</td><td>${a.percent}%</td><td>${resStatus(a)}</td><td>${a.submitted_at ? new Date(a.submitted_at).toLocaleString("en-IN") : ""}</td></tr>`).join("")}
      </table></div>
      <p class="pq-sub mt-10">Total students: ${done.length} • Printed: ${new Date().toLocaleString("en-IN")}</p>
    </div>`;
    document.body.classList.add("printmode");
    window.print();
    setTimeout(() => document.body.classList.remove("printmode"), 600);
  };
  host.scrollIntoView({ behavior: "smooth" });
}

/* ----- Teacher grading (v64): manually-checked answers ----- */
/* MCQ-multi, short aur descriptive jawab auto-score nahi hote — ye screen
   staff ko pending jawab dikhati hai aur marks dene ka rasta deti hai.
   Marks dene par grade_response RPC student ka total bhi dobara gin deta hai.
   Poore marks = Sahi; kam (aanshik) marks par jawab review me Wrong dikhega
   par marks total me jud jayenge. */
let gradingFilter = "pending";
const gradingTyped = {}; // v98: type kiye marks re-render par na udein
function gradeAnsText(a) {
  if (a === null || a === undefined) return "— (not given)";
  if (Array.isArray(a)) return a.length ? a.map(x => String(x)).join(", ") : "— (not given)";
  if (typeof a === "object") return JSON.stringify(a);
  return String(a);
}
async function renderGrading() {
  if (!isStaff()) { $app.innerHTML = `<div class="card"><p>Staff only.</p></div>`; return; }
  $app.innerHTML = skeletonHTML("list");
  const { data: rows, error } = await sb.rpc("get_pending_grading", { p_status: gradingFilter });
  if (error) { $app.innerHTML = `<div class="card"><p>Error: ${esc(error.message)}</p></div>`; return; }
  const list = rows || [];
  $app.innerHTML = `
    <div class="card">
      <h3 class="mt-0">✏️ Grading — ${gradingFilter === "pending" ? "Pending" : "Graded"}</h3>
      <p class="muted">Short और descriptive जवाब यहाँ Pending में जाँचे जाते हैं। MCQ-multi अपने-आप auto-score होकर Graded टैब में दिखते हैं (जहाँ आप चाहें तो आंशिक अंक दे सकते हैं)। Marks देने के बाद छात्र का total अपने आप update हो जाएगा।</p>
      <div class="mtabs">
        <button class="chip ${gradingFilter === "pending" ? "on" : ""}" data-gf="pending">⏳ Pending</button>
        <button class="chip ${gradingFilter === "graded" ? "on" : ""}" data-gf="graded">✅ Graded</button>
      </div>
    </div>
    ${list.length ? list.map((r, i) => `
    <div class="card">
      <div class="t">${esc(r.student_name || "Student")} • ${esc(r.test_title)}</div>
      <div class="s">${r.submitted_at ? new Date(r.submitted_at).toLocaleString("en-IN") : ""} • ${esc(qtypeLabel(r.qtype))} • ${plural(r.q_marks, "mark", "marks")}${r.is_correct !== null ? ` • अभी: ${plural(r.marks_awarded, "mark", "marks")}` : ""}</div>
      <div style="margin-top:10px; font-weight:700">Q. ${esc(r.question_text)}</div>
      ${Array.isArray(r.options) && r.options.length ? `<div class="mt-sm">${r.options.map(o => `<div style="padding:8px 10px; border-radius:10px; border:1.5px solid var(--line); background:var(--card2); margin-top:6px"><b>${esc(o.key)}.</b> ${esc(o.text)}</div>`).join("")}</div>` : ""}
      <div style="margin-top:10px; padding:10px 12px; border-radius:10px; background:var(--goldsoft); border:1.5px solid var(--gold); color:var(--ink)"><b>छात्र का जवाब:</b> ${esc(gradeAnsText(r.my_answer))}</div>
      ${r.model_answer ? `<div style="margin-top:8px; padding:10px 12px; border-radius:10px; background:var(--ok-soft); border:1.5px solid var(--ok); color:var(--ink)"><b>Model answer:</b> ${esc(gradeAnsText(r.model_answer))}</div>` : `<div style="margin-top:8px; padding:10px 12px; border-radius:10px; background:var(--bad-soft); border:1.5px solid var(--bad); color:var(--ink)"><b>⚠️ Model answer set नहीं है</b> — अपने विवेक से marks दें और Question Bank में model answer जोड़ दें।</div>`}
      ${r.explanation ? `<div class="expl-box">💡 <b>Explanation:</b> ${esc(r.explanation)}</div>` : ""}
      <div class="row" style="margin-top:12px; gap:8px; flex-wrap:wrap; align-items:center">
        <input type="number" id="gr-marks-${i}" min="0" max="${r.q_marks}" step="0.5" value="${r.is_correct !== null ? r.marks_awarded : (gradingTyped[r.attempt_id + ":" + r.question_id] ?? "")}" placeholder="0–${r.q_marks}" style="width:110px">
        <span class="muted">/ ${plural(r.q_marks, "mark", "marks")}</span>
        <button class="light small" data-gr-full="${i}">✅ Full marks</button>
        <button class="light small" data-gr-zero="${i}">❌ 0 marks</button>
        <button class="gold small" data-gr-save="${i}" ${r.is_correct === null && !(gradingTyped[r.attempt_id + ":" + r.question_id] ?? "") ? "disabled" : ""}>💾 Save marks</button>
      </div>
      <p class="muted mt-sm">पूरे marks = सही ✅, आंशिक marks = Partial 🟡 (कुल अंकों में जुड़ेंगे), 0 marks = गलत ❌।</p>
    </div>`).join("") : `<div class="card"><p class="muted">${gradingFilter === "pending" ? "कोई pending लिखित जवाब नहीं है — जब कोई छात्र short या descriptive जवाब देगा, तो वह यहाँ दिखेगा।" : "अभी कोई graded जवाब नहीं है।"}</p></div>`}`;
  $app.querySelectorAll("[data-gf]").forEach(b => b.onclick = () => { gradingFilter = b.dataset.gf; renderGrading(); });
  list.forEach((r, i) => {
    const inp = document.getElementById(`gr-marks-${i}`);
    const saveBtn = $app.querySelector(`[data-gr-save="${i}"]`);
    let grSaving = false; // v99: save ke beech button dobara enable na ho
    const syncSave = () => { const v = inp.value.trim(); gradingTyped[r.attempt_id + ":" + r.question_id] = v;
      const m = Number(v); saveBtn.disabled = grSaving || v === "" || isNaN(m) || m < 0 || m > Number(r.q_marks); };
    inp.oninput = syncSave; syncSave();
    $app.querySelector(`[data-gr-full="${i}"]`).onclick = () => { inp.value = r.q_marks; syncSave(); };
    $app.querySelector(`[data-gr-zero="${i}"]`).onclick = () => { inp.value = 0; syncSave(); };
    $app.querySelector(`[data-gr-save="${i}"]`).onclick = async (e) => {
      if (grSaving) return;
      const btn = e.currentTarget;
      const m = inp.value.trim() === "" ? NaN : Number(inp.value);
      if (isNaN(m) || m < 0 || m > Number(r.q_marks)) { toast(`Marks 0 से ${r.q_marks} के बीच होने चाहिए`); return; }
      grSaving = true; btn.disabled = true; btn.textContent = "Saving…";
      const { data, error } = await sb.rpc("grade_response", { p_attempt_id: r.attempt_id, p_question_id: r.question_id, p_marks: m });
      if (error) { grSaving = false; toast("Error: " + friendlyErr(error)); btn.textContent = "💾 Save marks"; syncSave(); return; }
      const t = data && data[0];
      if (!t) { grSaving = false; toast("⚠️ Marks save नहीं हुए — server से जवाब खाली आया, दोबारा try करें", 5500); btn.textContent = "💾 Save marks"; syncSave(); return; }
      toast(`✅ Marks save हो गए — नया total: ${t.score}/${t.max_score} (${t.percent}%)`);
      delete gradingTyped[r.attempt_id + ":" + r.question_id];
      renderGrading(); // baaki typed marks gradingTyped se wapas bhar jayenge
    };
  });
}

/* ----- Staff preview of a test (questions + answers, no attempt created) ----- */
async function previewTest(test) {
  if (!test) return;
  $app.innerHTML = skeletonHTML("list");
  curView = "preview"; hidePageHead();
  try { history.pushState({ view: "preview" }, ""); } catch (e) {}
  const { data: tqs, error: tqErr } = await sb.from("test_questions").select("question_id, sort_order, marks").eq("test_id", test.id).order("sort_order");
  if (tqErr) { showLoadError("👁 Preview", () => previewTest(test), tqErr); return; }
  const ids = (tqs || []).map(x => x.question_id);
  if (!ids.length) { $app.innerHTML = `<div class="card"><p>This test has no questions yet.</p><button class="light" id="pv_back">← Back to Tests</button></div>`; document.getElementById("pv_back").onclick = () => { tab = "tests"; renderShell(); }; return; }
  const { data: qs, error: qsErr } = await sb.from("questions").select("id,question_text,image_path,options,correct_answer,explanation,qtype,marks,ta_match_layout").in("id", ids);
  if (qsErr) { showLoadError("👁 Preview", () => previewTest(test), qsErr); return; }
  const byId = {}; (qs || []).forEach(q => byId[q.id] = q);
  const tqMarks = {}; (tqs || []).forEach(x => { if (x.marks != null) tqMarks[x.question_id] = x.marks; });
  const ordered = ids.map(id => byId[id]).filter(Boolean).map(q => ({ ...q, marks: tqMarks[q.id] ?? q.marks }));
  const previewTotal = ordered.reduce((sum, q) => sum + (+q.marks || 0), 0);
  $app.innerHTML = `
    <div class="card">
      <button class="light small" id="pv_back">← Back to Tests</button>
      <h3 style="margin-top:10px">👁 ${esc(test.title)}</h3>
      <p class="muted">${esc((myClasses.find(c => c.id === test.class_id) || {}).name || "")} • ⏱ ${isUnlimitedTime(test.duration_minutes) ? "Unlimited time" : `${test.duration_minutes} min`} • ${previewTotal} marks${+test.total_marks !== previewTotal ? ` (test total me ${test.total_marks} likha hai — mel nahi kha raha)` : ""} • ${ordered.length} questions • ${esc(test.status)}${test.starts_at || test.ends_at ? ` • 🕒 ${test.starts_at ? "Starts " + new Date(test.starts_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}${test.starts_at && test.ends_at ? " – " : ""}${test.ends_at ? "Ends " + new Date(test.ends_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}` : ""}</p>
      <p class="muted">This is for checking only — no attempt is created here and no result is saved. The correct answer is shown in green.</p>
    </div>
    ${ordered.map((q, i) => {
      const opts = Array.isArray(q.options) ? q.options : [];
      const corr = Array.isArray(q.correct_answer) ? q.correct_answer.map(String) : [];
      if (isMatchQ(q)) {
        return `<div class="card">
        <div class="t">Question ${i + 1}. Match the following — ${esc(matchLabel(q))}</div>
        <div class="s">${esc(q.qtype)} • ${q.marks} marks • Match layout</div>
        ${questionImageHTML(q.image_path)}
        ${opts.map((o, oi) => `<div style="margin-top:8px; padding:10px 12px; border-radius:10px; border:1.5px solid ${corr.includes(String(o.key)) ? "var(--ok)" : "var(--line)"}; background:${corr.includes(String(o.key)) ? "var(--ok-soft)" : "var(--card)"}"><b>(${"abcdefgh"[oi] || esc(String(o.key).toLowerCase())})</b> ${esc(o.text)} ${corr.includes(String(o.key)) ? "✅" : ""}</div>`).join("")}
        ${q.explanation ? `<p class="muted mt-sm">💡 ${esc(q.explanation)}</p>` : ""}
      </div>`;
      }
      return `<div class="card">
        <div class="t">Question ${i + 1}. ${esc(q.question_text)}</div>
        <div class="s">${esc(q.qtype)} • ${q.marks} marks</div>
        ${questionImageHTML(q.image_path)}
        ${opts.length ? opts.map(o => `<div style="margin-top:8px; padding:10px 12px; border-radius:10px; border:1.5px solid ${corr.includes(String(o.key)) ? "var(--ok)" : "var(--line)"}; background:${corr.includes(String(o.key)) ? "var(--ok-soft)" : "var(--card)"}"><b>${esc(o.key)}.</b> ${esc(o.text)} ${corr.includes(String(o.key)) ? "✅" : ""}</div>`).join("")
          : (corr.length ? `<div style="margin-top:8px; padding:10px 12px; border-radius:10px; background:var(--ok-soft); border:1.5px solid var(--ok)"><b>Answer:</b> ${esc(corr.join(", "))}</div>` : "")}
        ${q.explanation ? `<p class="muted mt-sm">💡 ${esc(q.explanation)}</p>` : ""}
      </div>`;
    }).join("")}
    <div class="card"><button class="light w-full" id="pv_back2">← Back to Tests</button></div>`;
  document.getElementById("pv_back").onclick = () => { tab = "tests"; renderShell(); };
  document.getElementById("pv_back2").onclick = () => { tab = "tests"; renderShell(); };
  window.scrollTo({ top: 0 });
}

/* ----- Taking a test ----- */
/* Shuffle (v50, owner's order): every attempt gets its own question order and
   option order. Seeded by the attempt id, so resuming the SAME attempt keeps
   the same arrangement, while every new attempt is arranged differently.
   Options keep their original keys, so saved answers and scoring are unaffected;
   only the display order (and the letter badge, which follows position) changes. */
function attemptRng(seed) {
  let t = (Number(seed) || 1) >>> 0;
  return function () {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffleArr(arr, rnd) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function shuffleForAttempt(qs, attemptId) {
  const rnd = attemptRng((Number(attemptId) * 2654435761) % 4294967296 || 1);
  const out = (qs || []).map(q => {
    const c = { ...q };
    if (Array.isArray(q.options) && q.options.length > 1 &&
        (q.qtype === "mcq_single" || q.qtype === "mcq_multi" || q.qtype === "true_false")) {
      // v96: option order sirf attempt+question se — revisit/resume par wahi
      // kram, question-order badalne se options nahi badalte.
      const qrnd = attemptRng(((Number(attemptId) * 2654435761) ^ (Number(q.question_id || q.id || 0) * 40503)) % 4294967296 || 1);
      c.options = shuffleArr(q.options, qrnd);
    }
    return c;
  });
  const keyOf = (q) => isMatchQ(q) ? "match"
    : (q.qtype === "mcq_single" || q.qtype === "mcq_multi") ? "mcq"
    : q.qtype === "fill_blank" ? "fill"
    : q.qtype === "true_false" ? "tf" : "short";
  const res = [];
  let i = 0;
  while (i < out.length) {
    let j = i;
    while (j < out.length && keyOf(out[j]) === keyOf(out[i])) j++;
    res.push(...shuffleArr(out.slice(i, j), rnd));
    i = j;
  }
  return res;
}
// Unlimited time sentinel: 99999 minutes in the DB means "no deadline".
// New code treats 0 and >=10000 as unlimited, and OLD cached app versions
// also survive it (their timer would run ~69 days instead of expiring
// instantly, which is what duration 0 did in old code: started_at + 0).
function isUnlimitedTime(d) { return !d || d >= 10000; }

/* v87 Phase 1: offline answer queue (localStorage). Har jawab pehle phone
   me save hota hai, server sync background me; net wapas aate hi pending
   jawab apne aap sync ho jate hain. Reload par local jawab restore hote hain. */
function taQueueKey(attemptId) { return "ta_ans_" + attemptId; }
function taQueueLoad(attemptId) {
  try { return JSON.parse(localStorage.getItem(taQueueKey(attemptId)) || "{}") || {}; } catch (e) { return {}; }
}
function taQueueStore(attemptId, qid) {
  if (!run) return;
  try {
    const q = taQueueLoad(attemptId);
    q[qid] = { answer: run.answers.get(qid) ?? null, review: run.review.has(qid), pending: !(run.synced && run.synced.has(qid)), ts: Date.now() };
    localStorage.setItem(taQueueKey(attemptId), JSON.stringify(q));
  } catch (e) {
    if (!taQueueStore._warned) { taQueueStore._warned = true;
      toast("⚠️ Phone storage bhar gaya hai — jawab phone me save nahi ho pa raha. Internet on rakhein taaki jawab server par jaye.", 6000); }
  }
}
function taQueueClear(attemptId) { try { localStorage.removeItem(taQueueKey(attemptId)); } catch (e) {} }
async function taFlushOfflineQueue(attemptId) {
  const q = taQueueLoad(attemptId);
  const pendingEntries = Object.entries(q).filter(([, row]) => row && row.pending);
  if (!pendingEntries.length) return null;
  const rows = pendingEntries.map(([qid, row]) => ({
    attempt_id: attemptId,
    question_id: +qid,
    answer: row.answer ?? null,
    marked_for_review: !!row.review,
    answered_at: new Date(row.ts || Date.now()).toISOString(),
  }));
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(600 * attempt);
    try {
      const { error } = await sb.from("attempt_responses")
        .upsert(rows, { onConflict: "attempt_id,question_id" })
        .abortSignal(taTimeout(25000));
      if (!error) return null;
      if (/locked after feedback|already submitted/i.test(error.message || "")) return null;
      if (attempt === 2) return error;
    } catch (e) { if (attempt === 2) return e; }
  }
  return null;
}
async function taSyncPending() {
  if (!run || !navigator.onLine) return;
  const q = taQueueLoad(run.attempt.id);
  const pending = Object.keys(q).filter(qid => q[qid] && q[qid].pending);
  for (let i = 0; i < pending.length; i += 6) {
    await Promise.all(pending.slice(i, i + 6).map(qid => saveAnswer(+qid, true)));
  }
}
window.addEventListener("online", () => { taSyncPending(); });
function taAttemptEndsAt(test, attempt) {
  const durEnd = isUnlimitedTime(test.duration_minutes) ? null : new Date(attempt.started_at).getTime() + test.duration_minutes * 60000;
  const schedEnd = test.ends_at ? new Date(test.ends_at).getTime() : null;
  if (durEnd && schedEnd) return Math.min(durEnd, schedEnd);
  return durEnd || schedEnd;
}
/* v87: start confirm screen — attempt/timer confirm ke BAAD hi shuru hota hai */
function confirmStartTest(test, myAttempts) {
  const submitted = (myAttempts || []).filter(a => a.status !== "in_progress");
  const live = (myAttempts || []).find(a => a.status === "in_progress");
  const expired = live && taAttemptEndsAt(test, live) && taAttemptEndsAt(test, live) <= Date.now();
  const left = test.max_attempts ? Math.max(0, test.max_attempts - submitted.length) : null;
  const ov = document.createElement("div");
  ov.className = "pal-overlay";
  ov.innerHTML = `<div class="pal-sheet">
    <div class="pal-head"><b>📝 ${esc(test.title)}</b><button class="light small" id="csClose">✕</button></div>
    <div class="drow"><span class="dl">Mode</span><span class="dv">${test.instant_feedback ? "⚡ Practice — उत्तर चुनते ही सही/गलत + व्याख्या (multi-select में Check Answer दबाने के बाद)" : "🎓 Exam — सही उत्तर Submit के बाद दिखेंगे"}</span></div>
    <div class="drow"><span class="dl">Questions</span><span class="dv" id="csQCount">…</span></div>
    <div class="drow"><span class="dl">Total Marks</span><span class="dv">${test.total_marks}</span></div>
    <div class="drow"><span class="dl">Time</span><span class="dv">${isUnlimitedTime(test.duration_minutes) ? "Unlimited" : test.duration_minutes + " min"}</span></div>
    <div class="drow"><span class="dl">Attempts</span><span class="dv">${test.max_attempts ? `${submitted.length}/${test.max_attempts} उपयोग हुए • ${left} बचे` : "Unlimited"}</span></div>
    ${test.passing_percent != null ? `<div class="drow"><span class="dl">Pass</span><span class="dv">${test.passing_percent}%</span></div>` : ""}
    ${+test.negative_marking ? `<div class="drow"><span class="dl">Negative marking</span><span class="dv">−${test.negative_marking} हर गलत उत्तर पर</span></div>` : ""}
    ${expired ? `<p class="muted">⏰ आपका पिछला attempt समय खत्म होने से रुका था — शुरू करने पर वह पहले जमा (submit) हो जाएगा, फिर नया attempt मिलेगा।</p>`
      : live ? `<p class="muted">▶ आपका attempt पहले से चल रहा है — वहीं से आगे बढ़ेंगे, timer वही रहेगा।</p>`
      : test.instant_feedback
        ? `<p class="muted">Timer <b>Start</b> दबाने के बाद ही चलेगा। प्रश्न skip कर सकते हैं, review के लिए mark कर सकते हैं — लेकिन Practice में पहला उत्तर ही final होगा, बदला नहीं जा सकेगा।</p>`
        : `<p class="muted">Timer <b>Start</b> दबाने के बाद ही चलेगा। प्रश्न skip कर सकते हैं, review के लिए mark कर सकते हैं, और Submit से पहले उत्तर बदल सकते हैं।</p>`}
    <button class="gold w-full mt-10" id="csGo">${expired ? "Submit Previous & Start New" : live ? "▶ Continue Test" : submitted.length ? "🔁 Start Retake" : "▶ Start Test"}</button>
    <button class="light w-full mt-sm" id="csCancel">Cancel</button>
  </div>`;
  document.body.appendChild(ov);
  const close = () => ov.remove();
  ov.querySelector("#csClose").onclick = close;
  ov.querySelector("#csCancel").onclick = close;
  ov.onclick = (e) => { if (e.target === ov) close(); };
  sb.from("test_questions").select("question_id", { count: "exact", head: true }).eq("test_id", test.id)
    .then(({ count }) => { const el = ov.querySelector("#csQCount"); if (el) el.textContent = (count != null && count > 0 ? count : test.total_marks); })
    .catch(() => {});
  ov.querySelector("#csGo").onclick = async () => {
    close();
    if (expired) {
      toast("⏰ पिछला attempt जमा हो रहा है…");
      await taFlushOfflineQueue(live.id);
      const { error } = await sb.rpc("submit_attempt", { p_attempt_id: live.id });
      if (error && !/already submitted/i.test(error.message || "")) { toast("पिछला attempt जमा नहीं हुआ: " + friendlyErr(error), 4500); return; }
      testsDataCache = null;
      taQueueClear(live.id);
      showResult(live.id, test);
      return;
    }
    startTest(test, myAttempts);
  };
}
/* v88: reveal ek-ek karke, retry ke saath. Parallel reveal DB ke
   try-lock se takra kar chup-chaap fail ho jata tha — explanation gayab
   aur jawab lock lagta tha. */
async function revealWithRetry(attemptId, qid) {
  for (let i = 0; i < 3; i++) {
    if (i > 0) await sleep(500 * i);
    const { data, error } = await sb.rpc("reveal_answer", { p_attempt_id: attemptId, p_question_id: qid });
    if (!error && data && data[0]) return data[0];
  }
  return null;
}
let startingTest = false;
async function startTest(test, myAttempts) {
  // Guard against double-taps creating duplicate in_progress attempts
  // (seen in the DB: pairs of attempts 1 second apart for the same test).
  if (startingTest) return;
  startingTest = true;
  try {
  if (test.starts_at && Date.now() < new Date(test.starts_at).getTime()) { toast("⏳ यह test " + new Date(test.starts_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + " से शुरू होगा"); return; }
  if (test.ends_at && Date.now() > new Date(test.ends_at).getTime()) { toast("⛔ इस test का समय ख़त्म हो गया"); return; }
  let attempt = (myAttempts || []).find(a => a.status === "in_progress");
  if (attempt && taAttemptEndsAt(test, attempt) && taAttemptEndsAt(test, attempt) <= Date.now()) {
    // v87: expired attempt student ko lock nahi karega — pehle use server
    // par finalize karo (saved jawabon se), phir result dikhao.
    await taFlushOfflineQueue(attempt.id);
    const { error: exErr } = await sb.rpc("submit_attempt", { p_attempt_id: attempt.id });
    if (exErr && !/already submitted/i.test(exErr.message || "")) return toast("पिछला attempt जमा नहीं हुआ: " + friendlyErr(exErr), 4500);
    testsDataCache = null;
    taQueueClear(attempt.id);
    showResult(attempt.id, test);
    return;
  }
  if (!attempt) {
    const doneCount = (myAttempts || []).filter(a => a.status !== "in_progress").length;
    if (test.max_attempts && doneCount >= test.max_attempts) return toast("इस test के सभी attempts पूरे हो गए हैं");
    const { data, error } = await sb.from("test_attempts").insert({ test_id: test.id, student_id: me.id }).select().single();
    if (error) return toast("Error: " + friendlyErr(error));
    attempt = data;
  }
  // v93: sawal + saved jawab + subject naam EK saath (pehle 3 round-trip)
  const [qsRes, savedRes, subjName] = await Promise.all([
    sb.rpc("get_test_questions_v2", { p_test_id: test.id }),
    sb.from("attempt_responses").select("question_id,answer,marked_for_review,ta_feedback_revealed").eq("attempt_id", attempt.id),
    subjectNameOf(test.subject_id),
  ]);
  const { data: qs, error } = qsRes;
  if (error) return toast("Questions नहीं मिले: " + friendlyErr(error));
  if (!qs || !qs.length) return toast("⚠️ इस टेस्ट में अभी कोई प्रश्न नहीं है", 4500);
  let saved = savedRes.data;
  if (savedRes.error) {
    // Column kabhi na mile to purana select — test khulna kabhi na ruke.
    const retry = await sb.from("attempt_responses").select("question_id,answer,marked_for_review").eq("attempt_id", attempt.id);
    if (retry.error) return toast("⚠️ आपके पहले से सेव उत्तर लोड नहीं हो पाए — नेटवर्क जाँचकर दोबारा Continue दबाएँ: " + friendlyErr(retry.error), 5500);
    saved = retry.data;
  }
  run = {
    test, attempt, qs: test.shuffle_questions === false ? (qs || []).map(q => ({ ...q })) : shuffleForAttempt(qs || [], attempt.id), idx: 0, screen: "run", subjName,
    answers: new Map((saved || []).map(r => [r.question_id, r.answer])),
    review: new Set((saved || []).filter(r => r.marked_for_review).map(r => r.question_id)),
    synced: new Set((saved || []).map(r => r.question_id)),
    cleared: new Set(),
    feedback: new Map(),
    revealed: new Set((saved || []).filter(r => r.ta_feedback_revealed).map(r => r.question_id)),
    endsAt: (() => {
      const durEnd = isUnlimitedTime(test.duration_minutes) ? null : new Date(attempt.started_at).getTime() + test.duration_minutes * 60000;
      const schedEnd = test.ends_at ? new Date(test.ends_at).getTime() : null;
      if (durEnd && schedEnd) return Math.min(durEnd, schedEnd);
      return durEnd || schedEnd;
    })(),
    timer: null,
    // v117: sirf active samay — Save & Exit ke baad ka ruka samay nahi ginega
    activeBase: (() => { try { return Math.max(0, parseInt(localStorage.getItem("ta_active_" + attempt.id) || "0", 10) || 0); } catch (e) { return 0; } })(),
    activeSince: Date.now(),
  };
  // v87: phone me save (offline) jawab restore karo — local copy server se nayi hai
  const localQ = taQueueLoad(attempt.id);
  Object.keys(localQ).forEach(qid => {
    const row = localQ[qid]; if (!row) return;
    if (row.answer === null || row.answer === undefined) { run.answers.delete(+qid); run.cleared.add(+qid); } else run.answers.set(+qid, row.answer);
    if (row.review) run.review.add(+qid); else run.review.delete(+qid);
    if (row.pending) run.synced.delete(+qid);
  });
  taSyncPending();
  // v96: resume wahi question jahan chhoda tha (localStorage), warna pehla
  // bina-jawab wala question.
  try {
    // v117: Continue par agla bina-jawab wala question khule (aakhri
    // answered nahi); sab answered hon to jahan chhoda tha wahi.
    const firstOpen = run.qs.findIndex(x => { const a = run.answers.get(x.question_id); return !(a && a[0] != null && String(a[0]).trim() !== ""); });
    if (firstOpen >= 0) run.idx = firstOpen;
    else {
      const lastIdx = parseInt(localStorage.getItem("ta_lastq_" + attempt.id) || "", 10);
      if (Number.isInteger(lastIdx) && lastIdx >= 0 && lastIdx < run.qs.length) run.idx = lastIdx;
    }
  } catch (e) {}
  testsDataCache = null; // attempt haal badal gaya
  window.__taRunActive = true;
  curView = "run"; hidePageHead();
  try { history.pushState({ view: "run" }, ""); } catch (e) {}
  renderRun();
  window.scrollTo({ top: 0 });
  run.timer = setInterval(tickTimer, 500); tickTimer();
  // v93: practice resume par explanation background me — pehle har
  // jawab ke liye sequential reveal RPC test khulne se pehle hota tha
  // (50 jawab = 50 round-trip). Ab ek bulk RPC; migration na ho to
  // purana sequential rasta, lekin test screen pehle dikh jati hai.
  if (test.instant_feedback) {
    const answeredMcq = run.qs.filter(x => ["mcq_single","mcq_multi","true_false","fill_blank"].includes(x.qtype) && (x.qtype !== "mcq_multi" || run.revealed.has(x.question_id)) && run.answers.has(x.question_id) && run.answers.get(x.question_id) !== null);
    if (answeredMcq.length) (async () => {
      const attId = attempt.id;
      let got = null;
      try {
        const { data, error } = await sb.rpc("reveal_answers_bulk", { p_attempt_id: attId, p_question_ids: answeredMcq.map(x => x.question_id) });
        if (!error && Array.isArray(data)) got = data;
      } catch (_) {}
      if (got) {
        got.forEach(r => { if (run && run.attempt.id === attId) run.feedback.set(r.question_id, r); });
      } else {
        for (const x of answeredMcq) {
          if (!run || run.attempt.id !== attId) return;
          const fb = await revealWithRetry(attId, x.question_id);
          if (fb && run && run.attempt.id === attId) run.feedback.set(x.question_id, fb);
        }
      }
      if (run && run.attempt.id === attId && curView === "run") renderRun();
    })();
  }
  } finally { startingTest = false; }
}
function activeSeconds() {
  if (!run) return 0;
  return Math.max(0, (run.activeBase || 0) + Math.floor((Date.now() - (run.activeSince || Date.now())) / 1000));
}
function persistActive() {
  if (!run) return;
  try { localStorage.setItem("ta_active_" + run.attempt.id, String(activeSeconds())); } catch (e) {}
}
function tickTimer() {
  if (!run) return;
  // Unlimited time: duration 0 (or null) means no deadline at all — never
  // auto-submit, so resuming an old attempt can no longer score 0 instantly.
  if (!run.endsAt) {
    const el = document.getElementById("tTimer");
    const s = activeSeconds();
    try { localStorage.setItem("ta_active_" + run.attempt.id, String(s)); } catch (e) {}
    if (el) {
      el.textContent = `⏱ ${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")} • Unlimited`;
    }
    return;
  }
  const left = run.endsAt - Date.now();
  const el = document.getElementById("tTimer");
  if (el) {
    const s = Math.max(0, Math.floor(left / 1000));
    el.textContent = `⏱ ${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
    el.classList.toggle("low", left < 60000);
  }
  if (left <= 0 && !submitting && !finishingTest) finishTest(true);
}
const saveChains = new Map();
function saveAnswer(qid, quiet) {
  // v92: sirf SAME question ke save ek-ek karke (purana jawab naye ko
  // overwrite na kare); alag questions parallel save hote hain. v90 ki
  // ek global chain se kamzor net par saare jawab line me atak jate the
  // aur Submit 10-15 minute tak latka rehta tha.
  const prev = saveChains.get(qid) || Promise.resolve();
  const job = () => saveAnswerNow(qid, quiet);
  const p = prev.then(job, job);
  saveChains.set(qid, p.catch(() => {}));
  return p;
}
function taTimeout(ms) {
  try { return AbortSignal.timeout(ms); } catch (e) { return undefined; }
}
async function saveAnswerNow(qid, quiet) {
  if (!run) return null;
  const attId = run.attempt.id;
  const ansSnap = run.answers.get(qid) ?? null;
  const revSnap = run.review.has(qid);
  const snapKey = answerSnapKey(ansSnap, revSnap);
  taQueueStore(attId, qid);
  // v66: kamzor network par ek hi blip se save fail na ho — 3 baar retry
  // (backoff ke saath). Sirf teeno fail hone par hi error wapas do.
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(600 * attempt + Math.random() * 400);
    if (!run || run.attempt.id !== attId) return null;
    try {
      const { error } = await sb.from("attempt_responses").upsert({
        attempt_id: attId, question_id: qid,
        answer: ansSnap,
        marked_for_review: revSnap,
        answered_at: new Date().toISOString(),
      }, { onConflict: "attempt_id,question_id" }).abortSignal(taTimeout(20000));
      if (!error) {
        if (!run || run.attempt.id !== attId) return null;
        // Only mark synced if the student didn't change this answer while the request was in flight.
        if (answerSnapKey(run.answers.get(qid) ?? null, run.review.has(qid)) === snapKey) {
          run.synced.add(qid);
          if (run.cleared) run.cleared.delete(qid);
          taQueueStore(attId, qid);
        }
        return null;
      }
      lastErr = error;
      if (/locked after feedback/i.test(error.message || "")) break; // v87: migration pending — retry bekaar hai
    } catch (e) { lastErr = e; }
  }
  if (!quiet && !/locked after feedback/i.test((lastErr && lastErr.message) || ""))
    toast("उत्तर phone में save है, network आते ही sync होगा 📴");
  return lastErr;
}
// Submit se pehle local me maujood saare jawab dobara DB me save karo.
// Agar koi bhi save fail ho, submit roko — warna jawab khamoshi me
// kho jayenge aur score phir 0 banega (Kajal, attempt 50, 28 Oct).
async function flushAllAnswers() {
  if (!run) return null;
  const attId = run.attempt.id;
  // v66: pehle 64 jawab EK-KE-BAAD-EK save hote the — slow network par
  // 64 round trips me se ek bhi fail hota to submit ruk jata tha.
  // Ab 6-6 parallel save hote hain (har ek me retry bhi hai), isliye
  // submit bahut tez aur bahut kam fail hoga.
  const qids = [...new Set([...run.answers.keys(), ...(run.cleared || []), ...(run.review || [])])].filter(qid => {
    if (run.synced && run.synced.has(qid)) return false; // pehle se server par hai — deadline par dobara save hi atakata tha
    if (run.cleared && run.cleared.has(qid) && !run.answers.has(qid)) return true; // hataya gaya jawab DB se bhi hatana hai
    if (run.review && run.review.has(qid)) return true; // unanswered question marked for review bhi server par save ho
    const a = run.answers.get(qid);
    return a !== undefined && a !== null && a[0] !== undefined && a[0] !== null && String(a[0]).trim() !== "";
  });
  if (!qids.length) return null;
  // v92: saare bache jawab EK bulk upsert me — pehle har jawab alag
  // request tha, kamzor net par 50-100 request = 10-15 minute.
  const snapByQid = new Map();
  const rows = qids.map(qid => {
    const ansSnap = run.answers.get(qid) ?? null;
    const revSnap = run.review.has(qid);
    snapByQid.set(qid, answerSnapKey(ansSnap, revSnap));
    return {
      attempt_id: attId, question_id: qid,
      answer: ansSnap,
      marked_for_review: revSnap,
      answered_at: new Date().toISOString(),
    };
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(700 * attempt);
    if (!run || run.attempt.id !== attId) return null;
    try {
      const { error } = await sb.from("attempt_responses")
        .upsert(rows, { onConflict: "attempt_id,question_id" })
        .abortSignal(taTimeout(30000));
      if (!error) {
        if (!run || run.attempt.id !== attId) return null;
        qids.forEach(qid => {
          if (answerSnapKey(run.answers.get(qid) ?? null, run.review.has(qid)) === snapByQid.get(qid)) {
            run.synced.add(qid);
            if (run.cleared) run.cleared.delete(qid);
            taQueueStore(attId, qid);
          }
        });
        return null;
      }
      if (attempt === 2) {
        // bulk fail — ek-ek karke 6 parallel try karo, taaki ek kharab
        // row baaki jawabon ko na roke
        let firstErr = null;
        for (let i = 0; i < qids.length; i += 6) {
          const errs = await Promise.all(qids.slice(i, i + 6).map(qid => saveAnswer(qid, true)));
          const e = errs.find(Boolean);
          if (e && !firstErr) firstErr = e;
        }
        return firstErr;
      }
    } catch (e) { if (attempt === 2) return e; }
  }
  return null;
}
function runAnsweredCount() {
  if (!run) return 0;
  return run.qs.filter(x => {
    const a = run.answers.get(x.question_id);
    return a !== undefined && a !== null && a[0] !== undefined && a[0] !== null && String(a[0]).trim() !== "";
  }).length;
}
function updateRunMeta() {
  if (!run) return;
  const n = runAnsweredCount(), total = run.qs.length;
  const c = document.getElementById("runCount");
  if (c) c.textContent = `${n} of ${total} answered`;
  const pos = document.getElementById("runPos");
  if (pos) pos.textContent = `प्रश्न ${run.idx + 1} / ${total}`;
  const bar = document.getElementById("runProg");
  if (bar) bar.style.width = (total ? (n / total) * 100 : 0) + "%";
  // v128: List button ki ginti bhi turant — pehle jawab dene ke baad
  // button purani ginti dikhata tha, agle question par jaane se theek hoti thi.
  const pal = document.getElementById("qPal");
  if (pal) pal.textContent = `🔢 List — Answered ${n}/${total}`;
}
function qAnswered(q) {
  const a = run.answers.get(q.question_id);
  return a !== undefined && a !== null && a[0] !== undefined && a[0] !== null && String(a[0]).trim() !== "";
}
function palGridHTML() {
  const visited = run.visited || new Set();
  const skipped = run.qs.filter((q, i) => !qAnswered(q) && visited.has(q.question_id) && i !== run.idx).length; // v117: current question skipped nahi
  const untouched = run.qs.length - run.qs.filter(qAnswered).length - skipped;
  return `<div class="pal-grid">${run.qs.map((q, i) => {
    const cls = ["pal-btn", qAnswered(q) ? "ans" : (visited.has(q.question_id) && i !== run.idx) ? "skp" : "", run.review.has(q.question_id) ? "mk" : "", i === run.idx ? "cur" : ""].join(" ");
    return `<button class="${cls}" data-pal="${i}">${i + 1}${run.review.has(q.question_id) ? `<span class="pal-dot"></span>` : ""}</button>`;
  }).join("")}</div>
  <div class="pal-legend">
    <span><i class="lg ans"></i>उत्तर दिया (${run.qs.filter(qAnswered).length})</span>
    <span><i class="lg skp"></i>छोड़ा (${skipped})</span>
    <span><i class="lg"></i>अभी देखा नहीं (${untouched})</span>
    <span><i class="lg mk"></i>चिह्नित (${run.review.size})</span>
    <span><i class="lg cur"></i>वर्तमान प्रश्न</span>
  </div>`;
}
async function flushCurrentInput() {
  if (!run) return;
  const q = run.qs[run.idx];
  if (!q) return;
  const inp = document.querySelector(`[data-fillq="${q.question_id}"], [data-textq="${q.question_id}"]`);
  if (inp) {
    const cur = (run.answers.get(q.question_id) || [])[0];
    if (String(inp.value ?? "") !== String(cur ?? "")) await onTextAnswer(q.question_id, inp.value);
  }
}
async function goQ(i) {
  if (!run) return;
  // v67: navigation turant — likha hua jawab flushCurrentInput ke
  // synchronous hisse me local save ho jata hai; network save background
  // me chalta rahega. Pehle har Next tap network ka wait karta tha.
  flushCurrentInput();
  run.idx = Math.max(0, Math.min(run.qs.length - 1, i));
  run.screen = "run";
  renderRun();
  window.scrollTo({ top: 0 });
}
// v81: instant click feedback + double-tap lock BEFORE flushing answers,
// so weak mobile data never makes Submit look dead or trigger duplicate saves.
let submitting = false;
let finishingTest = false;
async function confirmSubmit() {
  if (!run || submitting || finishingTest) return;
  await flushCurrentInput();
  if (!run) return;
  const n = runAnsweredCount(), total = run.qs.length;
  const marked = run.review ? run.review.size : 0;
  if (!await taConfirm(n === 0
    ? "बिना कोई उत्तर दिए सबमिट करें?\n\n⚠️ स्कोर 0 रहेगा और यह प्रयास बंद हो जाएगा।"
    : `टेस्ट सबमिट करें?\n\nउत्तर दिए: ${n} / ${total}${n < total ? `\n⚠️ ${total - n} प्रश्न अभी बाकी हैं।` : ""}${marked ? `\n🔖 ${marked} प्रश्न रिव्यू के लिए चिह्नित हैं।` : ""}\n\nसबमिट के बाद उत्तर नहीं बदले जा सकेंगे।`,
    { title: "✅ टेस्ट सबमिट करें", okText: "✅ Yes, Submit" })) return;
  if (!run || submitting || finishingTest) return;
  submitting = true;
  const btn = document.getElementById("finalSubmit");
  if (btn) { btn.disabled = true; btn.textContent = "⏳ Saving & Submitting…"; }
  try {
    await flushCurrentInput();
    await Promise.allSettled([...saveChains.values()]);
    if (!run) return;
    const saveErr = await flushAllAnswers();
    if (!run) return;
    const pastDeadline = run.endsAt && Date.now() >= run.endsAt;
    if (saveErr && !pastDeadline && !/locked after feedback/i.test(saveErr.message || "")) {
      toast("Submit रोका गया — उत्तर सेव नहीं हो पा रहे: " + friendlyErr(saveErr) + "। नेटवर्क जाँचकर दोबारा Submit दबाएँ।", 4500);
      if (btn) { btn.disabled = false; btn.textContent = "Submit Test ✓"; }
      return;
    }
    await finishTest(false);
  } finally {
    submitting = false;
    const b2 = document.getElementById("finalSubmit");
    if (b2 && run) { b2.disabled = false; b2.textContent = "Submit Test ✓"; }
  }
}
const MATCH_PREFIX = "Match the following";
function isMatchQ(q) { return q.qtype === "mcq_single" && (q.ta_match_layout === true || (q.ta_match_layout !== false && (q.question_text || "").startsWith(MATCH_PREFIX))); }
function matchLabel(q) {
  const t = q.question_text || "";
  const m = t.match(/[“"]([^”"]+)[”"]/);
  if (m) return m[1];
  return t.replace(/^Match the following\s*[—–-]?\s*/, "").replace(/\s*matches with:?\s*$/i, "");
}
function explHTML(fb, { showRightText = false } = {}) {
  const rightList = Array.isArray(fb.correct_answer) ? fb.correct_answer.map(v => String(v ?? "").trim()).filter(Boolean) : (fb.correct_answer ? [String(fb.correct_answer).trim()] : []);
  const head = fb.is_correct === null || fb.is_correct === undefined
    ? "💾 <b>उत्तर सेव हो गया</b> — जाँच सबमिट के बाद होगी।"
    : fb.is_correct ? "✅ <b>सही उत्तर!</b> बहुत बढ़िया 🎉"
    : showRightText && rightList.length ? `❌ <b>गलत उत्तर</b> — सही उत्तर: <b>${esc(rightList.join(" / "))}</b>`
    : "❌ <b>गलत उत्तर</b> — सही विकल्प ऊपर हरे रंग में दिखाया गया है।";
  return `<div class="expl-box">${head}${fb.explanation ? `<br>💡 <b>Explanation:</b> ${esc(fb.explanation)}` : ""}</div>`;
}
const questionImageURL = (path) => _qImgURL(path, SUPABASE_URL);
function questionImageHTML(path) {
  const url = questionImageURL(path);
  if (!url) return "";
  return `<div class="q-img-wrap"><img class="q-img" src="${esc(url)}" alt="Question diagram" loading="lazy" data-zoom="${esc(url)}" onerror="this.closest('.q-img-wrap').innerHTML='<div class=&quot;muted&quot; style=&quot;font-size:12px&quot;>🖼️ चित्र लोड नहीं हो पाया</div>'"></div>`;
}
function qBlockHTML(q, n) {
  const fb = (run.test.instant_feedback && run.feedback) ? run.feedback.get(q.question_id) : null;
  const curArr = (run.answers.get(q.question_id) || []).map(String);
  const cur = curArr[0];
  const opts = Array.isArray(q.options) ? q.options : [];
  const imgHTML = questionImageHTML(q.image_path);
  if (q.qtype === "mcq_single" || q.qtype === "mcq_multi" || q.qtype === "true_false") {
    const keyLabel = (o, oi) => esc(o.key === "true" ? "✓" : o.key === "false" ? "✗" : ("ABCDEFGH"[oi] || o.key));
    let body;
    // v116: Practice me pehla jawab lock — feedback ke baad (ya resume par
    // jawab pehle se save ho to) option button band, badalna mumkin nahi.
    // v121: mcq_multi me lock sirf Check Answer (feedback) ke baad — usse
    // pehle kai options chunna/badlana free hai.
    const locked = q.qtype === "mcq_multi"
      ? !!(run.test.instant_feedback && fb)
      : !!(run.test.instant_feedback && curArr.length && String(cur ?? "").trim() !== "");
    const dis = locked ? " disabled" : "";
    if (fb) {
      const rightSet = new Set((Array.isArray(fb.correct_answer) ? fb.correct_answer : []).map(String));
      body = `<div class="${q.qtype === "true_false" ? "tfrow" : ""}">` + opts.map((o, oi) => `<button class="option ${rightSet.has(String(o.key)) ? "right" : curArr.includes(String(o.key)) ? "wrong" : ""}" data-optq="${q.question_id}" data-opt="${esc(o.key)}"${dis}><span class="k">${keyLabel(o, oi)}</span>${esc(o.text)}</button>`).join("") + `</div>` + explHTML(fb);
    } else {
      body = `<div class="${q.qtype === "true_false" ? "tfrow" : ""}">` + opts.map((o, oi) => `<button class="option ${curArr.includes(String(o.key)) ? "sel" : ""}" data-optq="${q.question_id}" data-opt="${esc(o.key)}"${dis}><span class="k">${keyLabel(o, oi)}</span>${esc(o.text)}</button>`).join("") + `</div>`;
    }
    const hint = q.qtype === "mcq_multi" ? `<p class="muted" style="margin:4px 0">Select all correct answers${run.test.instant_feedback && !fb ? ", then press Check Answer" : ""}</p>` : "";
    const multiChk = (q.qtype === "mcq_multi" && run.test.instant_feedback && !fb)
      ? `<div class="mt-sm"><button type="button" class="light small" data-multichk="${q.question_id}">✓ Check Answer</button></div>` : "";
    return `<div class="qblock" id="qq-${q.question_id}" data-n="${n}"><div class="qline"><span class="qno">${n}.</span> ${esc(q.question_text)}</div>${imgHTML}${hint}${body}${multiChk}</div>`;
  }
  if (q.qtype === "fill_blank") {
    const parts = String(q.question_text).split(/_____+/);
    const fbCls = fb ? (fb.is_correct ? " mok" : " mbad") : "";
    const blankIn = `<input class="blank-in${fbCls}" data-fillq="${q.question_id}" value="${esc(cur ?? "")}" placeholder="……"${fb ? " disabled" : ""}>`;
    // Old questions without _____ still get an answer box at the end.
    const sentence = parts.length > 1 ? parts.map(p => esc(p)).join(blankIn) : `${esc(q.question_text)} ${blankIn}`;
    const chkBtn = (run.test.instant_feedback && !fb) ? `<div class="mt-sm"><button type="button" class="light small" data-fillchk="${q.question_id}">✓ Check Answer</button></div>` : "";
    return `<div class="qblock" id="qq-${q.question_id}" data-n="${n}"><div class="qline"><span class="qno">${n}.</span> ${sentence}</div>${imgHTML}${chkBtn}${fb ? explHTML(fb, { showRightText: true }) : ""}</div>`;
  }
  return `<div class="qblock" id="qq-${q.question_id}" data-n="${n}"><div class="qline"><span class="qno">${n}.</span> ${esc(q.question_text)}</div>${imgHTML}
    <textarea data-textq="${q.question_id}" placeholder="Write your answer here">${esc(cur ?? "")}</textarea>
    <p class="muted mt-4">The teacher will check this answer.</p></div>`;
}
function matchRowHTML(q, n) {
  const fb = (run.test.instant_feedback && run.feedback) ? run.feedback.get(q.question_id) : null;
  const cur = (run.answers.get(q.question_id) || [])[0];
  const opts = Array.isArray(q.options) ? q.options : [];
  return `<div class="qblock mrow" id="qq-${q.question_id}" data-n="${n}">
    <div class="mlabel"><span class="qno">${n}.</span> ${esc(matchLabel(q))}</div>
    ${questionImageHTML(q.image_path)}
    <select data-matchq="${q.question_id}" class="${fb ? (fb.is_correct ? "mok" : "mbad") : ""}"${(run.test.instant_feedback && cur != null && String(cur).trim() !== "") ? " disabled" : ""}>
      <option value="">Choose</option>
      ${opts.map((o, oi) => `<option value="${esc(o.key)}" ${String(cur) === String(o.key) ? "selected" : ""}>(${"abcdefgh"[oi] || esc(String(o.key).toLowerCase())}) ${esc(o.text)}</option>`).join("")}
    </select>
    ${fb ? explHTML(fb) : ""}
  </div>`;
}
function bindBlockEl(el, q) {
  if (!el) return;
  el.querySelectorAll("[data-optq]").forEach(b => b.onclick = () => onPickOption(q.question_id, b.dataset.opt));
  el.querySelectorAll("[data-fillq]").forEach(inp => { inp.onchange = () => onTextAnswer(q.question_id, inp.value, true); inp.oninput = () => { run.answers.set(q.question_id, [inp.value]); run.synced.delete(q.question_id); taQueueStore(run.attempt.id, q.question_id); }; });
  el.querySelectorAll("[data-fillchk]").forEach(b => b.onclick = () => { const inp = el.querySelector(`[data-fillq="${q.question_id}"]`); if (inp) onTextAnswer(q.question_id, inp.value, true); });
  el.querySelectorAll("[data-multichk]").forEach(b => b.onclick = () => onCheckMulti(q.question_id));
  el.querySelectorAll("[data-textq]").forEach(inp => { inp.onchange = () => onTextAnswer(q.question_id, inp.value); inp.oninput = () => { run.answers.set(q.question_id, [inp.value]); run.synced.delete(q.question_id); taQueueStore(run.attempt.id, q.question_id); }; });
  el.querySelectorAll("[data-matchq]").forEach(sel => sel.onchange = () => onPickOption(q.question_id, sel.value || null));
}
function refreshQBlock(q) {
  const host = document.getElementById("qq-" + q.question_id);
  if (!host) return;
  const n = +(host.dataset.n || 1);
  const tmp = document.createElement("div");
  tmp.innerHTML = isMatchQ(q) ? matchRowHTML(q, n) : qBlockHTML(q, n);
  const fresh = tmp.firstElementChild;
  host.replaceWith(fresh);
  bindBlockEl(fresh, q);
}
async function onPickOption(qid, key) {
  if (!run) return;
  const attId = run.attempt.id;
  const q = run.qs.find(x => x.question_id === qid);
  if (!q) return;
  const isMulti = q.qtype === "mcq_multi";
  const toggleMulti = () => {
    const curSet = new Set((run.answers.get(qid) || []).map(String));
    if (curSet.has(String(key))) curSet.delete(String(key)); else curSet.add(String(key));
    if (curSet.size) { run.answers.set(qid, [...curSet]); run.cleared.delete(qid); }
    else { run.answers.delete(qid); run.cleared.add(qid); }
    return [...curSet];
  };
  if (run.test.instant_feedback) {
    // v121: mcq_multi — Check Answer se pehle options free toggle hote
    // hain (sirf local selection, server save/reveal nahi); feedback ke
    // baad lock. Baaki qtype par v116 wala pehla-jawab lock jaisa tha.
    if (isMulti) {
      if (run.feedback.get(qid)) {
        toast("उत्तर lock हो गया है — Practice में पहला उत्तर ही final होता है", 3000);
        refreshQBlock(q); updateRunMeta();
        return;
      }
      if (key === null) return;
      toggleMulti();
      run.synced.delete(qid);
      taQueueStore(attId, qid);
      refreshQBlock(q); updateRunMeta();
      return;
    }
    // v116: pehla jawab final hai — ek baar jawab save/feedback ke baad
    // dusra option click jawab nahi badlega (cheating rok).
    const existing = run.answers.get(qid);
    if (existing && existing.length && String(existing[0] ?? "").trim() !== "") {
      toast("उत्तर lock हो गया है — Practice में पहला उत्तर ही final होता है", 3000);
      refreshQBlock(q); updateRunMeta();
      return;
    }
    if (key === null) {
      run.answers.delete(qid);
      run.cleared.add(qid);
      run.synced.delete(qid);
      run.feedback.delete(qid);
      taQueueStore(attId, qid);
      saveAnswer(qid, true);
      refreshQBlock(q);
      updateRunMeta();
      return;
    }
    // v116: practice me pehla tap hi lock hai (upar guard).
    run.answers.set(qid, [key]);
    run.cleared.delete(qid);
    run.synced.delete(qid);
    const prevFb = run.feedback.get(qid);
    if (prevFb && Array.isArray(prevFb.correct_answer)) {
      prevFb.is_correct = String(prevFb.correct_answer[0]) === String(key);
      taQueueStore(attId, qid);
      saveAnswer(qid, true);
      refreshQBlock(q); updateRunMeta();
      return;
    }
    // v67: pehle turant selected dikhao, phir server se sahi/galat lao —
    // tap par ab network ka wait nahi.
    refreshQBlock(q);
    updateRunMeta();
    await saveAnswer(qid, true);
    if (!run || run.attempt.id !== attId) return;
    const fb = await revealWithRetry(attId, qid);
    if (!run || run.attempt.id !== attId) return;
    if (fb) run.feedback.set(qid, fb);
    else toast("Explanation load नहीं हुआ — उत्तर सेव है, विकल्प दोबारा दबाकर प्रयास करें", 4000);
    refreshQBlock(q);
    updateRunMeta();
    return;
  }
  if (isMulti && key !== null) toggleMulti();
  else if (key === null || String((run.answers.get(qid) || [])[0]) === String(key)) { run.answers.delete(qid); run.cleared.add(qid); }
  else { run.answers.set(qid, [key]); run.cleared.delete(qid); }
  run.synced.delete(qid); taQueueStore(attId, qid);
  // v66: normal test me option dabate hi UI turant badlo — save background
  // me hota rahega (flush at submit dobara save karta hai, isliye kuch
  // kho nahi sakta). Practice Mode me await rehta hai kyunki wahan
  // reveal_answer ko saved row chahiye hota hai.
  saveAnswer(qid);
  refreshQBlock(q);
  updateRunMeta();
}
/* v121: mcq_multi Practice — Check Answer dabane par hi selection server
   par save + feedback reveal hota hai; uske baad jawab lock (DB trigger
   bhi revealed ke baad change rokta hai). Save fail (weak net) ho to
   reveal nahi, selection editable rehti hai — dobara Check dabayein. */
async function onCheckMulti(qid) {
  if (!run) return;
  const attId = run.attempt.id;
  const q = run.qs.find(x => x.question_id === qid);
  if (!q) return;
  if (run.feedback.get(qid)) {
    toast("उत्तर lock हो गया है — Practice में पहला उत्तर ही final होता है", 3000);
    refreshQBlock(q); updateRunMeta();
    return;
  }
  const cur = run.answers.get(qid) || [];
  if (!cur.length) { toast("पहले कम से कम एक विकल्प चुनें", 3000); return; }
  run.synced.delete(qid);
  taQueueStore(attId, qid);
  refreshQBlock(q); updateRunMeta();
  const saveErr = await saveAnswer(qid, true);
  if (!run || run.attempt.id !== attId) return;
  if (saveErr && !/locked after feedback/i.test(saveErr.message || "")) {
    toast("उत्तर सेव नहीं हुआ — internet check karke Check Answer dobara dabayein", 4000);
    refreshQBlock(q); updateRunMeta();
    return;
  }
  if (saveErr) {
    // Server par pehle se revealed/locked jawab hai (dusra device) —
    // wahi selection dikhao, local wali nahi.
    try {
      const { data } = await sb.from("attempt_responses").select("answer").eq("attempt_id", attId).eq("question_id", qid).maybeSingle();
      if (data && Array.isArray(data.answer)) run.answers.set(qid, data.answer);
    } catch (_) {}
    if (!run || run.attempt.id !== attId) return;
  }
  const fb = await revealWithRetry(attId, qid);
  if (!run || run.attempt.id !== attId) return;
  if (fb) { run.feedback.set(qid, fb); if (run.revealed) run.revealed.add(qid); }
  else toast("Explanation load नहीं हुआ — उत्तर सेव है, Check Answer दोबारा दबाकर प्रयास करें", 4000);
  refreshQBlock(q);
  updateRunMeta();
}
async function onTextAnswer(qid, value, revealNow = false) {
  if (!run) return;
  const attId = run.attempt.id;
  const v = value ?? "";
  const trimmed = String(v).trim();
  const q = run.qs.find(x => x.question_id === qid);
  // v116: check/feedback ke baad fill-blank jawab lock — local copy bhi nahi badlegi.
  if (run.test.instant_feedback && q && q.qtype === "fill_blank" && run.feedback.get(qid)) {
    refreshQBlock(q); updateRunMeta(); return;
  }
  if (trimmed === "") { run.answers.delete(qid); run.cleared.add(qid); } else { run.answers.set(qid, [v]); run.cleared.delete(qid); }
  run.synced.delete(qid); taQueueStore(attId, qid);
  if (run.test.instant_feedback && q && q.qtype === "fill_blank" && trimmed !== "") {
    if (revealNow) {
      updateRunMeta();
      await saveAnswer(qid, true);
      if (!run || run.attempt.id !== attId) return;
      const fb = await revealWithRetry(attId, qid);
      if (!run || run.attempt.id !== attId) return;
      if (fb) {
        const latestVal = (run.answers.get(qid) || [v])[0];
        fb.is_correct = checkFillBlank(latestVal, fb.correct_answer);
        run.feedback.set(qid, fb);
        refreshQBlock(q);
      }
      updateRunMeta();
      return;
    }
  }
  saveAnswer(qid, true); // v66: background save — jawab local me safe hai, submit par flush dobara save karega
  updateRunMeta();
}
function runHeadHTML() {
  const { test, qs } = run;
  return `<div class="card run-head">
      <div class="run-head-top">
        <div class="flex-1-min">
          <div class="run-title">${esc(test.title)}</div>
          <div class="run-meta">${run.subjName ? esc(run.subjName) + " • " : ""}${qs.length} questions • ${isUnlimitedTime(test.duration_minutes) ? "Unlimited time" : `${test.duration_minutes} मिनट`}${test.instant_feedback ? " • ⚡ Practice Mode" : ""}</div>
        </div>
        <span class="timer-pill" id="tTimer">⏱ --:--</span>
      </div>
      <div class="run-prog-row"><span id="runPos">Question ${run.idx + 1} / ${qs.length}</span><span class="run-cnt" id="runCount"></span></div>
      <div class="prog prog-thin"><div class="bar" id="runProg" style="width:0%"></div></div>
    </div>`;
}
function renderRun() {
  if (!run) return;
  if (run.screen === "review") { renderRunReview(); return; }
  if (!run.qs || !run.qs.length) {
    clearInterval(run.timer); run = null; window.__taRunActive = false;
    $tabbar.classList.remove("hidden"); tab = "tests"; renderShell();
    toast("⚠️ इस टेस्ट में कोई प्रश्न नहीं मिला", 4500);
    return;
  }
  if (!run.visited) run.visited = new Set();
  if (run.qs[run.idx]) run.visited.add(run.qs[run.idx].question_id);
  try { localStorage.setItem("ta_lastq_" + run.attempt.id, String(run.idx)); } catch (e) {}
  $tabbar.classList.add("hidden");
  const { test, qs } = run;
  const total = qs.length;
  const q = qs[run.idx] || qs[0];
  const n = run.idx + 1;
  const block = isMatchQ(q) ? matchRowHTML(q, n) : qBlockHTML(q, n);
  const last = run.idx === total - 1;
  $app.innerHTML = `
    ${runHeadHTML()}
    <div class="card qcard">
      <div class="run-mode-bar">
        <span class="pill ${test.instant_feedback ? "blue" : "grey"}">${test.instant_feedback ? "⚡ Practice Mode" : "📝 Exam Mode"}</span>
        <span class="muted txt-xs">${test.instant_feedback ? "तुरंत व्याख्या" : "ऑटो-सेव चालू"}</span>
      </div>
      ${block}
      <label class="checkrow markrow"><input type="checkbox" id="markRev" ${run.review.has(q.question_id) ? "checked" : ""}><span>🔖 Mark for Review</span></label>
    </div>
    <div class="run-nav-stack">
      <div class="run-nav-row">
        <button class="light" id="qPrev" ${run.idx === 0 ? "disabled" : ""}>← Previous</button>
        ${last ? `<button class="gold" id="qReview">📋 Review & Submit →</button>` : `<button class="gold" id="qNext">Next →</button>`}
      </div>
      <div class="run-nav-row run-nav-sub">
        <button class="light" id="qPal">🔢 List — Answered ${runAnsweredCount()}/${total}</button>
        ${last ? "" : `<button class="light" id="qSkip">⏭ Skip</button>`}
        <button class="light" id="qSaveExit">💾 Save & Exit</button>
      </div>
    </div>
    <div class="pal-overlay hidden" id="palOverlay">
      <div class="pal-sheet">
        <div class="pal-head"><b>🔢 Question List</b><button class="light small" id="palClose">✕ Close</button></div>
        <div id="palGrid">${palGridHTML()}</div>
        <button class="gold" id="palReview" style="width:100%; margin-top:14px">📋 Review & Submit Test</button>
      </div>
    </div>`;
  bindBlockEl(document.getElementById("qq-" + q.question_id), q);
  document.getElementById("markRev").onchange = (e) => {
    if (e.target.checked) run.review.add(q.question_id); else run.review.delete(q.question_id);
    run.synced.delete(q.question_id); taQueueStore(run.attempt.id, q.question_id);
    saveAnswer(q.question_id, true); // v67: background save — tick turant lage
  };
  const prev = document.getElementById("qPrev");
  if (prev) prev.onclick = () => goQ(run.idx - 1);
  const next = document.getElementById("qNext");
  if (next) next.onclick = () => goQ(run.idx + 1);
  const skip = document.getElementById("qSkip");
  if (skip) skip.onclick = () => goQ(run.idx + 1);
  const saveExit = document.getElementById("qSaveExit");
  if (saveExit) saveExit.onclick = async () => {
    if (!run || saveExit.disabled) return;
    const ok = await taConfirm("टेस्ट सेव करके बाहर निकलें?\n\nसभी उत्तर सर्वर पर सुरक्षित रहेंगे — बाद में Continue दबाकर यहीं से जारी रख सकते हैं।", { okText: "💾 Yes, Save & Exit" });
    if (!ok || !run) return;
    const prevTxt = saveExit.textContent;
    saveExit.disabled = true;
    saveExit.textContent = "⏳ Saving…";
    try {
      await flushCurrentInput();
      await Promise.allSettled([...saveChains.values()]);
      const saveErr = await flushAllAnswers();
      if (saveErr && run) {
        const leaveAnyway = await taConfirm("⚠️ कुछ उत्तर अभी सर्वर पर सिंक नहीं हो पाए (नेटवर्क कमजोर है), लेकिन इस डिवाइस में सुरक्षित हैं।\n\nबेहतर होगा कि रुककर नेटवर्क ठीक होने पर फिर से Save & Exit दबाएँ।", { title: "⚠️ सर्वर सिंक अधूरा", okText: "Exit Anyway", cancelText: "Stay" });
        if (!leaveAnyway) {
          saveExit.disabled = false;
          saveExit.textContent = prevTxt;
          return;
        }
      } else {
        toast("✅ सभी उत्तर सर्वर पर सुरक्षित सेव हो गए");
      }
    } finally {
      if (saveExit) { saveExit.disabled = false; saveExit.textContent = prevTxt; }
    }
    if (!run) return;
    clearInterval(run.timer); run = null; window.__taRunActive = false;
    $tabbar.classList.remove("hidden"); tab = "tests"; testsDataCache = null; renderShell();
  };
  const rev = document.getElementById("qReview");
  if (rev) rev.onclick = () => { flushCurrentInput(); run.screen = "review"; renderRun(); window.scrollTo({ top: 0 }); };
  const ov = document.getElementById("palOverlay");
  const bindPal = () => ov.querySelectorAll("[data-pal]").forEach(b => b.onclick = () => goQ(+b.dataset.pal));
  bindPal();
  document.getElementById("qPal").onclick = () => {
    document.getElementById("palGrid").innerHTML = palGridHTML();
    bindPal();
    ov.classList.remove("hidden");
  };
  document.getElementById("palClose").onclick = () => ov.classList.add("hidden");
  ov.onclick = (e) => { if (e.target === ov) ov.classList.add("hidden"); };
  document.getElementById("palReview").onclick = () => { flushCurrentInput(); run.screen = "review"; renderRun(); window.scrollTo({ top: 0 }); };
  updateRunMeta();
  tickTimer();
}
function renderRunReview() {
  $tabbar.classList.add("hidden");
  const { qs } = run;
  const total = qs.length;
  const ans = runAnsweredCount();
  const mk = run.review.size;
  $app.innerHTML = `
    <div class="card run-head">
      <div class="run-head-top">
        <div class="flex-1-min">
          <div class="run-title">📋 Review</div>
          <div class="run-meta">${esc(run.test.title)} • ${total} questions</div>
        </div>
        <span class="timer-pill" id="tTimer">⏱ --:--</span>
      </div>
      <div class="run-prog-row"><span>Answered ${ans} / ${total}</span><span class="run-cnt">${mk} marked</span></div>
      <div class="prog prog-thin"><div class="bar" style="width:${total ? (ans / total) * 100 : 0}%"></div></div>
    </div>
    <div class="card">
      <h3 class="mt-0">Check Before Submitting</h3>
      <div class="stats rev-stats">
        <div class="stat"><div class="n">${total}</div><div class="l">Total Questions</div></div>
        <div class="stat"><div class="n">${ans}</div><div class="l">Answered</div></div>
        <div class="stat"><div class="n">${total - ans}</div><div class="l">Remaining</div></div>
        <div class="stat"><div class="n">${mk}</div><div class="l">Marked</div></div>
      </div>
      <div id="palGrid">${palGridHTML()}</div>
      <p class="muted">किसी नंबर पर tap करके उस प्रश्न पर वापस जा सकते हैं।</p>
      <button class="gold w-full" id="finalSubmit">✅ Submit Test</button>
      <button class="light w-full mt-sm" id="backToQ">← Back to Questions</button>
      <p class="muted" style="text-align:center; margin:8px 0 0">जमा करने के बाद उत्तर बदले नहीं जा सकेंगे।</p>
    </div>`;
  $app.querySelectorAll("[data-pal]").forEach(b => b.onclick = () => goQ(+b.dataset.pal));
  document.getElementById("finalSubmit").onclick = () => confirmSubmit();
  document.getElementById("backToQ").onclick = () => { run.screen = "run"; renderRun(); window.scrollTo({ top: 0 }); };
  tickTimer();
}
async function finishTest(auto) {
  if (!run || finishingTest) return;
  finishingTest = true;
  try {
    const { attempt, test } = run;
    clearInterval(run.timer);
    if (auto) {
      // v87: time khatm — re-save fail ho to bhi server par pehle se saved
      // jawabon se finalize karo, submit kabhi atke nahi.
      await flushCurrentInput();
      await Promise.allSettled([...saveChains.values()]);
      if (!run || run.attempt.id !== attempt.id) return;
      await flushAllAnswers();
    }
    // v66: submit RPC 3 baar retry karo. Kamzor network par pehli call
    // server par submit hone KE BAAD bhi timeout ho sakti hai — isliye
    // error par attempt ki status dobara check karo: agar server par
    // 'submitted' hai to result dikhao, fail mat batao. ('already
    // submitted' error ka matlab bhi yahi hota hai.)
    let data = null, error = null;
    for (let i = 0; i < 3; i++) {
      if (i > 0) await sleep(800 * i);
      persistActive(); const res = await sb.rpc("submit_attempt", { p_attempt_id: attempt.id, p_active_seconds: activeSeconds() }).abortSignal(taTimeout(30000));
      data = res.data; error = res.error;
      if (!error) break;
      const chk = await sb.from("test_attempts").select("id,status").eq("id", attempt.id).single();
      if (chk.data && chk.data.status && chk.data.status !== "in_progress") { data = chk.data; error = null; break; }
      if (error.message && /already submitted/i.test(error.message)) { data = { id: attempt.id }; error = null; break; }
    }
    if (error) {
      // v66: fail hone par test screen aur saare local jawab BACHAYE rakho —
      // pehle run = null kar dena jawab kho deta tha. Student palette par
      // wapas jata hai aur dobara Submit daba sakta hai.
      toast("Network समस्या — submit नहीं हो पाया। आपके उत्तर सुरक्षित हैं, दोबारा Submit दबाएँ।", 4000);
      if (run && run.attempt.id === attempt.id) {
        run.screen = "review"; renderRun();
        if (!run.endsAt || run.endsAt > Date.now()) { run.timer = setInterval(tickTimer, 500); tickTimer(); }
      }
      return;
    }
    const attemptId = data.id;
    $tabbar.classList.remove("hidden");
    try { localStorage.removeItem("ta_lastq_" + attempt.id); localStorage.removeItem("ta_active_" + attempt.id); } catch (e) {}
    testsDataCache = null;
    taQueueClear(attempt.id);
    run = null; window.__taRunActive = false;
    if (auto) toast("⏰ समय समाप्त — test अपने आप submit हो गया");
    showResult(attemptId, test);
  } finally {
    finishingTest = false;
  }
}

/* ----- Result + review ----- */
function reviewIsPartial(r) {
  return r.is_correct === false && Number(r.marks_awarded) > 0;
}
function reviewRowHTML(r) {
  const mineArr = (Array.isArray(r.my_answer) ? r.my_answer : []).filter(v => v !== null && v !== undefined && String(v).trim() !== "").map(String);
  const rightArr = (Array.isArray(r.correct_answer) ? r.correct_answer : []).map(String);
  const mine = mineArr[0] ?? null, right = rightArr[0] ?? null;
  const opts = Array.isArray(r.options) ? r.options : []; // v117: test wala shuffle kram hi review me (sortOptions kram tod deta tha)
  const partial = reviewIsPartial(r);
  return `<div style="padding:14px 0; border-bottom:1px solid var(--line)">
    <div class="fw-700">Q${r._i + 1}. ${esc(r.question_text)}</div>
    ${questionImageHTML(r.image_path)}
    <div class="mt-xs">
      ${!mineArr.length ? `<span class="pill">Not Attempted</span>` : r.is_correct === null ? `<span class="pill gold">Teacher Will Check</span>` : r.is_correct ? `<span class="pill green">✅ Correct • +${r.marks_awarded} marks</span>` : partial ? `<span class="pill gold">🟡 Partial • +${r.marks_awarded}${r.q_marks ? `/${r.q_marks}` : ""} marks</span>` : `<span class="pill red">❌ Wrong • ${r.marks_awarded} marks</span>`}
    </div>
    ${opts.length ? opts.map((o, oi) => `<div class="option ${rightArr.includes(String(o.key)) ? "right" : mineArr.includes(String(o.key)) ? "wrong" : ""}" style="cursor:default"><span class="k">${esc(o.key === "true" ? "✓" : o.key === "false" ? "✗" : ("ABCDEFGH"[oi] || o.key))}</span>${esc(o.text)}</div>`).join("")
      : `<div class="s mt-xs">Your answer: <b>${mine === null ? "— (not given)" : esc(mineArr.join(", "))}</b><br>Correct answer: <b>${esc(rightArr.join(", ") || "—")}</b></div>`}
    ${r.explanation ? `<div class="expl-box">💡 <b>Explanation:</b> ${esc(r.explanation)}</div>` : ""}
  </div>`;
}
function reviewHasAnswer(r) {
  const arr = Array.isArray(r.my_answer) ? r.my_answer : (r.my_answer !== null && r.my_answer !== undefined ? [r.my_answer] : []);
  return arr.some(v => v !== null && v !== undefined && String(v).trim() !== "");
}
function drawReview() {
  const box = document.getElementById("revBox");
  if (!box || !revState) return;
  const { rows } = revState;
  const f = revState.filter;
  const isPending = (r) => r.is_correct === null && reviewHasAnswer(r);
  const isSkipped = (r) => !reviewHasAnswer(r);
  const isWrong = (r) => r.is_correct === false && !reviewIsPartial(r);
  const filtered = rows.filter(r =>
    f === "all" ? true
      : f === "right" ? r.is_correct === true
      : f === "partial" ? reviewIsPartial(r)
      : f === "wrong" ? isWrong(r)
      : f === "skip" ? isSkipped(r)
      : isPending(r));
  const pages = Math.max(1, Math.ceil(filtered.length / REV_PAGE));
  if (revState.page >= pages) revState.page = pages - 1;
  if (revState.page < 0) revState.page = 0;
  const slice = filtered.slice(revState.page * REV_PAGE, revState.page * REV_PAGE + REV_PAGE);
  const cnt = (fn) => rows.filter(fn).length;
  box.innerHTML = `
    <div class="card"><h3>📖 Review Answers</h3>
      <div class="mtabs">
        <button class="chip ${f === "all" ? "on" : ""}" data-rf="all">All (${rows.length})</button>
        <button class="chip ${f === "right" ? "on" : ""}" data-rf="right">✅ Correct (${cnt(r => r.is_correct === true)})</button>
        ${cnt(reviewIsPartial) ? `<button class="chip ${f === "partial" ? "on" : ""}" data-rf="partial">🟡 Partial (${cnt(reviewIsPartial)})</button>` : ""}
        <button class="chip ${f === "wrong" ? "on" : ""}" data-rf="wrong">❌ Wrong (${cnt(isWrong)})</button>
        ${cnt(isSkipped) ? `<button class="chip ${f === "skip" ? "on" : ""}" data-rf="skip">⏭ Skipped (${cnt(isSkipped)})</button>` : ""}
        ${cnt(isPending) ? `<button class="chip ${f === "pending" ? "on" : ""}" data-rf="pending">⏳ Checking Pending (${cnt(isPending)})</button>` : ""}
      </div>
      ${slice.map(reviewRowHTML).join("") || `<p class="muted">No questions in this filter.</p>`}
      <div class="row" style="margin-top:12px; justify-content:space-between; align-items:center">
        <button class="light" data-rp="-1" ${revState.page === 0 ? "disabled" : ""}>← Previous</button>
        <span class="muted">Page ${revState.page + 1} / ${pages} • ${filtered.length} questions</span>
        <button class="light" data-rp="1" ${revState.page >= pages - 1 ? "disabled" : ""}>Next →</button>
      </div>
    </div>`;
  box.querySelectorAll("[data-rf]").forEach(b => b.onclick = () => { revState.filter = b.dataset.rf; revState.page = 0; drawReview(); });
  box.querySelectorAll("[data-rp]").forEach(b => b.onclick = () => { revState.page += +b.dataset.rp; drawReview(); box.scrollIntoView({ behavior: "smooth", block: "start" }); });
}
async function showResult(attemptId, test) {
  $tabbar.classList.remove("hidden");
  tab = "tests";
  curView = "result"; hidePageHead();
  try { history.pushState({ view: "result" }, ""); } catch (e) {}
  $app.innerHTML = skeletonHTML("list");
  $tabbar.querySelectorAll("button").forEach(b => b.classList.toggle("active", b.dataset.tab === "tests"));
  // v81: result ke chaaro fetch EK SAATH — pehle attempt → review RPC →
  // attempts → subject ek-ke-baad-ek hote the, isliye Submit dabane ke
  // baad result aane me 4 round-trip lagte the. Ab ek batch me.
  const [attRes, revRes, attsRes, sjRes] = await Promise.all([
    sb.from("test_attempts").select("id,status,score,max_score,percent,passed,submitted_at,time_taken_seconds").eq("id", attemptId).single(),
    sb.rpc("get_attempt_review", { p_attempt_id: attemptId }),
    (test && !isStaff()) ? sb.from("test_attempts").select("id,status,score,max_score,percent,passed,submitted_at,started_at").eq("test_id", test.id).eq("student_id", me.id).order("started_at", { ascending: false }) : Promise.resolve({ data: [] }),
    subjectNameOf(test && test.subject_id),
  ]);
  const attempt = attRes.data;
  if (attRes.error || !attempt) { showLoadError("📊 Result", () => showResult(attemptId, test)); return; }
  if (!isStaff() && attempt?.id) recordStudyActivity(me.id, 25, "test_" + attempt.id);
  const review = revRes.data, error = revRes.error;
  const myTestAttempts = attsRes.data || [];
  const submittedCount = myTestAttempts.filter(a => a.status !== "in_progress").length;
  const liveAttempt = myTestAttempts.find(a => a.status === "in_progress");
  const inWindow = !!test && test.status === "published" && (!test.starts_at || Date.now() >= new Date(test.starts_at).getTime()) && (!test.ends_at || Date.now() < new Date(test.ends_at).getTime());
  const canRestart = !!test && !isStaff() && inWindow && !liveAttempt && (!test.max_attempts || submittedCount < test.max_attempts);
  // v96: review wahi kram me jo attempt me dikha tha — shuffle attempt id
  // se seeded hai, isliye sort_order wali rows par wahi shuffle lagane se
  // attempted question+option order wapas mil jata hai.
  const reviewOrdered = (!error && test && test.shuffle_questions !== false)
    ? shuffleForAttempt(review || [], attemptId) : (review || []);
  revState = error ? null : { rows: reviewOrdered.map((r, i) => ({ ...r, _i: i })), filter: "all", page: 0 };
  const resSubj = sjRes || "";
  const resClass = test ? ((myClasses.find(c => c.id === test.class_id) || {}).name || "") : "";
  let cntR = null;
  if (revState) {
    const rows = revState.rows;
    cntR = {
      right: rows.filter(r => r.is_correct === true).length,
      partial: rows.filter(reviewIsPartial).length,
      wrong: rows.filter(r => r.is_correct === false && !reviewIsPartial(r)).length,
      skip: rows.filter(r => !reviewHasAnswer(r)).length,
      pend: rows.filter(r => r.is_correct === null && reviewHasAnswer(r)).length,
    };
  }
  const fmtDur43 = (s) => { s = Math.max(0, Math.round(+s || 0)); if (s > 86400) return "1 दिन से अधिक (बीच में रोककर पूरा किया)"; const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60; if (h) return `${h} घंटे${m ? ` ${m} मिनट` : ""}`; return m ? (ss ? `${m} मिनट ${ss} सेकंड` : `${m} मिनट`) : `${ss} सेकंड`; };
  const pct = attempt ? +attempt.percent || 0 : 0;
  const pendCount = cntR ? cntR.pend : 0;
  const isProvisional = pendCount > 0;
  const resultHidden = !isStaff() && !!test && (
    (test.result_release === "manual" && !test.results_released)
    || (test.result_release === "after_end" && test.ends_at && Date.now() < new Date(test.ends_at).getTime())
  );
  const C = 2 * Math.PI * 44;
  $app.innerHTML = `
    ${resultHidden ? `<div class="card">
      <div class="ring-wrap" style="flex-wrap:wrap">
        <div class="trophy-c">⏳</div>
        <div style="flex:1; min-width:170px">
          <h3 class="mt-0 mb-4">⏳ Result Not Released Yet</h3>
          <p class="muted" style="margin:2px 0 0">आपका टेस्ट सफलतापूर्वक जमा हो गया है। शिक्षक द्वारा रिज़ल्ट जारी होते ही आपका स्कोर, प्रतिशत और सभी उत्तरों की व्याख्या यहाँ दिखेगी।</p>
        </div>
      </div>
    </div>` : `<div class="card">
      <div class="ring-wrap" style="flex-wrap:wrap">
        <div class="trophy-c ${isProvisional ? "" : attempt?.passed ? "" : "fail"}">${isProvisional ? "⏳" : attempt?.passed ? "🏆" : "💪"}</div>
        <div style="flex:1; min-width:170px">
          <h3 class="mt-0 mb-4">${isProvisional ? "⏳ Result अभी final नहीं है" : attempt?.passed ? "आप सफल रहे! 🎉" : "इस बार सफल नहीं हुए"}</h3>
          ${isProvisional
            ? `<div style="font-size:24px; font-weight:900; color:var(--navy)">⏳ जाँच बाक़ी है</div><div class="muted" style="font-size:14px">अभी तक के नंबर: ${attempt?.score} / ${attempt?.max_score} — लिखित उत्तरों की जाँच के बाद final होगा, ये zero नहीं है</div>`
            : `<div style="font-size:27px; font-weight:900; color:var(--navy)">${attempt?.score} / ${attempt?.max_score} <span style="font-size:14px; color:var(--muted)">नंबर</span></div>`}
          <p class="muted" style="margin:2px 0 0">${isProvisional ? `शिक्षक ${pendCount} लिखित उत्तर जाँचेंगे — उसके बाद score, percent और Pass/Fail final होगा।` : attempt?.passed ? "बहुत बढ़िया! ऐसे ही मेहनत जारी रखें।" : "कोई बात नहीं — सभी उत्तर देखकर सीखें और फिर प्रयास करें।"}</p>
        </div>
        <div class="ring">
          <svg width="104" height="104"><circle cx="52" cy="52" r="44" stroke="var(--line)" stroke-width="10" fill="none"/>
          <circle class="ring-arc" cx="52" cy="52" r="44" stroke="${isProvisional ? "#d9a400" : attempt?.passed ? "#0e9f6e" : "#d64541"}" stroke-width="10" fill="none" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C - (C * pct) / 100}" style="--ring-c:${C}; --ring-off:${C - (C * pct) / 100}"/></svg>
          <div class="ring-c">${isProvisional ? "⏳" : pct + "%"}<br><span style="font-size:11px; color:var(--muted)">${isProvisional ? "जाँच बाक़ी" : attempt?.passed ? "PASS ✅" : "FAIL ❌"}</span></div>
        </div>
      </div>
    </div>`}
    <div class="card"><h3 class="mt-0">📋 Test Details</h3>
      <div class="drow"><span class="dl">टेस्ट का नाम</span><span class="dv">${esc(test ? test.title : "Test Result")}</span></div>
      ${resClass ? `<div class="drow"><span class="dl">कक्षा</span><span class="dv">${esc(resClass)}</span></div>` : ""}
      ${resSubj ? `<div class="drow"><span class="dl">विषय</span><span class="dv">${esc(resSubj)}</span></div>` : ""}
      ${attempt?.time_taken_seconds ? `<div class="drow"><span class="dl">समय लगा</span><span class="dv">${fmtDur43(attempt.time_taken_seconds)}</span></div>` : ""}
      ${attempt?.submitted_at ? `<div class="drow"><span class="dl">तारीख़</span><span class="dv">${new Date(attempt.submitted_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span></div>` : ""}
    </div>
    ${!resultHidden && cntR ? `<div class="card"><h3 class="mt-0">📊 Detailed Result</h3>
      <div class="stats">
        <div class="stat"><div class="n txt-ok">${cntR.right}</div><div class="l">✅ सही उत्तर</div></div>
        ${cntR.partial ? `<div class="stat"><div class="n" style="color:var(--gold)">${cntR.partial}</div><div class="l">🟡 आंशिक अंक</div></div>` : ""}
        <div class="stat"><div class="n txt-bad">${cntR.wrong}</div><div class="l">❌ गलत उत्तर</div></div>
        <div class="stat"><div class="n">${cntR.skip}</div><div class="l">⏭ छोड़े गए</div></div>
      </div>
      ${cntR.pend ? `<p class="muted mt-10">⏳ ${cntR.pend} लिखित उत्तर शिक्षक जाँचेंगे — ऊपर का score, percent और Pass/Fail अभी final नहीं है, जाँच के बाद बदल सकता है।</p>` : ""}
    </div>` : ""}
    ${!resultHidden && !isStaff() && cntR && (cntR.wrong > 0 || cntR.skip > 0) ? `<div class="card booster-card">
      <h3 class="mt-0">✨ AI Weak-Topic Help</h3>
      <p class="muted mt-0 mb-12">${cntR.wrong} गलत व ${cntR.skip} छूटे प्रश्नों को आसान हिंदी में समझें।</p>
      <button type="button" class="w-full" id="resBoostAI">🚀 Learn with AI Tutor</button>
    </div>` : ""}
    <div class="row mt-md mb-12">
      <button class="light" id="resBack">← Test List</button>
      ${!resultHidden && !error ? `<button class="gold" id="resAll">📖 View All Answers</button>` : ""}
      ${!resultHidden ? `<button type="button" class="wa-btn" id="resWaShare" ${isProvisional ? "disabled title=\"Share after the result is final\"" : ""}>📲 WhatsApp${isProvisional ? " (Pending)" : ""}</button>` : ""}
      ${canRestart ? `<button class="gold" id="resRestart">🔁 Retake${test.max_attempts ? ` (${submittedCount}/${test.max_attempts})` : ""}</button>` : ""}
    </div>
    ${isProvisional ? `<p class="muted" style="margin:-4px 0 12px">📲 WhatsApp report जाँच पूरी होने के बाद ही भेज पाएंगे — ताकि अधूरा score घर न जाए।</p>` : ""}
    ${resultHidden ? "" : (() => { const subs = myTestAttempts.filter(a => a.status !== "in_progress"); if (subs.length < 2) return ""; const bestA = subs.reduce((b, a) => (+a.percent || 0) > (+b.percent || 0) ? a : b); const firstA = subs[subs.length - 1]; return `<div class="card"><h3 class="mt-0">📊 पहला प्रयास (असली तैयारी): ${firstA.score}/${firstA.max_score} (${Math.round(+firstA.percent || 0)}%)</h3><p class="muted mt-0 mb-8">🏆 Practice best: ${bestA.score}/${bestA.max_score} (${Math.round(+bestA.percent || 0)}%) — retake में उत्तर याद रहने से score बढ़ सकता है, इसलिए तैयारी का असली माप पहला प्रयास है।</p>${subs.map((a, i) => `<div class="drow"><span class="dl">${a.id === attemptId ? "यह attempt" + (isProvisional ? " ⏳ provisional" : "") : "Attempt " + (subs.length - i)}${a.submitted_at ? " • " + new Date(a.submitted_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : ""}</span><span class="dv">${a.score}/${a.max_score} (${Math.round(+a.percent || 0)}%)${a.id === attemptId ? "" : ` <button type="button" class="light small" data-hist="${a.id}">Result</button>`}</span></div>`).join("")}</div>`; })()}
    ${resultHidden ? "" : error ? `<div class="card"><p>${/not released|still running/i.test(error.message || "") ? "\u0928\u0924\u0940\u091c\u093e \u0905\u092d\u0940 \u091c\u093e\u0930\u0940 \u0928\u0939\u0940\u0902 \u0939\u0941\u0906 \u2014 \u0925\u094b\u0921\u093c\u0940 \u0926\u0947\u0930 \u092c\u093e\u0926 \u0926\u0947\u0916\u0947\u0902\u0964" : "A detailed review is not available right now."} <span class="muted txt-xs">(${esc(error.message)})</span></p></div>`
    : `<div id="revBox"></div>`}
    <button class="light w-full" id="resBack2">← Back to Test List</button>`;
  const goBack = () => { tab = "tests"; renderShell(); };
  document.getElementById("resBack").onclick = goBack;
  document.getElementById("resBack2").onclick = goBack;
  const resAll = document.getElementById("resAll");
  if (resAll) resAll.onclick = () => { const b = document.getElementById("revBox"); if (b) b.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const resWa = document.getElementById("resWaShare");
  if (resWa) resWa.onclick = () => shareWhatsAppReport({
    studentName: profile.full_name,
    className: resClass,
    title: test ? test.title : "Test Result",
    score: attempt?.score,
    maxScore: attempt?.max_score,
    percent: pct,
    passed: !!attempt?.passed,
    right: cntR?.right,
    wrong: cntR?.wrong,
    skip: cntR?.skip,
  });
  const resBoost = document.getElementById("resBoostAI");
  if (resBoost && revState) resBoost.onclick = () => {
    const missed = revState.rows.filter(r => r.is_correct === false || (r.is_correct === null && !(Array.isArray(r.my_answer) ? r.my_answer[0] : r.my_answer))).slice(0, 5);
    const list = missed.map((r, i) => `${i + 1}. ${String(r.question_text || r.question || "").slice(0, 120)}`).filter(Boolean).join("\n");
    window._pendingTutorPrompt = `मेरे टेस्ट "${test ? test.title : "Test"}" (${resSubj || "General"}) में ये सवाल गलत हुए या छूट गए:\n${list}\n\nकृपया इन टॉपिक्स को आसान हिंदी में समझाओ, सही कॉन्सेप्ट बताओ और याद रखने की 1 आसान ट्रिक दो।`;
    tab = "tutor"; renderShell();
  };
  $app.querySelectorAll("[data-hist]").forEach(b => b.onclick = () => showResult(+b.dataset.hist, test));
  if (canRestart) document.getElementById("resRestart").onclick = () => confirmStartTest(test, myTestAttempts);
  if (!error) drawReview();
  window.scrollTo({ top: 0 });
}

/* ---------------- More / Profile ---------------- */
async function renderMore() {
  let classNames = [];
  let testsGiven = 0, avg = 0;
  // v93: attempts + fees + photo EK parallel round (pehle 3 sequential),
  // class naam boot ke myClasses se.
  let moreFeeQ = null;
  if (profile.role === "student" || profile.role === "parent") {
    moreFeeQ = sb.from("fee_records").select("fee_type,period,amount,paid_amount,due_date,status").order("created_at", { ascending: false }).is("deleted_at", null);
    if (profile.role === "student") moreFeeQ = moreFeeQ.eq("student_id", me.id);
  }
  const mySeq = navSeq;
  const moreRes = await Promise.all([
    profile.role === "student"
      ? sb.from("test_attempts").select("percent").eq("student_id", me.id).neq("status", "in_progress")
      : Promise.resolve({ data: [] }),
    moreFeeQ || Promise.resolve({ data: [] }),
    getSignedAvatar(profile.photo_path),
  ]);
  if (mySeq !== navSeq) return;
  if (firstErr(moreRes[0], moreRes[1])) { showLoadError("☰ More", renderMore, firstErr(moreRes[0], moreRes[1])); return; }
  if (profile.role === "student") {
    const atts = moreRes[0].data;
    classNames = myClasses.map(c => c.name).filter(Boolean);
    testsGiven = (atts || []).length;
    avg = testsGiven ? Math.round((atts || []).reduce((s, a) => s + (+a.percent || 0), 0) / testsGiven) : 0;
  }
  const myFees = moreRes[1].data || [];
  const myPhoto = moreRes[2].data?.signedUrl || null;
  const feeDueTotal = myFees.reduce((s, r) => s + Math.max(0, +r.amount - +r.paid_amount), 0); // v99: credit bakaaya na chhipaye
  $app.innerHTML = `
    <div class="prof-head"><h3 class="prof-title">☰ More</h3></div>
    <div class="card" style="text-align:center">
      ${myPhoto
        ? `<img src="${myPhoto}" alt="" class="zoomable" title="Tap to view larger" data-zoom="${myPhoto}" style="width:76px; height:76px; border-radius:50%; object-fit:cover; margin:4px auto 10px; display:block; border:3px solid var(--gold)" loading="lazy" decoding="async">`
        : `<div class="avatar" style="width:76px; height:76px; font-size:30px; margin:4px auto 10px">${esc(((profile.full_name || "T").trim()[0] || "?").toUpperCase())}</div>`}
      <div style="font-size:19px; font-weight:900; color:var(--navy)">${esc(profile.full_name)}</div>
      <div class="muted">${esc(me.email)}</div>
      <div class="mt-sm"><span class="pill gold">${esc(roleName(profile.role))}</span></div>
      <div class="mt-md">
        <input type="file" id="morePhotoFile" accept="image/*">
        <button class="gold small mt-sm" id="morePhotoGo">📷 Change Photo</button>
      </div>
      ${profile.role === "student" ? `<div class="stats" style="margin-top:14px">
        <div class="stat"><div class="n">${testsGiven}</div><div class="l">दिए गए टेस्ट • Tests</div></div>
        <div class="stat"><div class="n">${avg}%</div><div class="l">औसत अंक • Average</div></div>
        <div class="stat"><div class="n">${classNames.length}</div><div class="l">कक्षाएँ • Classes</div></div>
      </div>` : ""}
    </div>
    ${(profile.role === "student" || profile.role === "parent") ? `
    <div class="card"><h3>💰 ${profile.role === "parent" ? "Child's Fees" : "My Fees"}</h3>
      ${feeDueTotal > 0 ? `<p class="txt-bad-b">कुल बकाया: ₹${feeDueTotal.toLocaleString("en-IN")}</p>` : `<p class="ok fw-700">कोई बकाया नहीं 🎉 • No dues</p>`}
      ${myFees.slice(0, 12).map(r => `<div class="item"><div><div class="t txt-md">${esc(r.fee_type)} — ${esc(periodLabel(r.period))}</div>
        <div class="s">₹${r.paid_amount} जमा / कुल ₹${r.amount}${r.due_date ? ` • अंतिम तिथि: ${esc(r.due_date)}` : ""}</div></div>
        <span class="pill ${r.status === "paid" ? "green" : r.status === "partial" ? "gold" : "red"}">${r.status}</span></div>`).join("") || `<p class="muted">अभी कोई फ़ीस रिकॉर्ड नहीं है।</p>`}
    </div>` : ""}
    <div class="card"><h3>📚 Study</h3>
      <div class="hubrow" data-nav="study"><span class="hic t-blue">📚</span><span class="hub-tx"><span class="hub-t">Notes & Material</span><span class="hub-d">Class notes, PDFs and videos</span></span><span class="arr">›</span></div>
      <div class="hubrow" data-nav="homework"><span class="hic t-green">📒</span><span class="hub-tx"><span class="hub-t">Homework</span><span class="hub-d">${isStaff() ? "दिया गया होमवर्क व submissions" : "Assignments from your teachers"}</span></span><span class="arr">›</span></div>
      <div class="hubrow" data-nav="timetable"><span class="hic t-blue">🗓️</span><span class="hub-tx"><span class="hub-t">Timetable</span><span class="hub-d">${isStaff() ? "Class का समय-सारणी" : "Your class schedule"}</span></span><span class="arr">›</span></div>
      <div class="hubrow" data-nav="live"><span class="hic t-red">📺</span><span class="hub-tx"><span class="hub-t">Live Class</span><span class="hub-d">${isStaff() ? "Live class बनाएँ/देखें" : "Upcoming live sessions"}</span></span><span class="arr">›</span></div>
      ${isStaff() ? "" : `<div class="hubrow" data-nav="studio"><span class="hic t-red">🎬</span><span class="hub-tx"><span class="hub-t">Video Studio</span><span class="hub-d">YouTube lesson → your own notes & MCQs</span></span><span class="arr">›</span></div>`}
    </div>
    <div class="card"><h3>📝 Tests & Progress</h3>
      <div class="hubrow" data-nav="tests"><span class="hic t-amber">📝</span><span class="hub-tx"><span class="hub-t">Tests</span><span class="hub-d">Practice tests and exams</span></span><span class="arr">›</span></div>
      <div class="hubrow" data-nav="top"><span class="hic t-amber">🏆</span><span class="hub-tx"><span class="hub-t">Leaderboard</span><span class="hub-d">Top performers of the academy</span></span><span class="arr">›</span></div>
      <div class="hubrow" data-nav="attendance"><span class="hic t-green">✅</span><span class="hub-tx"><span class="hub-t">Attendance</span><span class="hub-d">${isStaff() ? "उपस्थिति लगाएँ व देखें" : "Attendance records"}</span></span><span class="arr">›</span></div>
    </div>
    <div class="card"><h3>💬 Help</h3>
      <div class="hubrow" data-nav="doubts"><span class="hic t-red">❓</span><span class="hub-tx"><span class="hub-t">Doubts</span><span class="hub-d">${isStaff() ? "छात्रों के संदेह" : "Ask a question, get an answer"}</span></span><span class="arr">›</span></div>
      <div class="hubrow" data-nav="tutor"><span class="hic t-blue">🤖</span><span class="hub-tx"><span class="hub-t">AI Tutor</span><span class="hub-d">Learn anything, step by step</span></span><span class="arr">›</span></div>
      <div class="hubrow" data-nav="notif"><span class="hic t-amber">🔔</span><span class="hub-tx"><span class="hub-t">Notifications</span><span class="hub-d">All the latest updates</span></span><span class="arr">›</span></div>
    </div>
    ${isStaff() ? `<div class="card"><h3>🛠 Create & Manage</h3>
      <div class="hubrow" data-nav="studio"><span class="hic t-red">🎬</span><span class="hub-tx"><span class="hub-t">Video Studio</span><span class="hub-d">YouTube lesson → notes & MCQs</span></span><span class="arr">›</span></div>
      <div class="hubrow" data-nav="manage"><span class="hic t-blue">🛠️</span><span class="hub-tx"><span class="hub-t">Manage</span><span class="hub-d">Classes, subjects, questions & content</span></span><span class="arr">›</span></div>
      <div class="hubrow" data-nav="grading"><span class="hic t-amber">✏️</span><span class="hub-tx"><span class="hub-t">Grading</span><span class="hub-d">Check MCQ-multi, short & descriptive answers</span></span><span class="arr">›</span></div>
      ${profile.role === "admin" ? `<div class="hubrow" data-nav="users"><span class="hic t-amber">👥</span><span class="hub-tx"><span class="hub-t">Users</span><span class="hub-d">Students, teachers & enrollments</span></span><span class="arr">›</span></div>` : ""}
    </div>` : ""}
    <div class="card"><h3>👤 Account</h3>
      <div class="hubrow" data-nav="fees"><span class="hic t-amber">💰</span><span class="hub-tx"><span class="hub-t">${isStaff() ? "Fees" : "My Fees"}</span><span class="hub-d">${isStaff() ? "फ़ीस, बकाया और रसीदें" : "Fee records and payments"}</span>${(profile.role === "student" || profile.role === "parent") && feeDueTotal > 0 ? `<span class="hub-d txt-bad-b">Total due: ₹${feeDueTotal.toLocaleString("en-IN")}</span>` : ""}</span><span class="arr">›</span></div>
      ${profile.role === "student" ? `<div class="menu-item"><span class="mi">🎓</span>My Classes<span class="arr">${esc(classNames.join(", ") || "—")}</span></div>` : ""}
      ${profile.roll_number ? `<div class="menu-item"><span class="mi">🔢</span>Roll Number<span class="arr">${esc(profile.roll_number)}</span></div>` : ""}
      ${profile.session ? `<div class="menu-item"><span class="mi">📆</span>Session<span class="arr">${esc(profile.session)}</span></div>` : ""}
      <div class="menu-item"><span class="mi">🎯</span>Target Academy<span class="arr">Manikpur, Gopalganj</span></div>
      <div class="menu-item"><span class="mi">👨‍🏫</span>Director<span class="arr">Ashutosh Kumar</span></div>
    </div>
    ${isStaff() ? `<div class="card"><h3>🔑 Change Password</h3>
      <label>Current Password</label><input type="password" id="mnp0" autocomplete="current-password" placeholder="Abhi wala password">
      <label>New Password</label><input type="password" id="mnp1" autocomplete="new-password" placeholder="At least 6 characters">
      <label>New Password Again</label><input type="password" id="mnp2" autocomplete="new-password" placeholder="Type it again">
      <div class="error" id="mnpErr"></div>
      <button class="gold w-full" id="mnpGo">Change Password</button></div>` : ""}
    <button class="danger w-full" onclick="document.getElementById('logoutBtn').click()">🚪 Logout</button>`;
  $app.querySelectorAll("[data-nav]").forEach(el => el.onclick = () => { tab = el.dataset.nav; renderShell(); });
  const mnpGo = document.getElementById("mnpGo");
  if (mnpGo) mnpGo.onclick = async () => {
    const err = document.getElementById("mnpErr"); err.textContent = "";
    const p1 = document.getElementById("mnp1").value, p2 = document.getElementById("mnp2").value;
    if (p1.length < 6) { err.textContent = "Password kam se kam 6 akshar ka rakhein"; return; }
    if (p1 !== p2) { err.textContent = "Dono password ek jaise nahi hain"; return; }
    const cur = document.getElementById("mnp0").value;
    if (!cur) { err.textContent = "Pehle abhi wala password likhein"; return; }
    const { error: reErr } = await sb.auth.signInWithPassword({ email: me.email, password: cur });
    if (reErr) { err.textContent = "Abhi wala password galat hai"; return; }
    const { error } = await sb.auth.updateUser({ password: p1 });
    if (error) { err.textContent = error.message; return; }
    toast("🔑 Password badal gaya"); document.getElementById("mnp1").value = ""; document.getElementById("mnp2").value = "";
  };
  const mpf = document.getElementById("morePhotoFile");
  if (mpf) {
    enhanceFilePicker(mpf, { imageOnly: true });
    document.getElementById("morePhotoGo").onclick = async () => {
      const btn = document.getElementById("morePhotoGo");
      btn.disabled = true; btn.textContent = "Uploading…";
      try {
        if (await uploadOwnPhoto(mpf)) { toast("📷 Photo updated"); renderMore(); return; }
      } catch (e) { toast("Error: " + e.message); }
      btn.disabled = false; btn.textContent = "📷 Change Photo";
    };
  }
}

/* ---------------- Student Profile (Phase 1 — design photo 10) ---------------- */
async function renderProfile() {
  if (isStaff()) { renderMore(); return; }
  const mySeq = navSeq;
  let myPhoto = null;
  if (profile.photo_path) {
    const { data } = await getSignedAvatar(profile.photo_path);
    if (mySeq !== navSeq) return;
    myPhoto = data?.signedUrl || null;
  }
  const classNames = myClasses.map(c => c.name).join(", ");
  const pushOn = pushSupported() && Notification.permission === "granted" && pushVerified;
  const row = (nav, ic, bg, t, d) => `<div class="hubrow" data-nav="${nav}"><span class="hic" style="background:${bg}">${ic}</span><span class="hub-tx"><span class="hub-t">${t}</span>${d ? `<span class="hub-d">${d}</span>` : ""}</span><span class="arr">›</span></div>`;
  $app.innerHTML = `
    <div class="prof-head"><h3 class="prof-title">Profile</h3><button class="light small prof-gear" id="profGear" aria-label="Settings">⚙️</button></div>
    <div class="card" style="text-align:center">
      ${myPhoto
        ? `<img src="${myPhoto}" alt="" class="zoomable" data-zoom="${myPhoto}" style="width:76px; height:76px; border-radius:50%; object-fit:cover; margin:4px auto 10px; display:block; border:3px solid var(--gold)" loading="lazy" decoding="async">`
        : `<div class="avatar" style="width:76px; height:76px; font-size:30px; margin:4px auto 10px">${esc(((profile.full_name || "T").trim()[0] || "?").toUpperCase())}</div>`}
      <div style="font-size:19px; font-weight:900; color:var(--navy)">${esc(profile.full_name)}</div>
      <div class="muted">${classNames ? esc(classNames) + " • " : ""}${esc(roleName(profile.role))}</div>
      <div class="muted">${esc(me.email || "")}</div>
      <div class="mt-md">
        <input type="file" id="profPhotoFile" accept="image/*">
        <button class="gold small mt-sm" id="profPhotoGo">📷 Change Photo</button>
      </div>
    </div>
    <div class="card"><h3>📋 My Information</h3>
      <div class="menu-item"><span class="mi">👤</span>Name<span class="arr">${esc(profile.full_name)}</span></div>
      <div class="menu-item"><span class="mi">✉️</span>Email<span class="arr">${esc(me.email || "—")}</span></div>
      ${profile.phone ? `<div class="menu-item"><span class="mi">📱</span>Phone<span class="arr">${esc(profile.phone)}</span></div>` : ""}
      <div class="menu-item"><span class="mi">🎓</span>Classes<span class="arr">${esc(classNames || "—")}</span></div>
      ${profile.roll_number ? `<div class="menu-item"><span class="mi">🔢</span>Roll No.<span class="arr">${esc(profile.roll_number)}</span></div>` : ""}
      ${profile.session ? `<div class="menu-item"><span class="mi">📆</span>Session<span class="arr">${esc(profile.session)}</span></div>` : ""}
      ${profile.created_at ? `<div class="menu-item"><span class="mi">📅</span>Account Created<span class="arr">${new Date(profile.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span></div>` : ""}
      <div class="menu-item"><span class="mi">🏫</span>Target Academy<span class="arr">Manikpur, Gopalganj</span></div>
      <div class="menu-item"><span class="mi">👨‍🏫</span>Director<span class="arr">Ashutosh Kumar</span></div>
    </div>
    <div class="card"><h3>🔗 Quick Access</h3>
      ${row("fees", "💰", "#fff4cf", "Fee Details", "फ़ीस की स्थिति और रिकॉर्ड")}
      ${row("attendance", "✅", "#e2f4ec", "Attendance Report", "मेरी हाज़िरी का हाल")}
      ${row("tests", "📝", "#e8f1fe", "Results", "दिए गए टेस्ट और नंबर")}
      ${row("homework", "📒", "#e2f4ec", "Homework", "शिक्षकों के असाइनमेंट")}
      ${row("doubts", "❓", "#fdecea", "My Doubts", "सवाल पूछें, जवाब पाएँ")}
      ${row("tutor", "🤖", "#efe7fd", "AI Tutor", "कदम-दर-कदम सीखें")}
      ${row("studio", "🎬", "#fdecea", "Video Studio", "YouTube video से अपने notes और MCQ बनाएँ")}
      ${row("live", "📺", "#fdecea", "Live Class", "आने वाली लाइव कक्षाएँ")}
      ${row("timetable", "🗓️", "#e8f1fe", "Timetable", "क्लास का समय")}
      ${row("notif", "🔔", "#fff4cf", "Notifications", "सभी ताज़ा अपडेट")}
    </div>
    <div class="card" id="profSettings"><h3>⚙️ Settings — Phone Notifications</h3>
      ${pushSupported()
        ? (pushOn
          ? `<p class="m-0">✅ इस फ़ोन पर सूचनाएँ चालू हैं।</p>`
          : `<p class="muted mt-0">नई सूचना, टेस्ट और जवाब सीधे फ़ोन पर पाएँ — ऐप बंद होने पर भी।</p><button class="gold w-full" id="profPush">📲 Enable Phone Notifications</button>`)
        : `<p class="muted m-0">यह ब्राउज़र फ़ोन सूचना नहीं देता — ऐप को Chrome में खोलें।</p>`}
    </div>
    <div class="card"><h3>🔑 Change Password</h3>
      <label>Current Password</label><input type="password" id="np0" autocomplete="current-password" placeholder="Current password">
      <label>New Password</label><input type="password" id="np1" autocomplete="new-password" placeholder="At least 6 characters">
      <label>Repeat New Password</label><input type="password" id="np2" autocomplete="new-password" placeholder="Type again">
      <div class="error" id="npErr"></div>
      <button class="gold w-full" id="npGo">Change Password</button>
    </div>
    <button class="danger w-full" id="profLogout">🚪 Logout</button>`;
  document.getElementById("profGear").onclick = () => { document.getElementById("profSettings")?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const ppf = document.getElementById("profPhotoFile");
  if (ppf) {
    enhanceFilePicker(ppf, { imageOnly: true });
    document.getElementById("profPhotoGo").onclick = async () => {
      const btn = document.getElementById("profPhotoGo");
      btn.disabled = true; btn.textContent = "Uploading…";
      try {
        if (await uploadOwnPhoto(ppf)) { toast("📷 Photo updated"); renderProfile(); return; }
      } catch (e) { toast("Error: " + e.message); }
      btn.disabled = false; btn.textContent = "📷 Change Photo";
    };
  }
  $app.querySelectorAll("[data-nav]").forEach(el => el.onclick = () => { tab = el.dataset.nav; renderShell(); });
  const pp = document.getElementById("profPush");
  if (pp) pp.onclick = async () => { await enablePush(); renderProfile(); };
  document.getElementById("npGo").onclick = async () => {
    const err = document.getElementById("npErr"); err.textContent = "";
    const p1 = document.getElementById("np1").value, p2 = document.getElementById("np2").value;
    if (p1.length < 6) { err.textContent = "पासवर्ड कम से कम 6 अक्षरों का रखें"; return; }
    if (p1 !== p2) { err.textContent = "दोनों पासवर्ड एक जैसे नहीं हैं"; return; }
    const cur = document.getElementById("np0").value;
    if (!cur) { err.textContent = "पहले अभी वाला पासवर्ड लिखें"; return; }
    const { error: reErr } = await sb.auth.signInWithPassword({ email: me.email, password: cur });
    if (reErr) { err.textContent = "अभी वाला पासवर्ड गलत है"; return; }
    const { error } = await sb.auth.updateUser({ password: p1 });
    if (error) { err.textContent = error.message; return; }
    toast("🔑 पासवर्ड बदल गया है");
    document.getElementById("np1").value = ""; document.getElementById("np2").value = "";
  };
  document.getElementById("profLogout").onclick = () => document.getElementById("logoutBtn").click();
}

/* ---------------- Start ---------------- */
sb.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") {
    document.body.classList.add("auth-mode");
    $tabbar.classList.add("hidden"); $logout.classList.add("hidden");
    $app.innerHTML = `<div class="card"><h3>🔑 Create New Password</h3>
      <label>New Password</label><input type="password" id="rec1" autocomplete="new-password" placeholder="At least 6 characters">
      <label>Repeat New Password</label><input type="password" id="rec2" autocomplete="new-password" placeholder="Type again">
      <div class="error" id="recErr"></div>
      <button class="gold w-full" id="recGo">Save Password</button></div>`;
    document.getElementById("recGo").onclick = async () => {
      const err = document.getElementById("recErr"); err.textContent = "";
      const p1 = document.getElementById("rec1").value, p2 = document.getElementById("rec2").value;
      if (p1.length < 6) { err.textContent = "पासवर्ड कम से कम 6 अक्षरों का रखें"; return; }
      if (p1 !== p2) { err.textContent = "दोनों पासवर्ड एक जैसे नहीं हैं"; return; }
      const { error } = await sb.auth.updateUser({ password: p1 });
      if (error) { err.textContent = error.message; return; }
      toast("🔑 पासवर्ड बदल गया — अब लॉगिन करें");
      try { history.replaceState({}, "", location.pathname); } catch (_) {}
      await taLogoutCleanup();
      await sb.auth.signOut(); renderAuth("login");
    };
    return;
  }
  if (event === "SIGNED_OUT" && profile && !window.__taSigningOut) {
    // v99: session expire = logout jaisi poori safai + reload, taaki
    // shared phone par agle student ko pichhle ka data na dikhe.
    profile = null; me = null;
    taLogoutCleanup().finally(() => location.reload());
  }
});
boot();

/* ---------------- Notifications / Live / Leaderboard ---------------- */
let annFilter = "सभी";
const ANN_CATS = ["सभी", "परीक्षा", "छुट्टी", "महत्वपूर्ण", "सूचना"];
const ANN_CAT_EN = { "सभी": "All", "परीक्षा": "Exam", "छुट्टी": "Holiday", "महत्वपूर्ण": "Important", "सूचना": "Notice" };
const annCatOf = (a) => ["सूचना", "परीक्षा", "छुट्टी", "महत्वपूर्ण"].includes(a?.category) ? a.category : "सूचना";
const annCatMeta = {
  "सूचना": { ic: "📢", bg: "#e8f1fe", pill: "blue" },
  "परीक्षा": { ic: "📝", bg: "#efe7fd", pill: "purple" },
  "छुट्टी": { ic: "🏖", bg: "#fdf3d7", pill: "gold" },
  "महत्वपूर्ण": { ic: "🔴", bg: "#fdecea", pill: "red" },
};
let notifDataCache = null;
async function renderNotifs(force) {
  let rows, anns;
  if (!force && notifDataCache && Date.now() - notifDataCache.t < 30000) {
    ({ rows, anns } = notifDataCache);
  } else {
    // v99: class filter query me hi, limit se pehle — doosri class ke
    // 30 naye notices apna notice dabaa nahi sakte.
    const myClassIds = myClasses.map(c => c.id);
    let annQ = sb.from("announcements").select("class_id,title,body,created_at,category").order("created_at", { ascending: false }).limit(30);
    if (!isStaff()) annQ = annQ.or(myClassIds.length ? `class_id.is.null,class_id.in.(${myClassIds.join(",")})` : "class_id.is.null");
    const notifRes = await Promise.all([
      sb.from("notifications").select("id,title,body,kind,is_read,created_at").eq("user_id", me.id).order("created_at", { ascending: false }).limit(50),
      annQ,
    ]);
    if (firstErr(...notifRes)) { showLoadError("🔔 Notifications", () => renderNotifs(true), firstErr(...notifRes)); return; }
    rows = notifRes[0].data; anns = notifRes[1].data;
    notifDataCache = { t: Date.now(), rows, anns };
  }
  const annCls = (id) => (myClasses.find(c => c.id === id) || {}).name || "";
  const icons = { announcement: "📢", test: "📝", doubt: "❓", live: "📺", note: "📚", assignment: "📒", fee: "💰", result: "🏆", admission: "✅", welcome: "🎉" };
  const unread = (rows || []).filter(n => !n.is_read).length;
  $app.innerHTML = `
    ${isStaff() ? `<div class="card"><button class="gold w-full" id="goPostNotice">📢 Post a Notice</button></div>` : ""}
    ${(anns && anns.length) ? `<div class="card"><h3 class="mt-0 mb-4">📢 Academy Notices</h3>
      <div class="row" style="margin:10px 0 4px; gap:6px; flex-wrap:wrap">${ANN_CATS.map(c => `<button type="button" class="chip ${annFilter === c ? "on" : ""}" data-annf="${c}">${ANN_CAT_EN[c] || c}</button>`).join("")}</div>
      ${((annFilter === "सभी" ? (anns || []) : (anns || []).filter(a => annCatOf(a) === annFilter)).length
        ? (annFilter === "सभी" ? (anns || []) : (anns || []).filter(a => annCatOf(a) === annFilter)).map(a => { const bd = a.body ? String(a.body) : ""; const cm = annCatMeta[annCatOf(a)]; return `<div class="item"><div style="display:flex; gap:10px; align-items:flex-start">
          <div class="nicon" style="background:${cm.bg}">${cm.ic}</div>
          <div class="flex-1-min"><div class="t" style="font-size:14.5px">${esc(a.title)}</div>
          ${bd ? `<div class="s">${esc(bd.length > 120 ? bd.slice(0, 120) + "…" : bd)}${bd.length > 120 ? ` <button type="button" class="light small" data-annmore="${esc(bd)}">Read More</button>` : ""}</div>` : ""}
          <div class="s muted">${new Date(a.created_at).toLocaleDateString("hi-IN", { day: "numeric", month: "short", year: "numeric" })}${a.class_id && annCls(a.class_id) ? " • " + esc(annCls(a.class_id)) : " • सभी छात्र"}</div></div></div>
          <span class="pill ${cm.pill}">${ANN_CAT_EN[annCatOf(a)] || annCatOf(a)}</span></div>`; }).join("")
        : `<p class="muted mt-sm">इस श्रेणी में अभी कोई सूचना नहीं है।</p>`)}
    </div>` : ""}
    <div class="card"><h3 class="m-0">📲 Notifications on Phone</h3>
      <p class="muted mt-xs">चालू करने पर हर नई सूचना (नोटिस, टेस्ट, Doubt का जवाब, Live Class) सीधे आपके फ़ोन पर आएगी — ऐप बंद होने पर भी।</p>
      ${pushSupported()
        ? (Notification.permission === "granted" && pushVerified
          ? `<p class="mt-10">✅ इस फ़ोन पर सूचनाएँ चालू हैं।</p>`
          : Notification.permission === "granted"
            ? `<p class="mt-10">⚠️ Permission hai par is phone ki notification save nahi hui.</p><button id="npBtn" style="margin-top:10px">📲 Turn on Phone Notifications</button>`
          : Notification.permission === "denied"
            ? `<p class="mt-10">⚠️ ब्राउज़र ने सूचनाएँ रोक रखी हैं — Chrome की Site Settings में Notifications की अनुमति दें।</p>`
            : `<button id="npBtn" style="margin-top:10px">📲 Turn on Phone Notifications</button>`)
        : `<p class="mt-10">यह ब्राउज़र फ़ोन सूचना नहीं देता — ऐप को Chrome में खोलें।</p>`}
    </div>
    <div class="card"><h3 class="m-0">🔔 My Notifications ${unread ? `<span class="pill green">${unread} new</span>` : ""}</h3>
      <p class="muted mt-xs">Academy की सभी ताज़ा जानकारी — नोटिस, नए टेस्ट, Doubt के जवाब — यहाँ मिलेगी।</p>
      ${unread ? `<button class="light mt-10" id="nReadAll">✓ Mark all as read</button>` : ""}
    </div>
    ${(rows || []).map(n => `
      <div class="card" data-nread="${n.id}" style="cursor:pointer;${n.is_read ? "opacity:.72" : ""}">
        <div class="row" style="justify-content:space-between">
          <b>${icons[n.kind] || "🔔"} ${esc(n.title)}</b>${n.is_read ? "" : `<span class="pill green">New</span>`}
        </div>
        ${n.body ? `<p class="muted mt-xs">${esc(n.body)}</p>` : ""}
        <div class="s muted mt-xs">${new Date(n.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</div>
      </div>`).join("") || `<div class="card"><p class="muted">अभी कोई सूचना नहीं है।</p></div>`}`;
  const gpn = document.getElementById("goPostNotice");
  if (gpn) gpn.onclick = () => { window.__taFocusNotice = true; tab = "manage"; renderShell(); };
  $app.querySelectorAll("[data-annf]").forEach(b => b.onclick = () => { annFilter = b.dataset.annf; renderNotifs(); });
  $app.querySelectorAll("[data-annmore]").forEach(b => b.onclick = () => { b.parentElement.textContent = b.dataset.annmore; });
  const npBtn = document.getElementById("npBtn");
  if (npBtn) npBtn.onclick = enablePush;
  const allBtn = document.getElementById("nReadAll");
  if (allBtn) allBtn.onclick = async () => {
    await sb.from("notifications").update({ is_read: true }).eq("user_id", me.id).eq("is_read", false);
    refreshBell(); renderNotifs(true);
  };
  $app.querySelectorAll("[data-nread]").forEach(c => c.onclick = async () => {
    await sb.from("notifications").update({ is_read: true }).eq("id", +c.dataset.nread);
    refreshBell(); renderNotifs(true);
  });
}

let liveDataCache = null;
async function renderLive(force) {
  const clsName = (id) => (myClasses.find(c => c.id === id) || {}).name || "";
  const liveClassIds = myClasses.map(c => c.id);
  const liveSince = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString(); // v98: purani 100 rows upcoming ko na dabayein
  const liveQ = isStaff()
    ? sb.from("live_classes").select("id,title,class_id,starts_at,meet_link").gte("starts_at", liveSince).order("starts_at", { ascending: true })
    : (liveClassIds.length
      ? sb.from("live_classes").select("id,title,class_id,starts_at,meet_link").in("class_id", liveClassIds).gte("starts_at", liveSince).order("starts_at", { ascending: true })
      : sb.from("live_classes").select("id,title,class_id,starts_at,meet_link").eq("class_id", -1).order("starts_at", { ascending: true }));
  let rows;
  if (!force && liveDataCache && Date.now() - liveDataCache.t < 30000) rows = liveDataCache.rows;
  else {
    const { data, error } = await liveQ.limit(100);
    if (error) { showLoadError("📺 Live Class", () => renderLive(true)); return; }
    rows = data;
    liveDataCache = { t: Date.now(), rows };
  }
  const cutoff = Date.now() - 2 * 3600 * 1000;
  const up = (rows || []).filter(r => new Date(r.starts_at).getTime() > cutoff);
  const past = (rows || []).filter(r => new Date(r.starts_at).getTime() <= cutoff).reverse();
  const fmt = (iso) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const card = (r, old) => `
    <div class="card" ${old ? `style="opacity:.65"` : ""}>
      <h3 class="m-0">📺 ${esc(r.title)}</h3>
      <div class="s muted mt-4">${esc(clsName(r.class_id))} • 🕐 ${fmt(r.starts_at)}</div>
      <div class="row mt-10">
        ${safeLink(r.meet_link) ? `<button data-lcjoin="${esc(safeLink(r.meet_link))}">▶ Join</button>` : `<span class="pill gold">Join Link Coming Soon</span>`}
        ${isStaff() ? `<button class="light small" data-lcedit="${r.id}">✏️ Edit</button><button class="danger small" data-lcdel="${r.id}">Delete</button>` : ""}
      </div>
    </div>`;
  $app.innerHTML = `
    ${isStaff() ? `<div class="card"><h3>📺 Schedule a New Live Class</h3>
      <label>Class</label><select id="lc_class">${myClasses.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
      <label>Title</label><input id="lc_title" placeholder="e.g. Physics — Optics Revision">
      <label>Join Link (Google Meet / Zoom / YouTube Live)</label><input id="lc_link" placeholder="https://meet.google.com/...">
      <label>Date and Time</label><input id="lc_time" type="datetime-local">
      <p class="err" id="lcErr"></p>
      <button id="lcBtn">📺 Create Live Class</button>
      <button class="light w-full mt-sm" id="lcCancel">Cancel</button>
      <p class="muted mt-sm">As soon as it is created, students of that class will get a notification.</p></div>` : ""}
    <div class="card"><h3 class="m-0">📺 Upcoming Live Classes</h3></div>
    ${up.map(r => card(r, false)).join("") || `<div class="card"><p class="muted">No live class is scheduled right now.</p></div>`}
    ${past.length ? `<div class="card"><h3 class="m-0">Past Classes</h3></div>${past.map(r => card(r, true)).join("")}` : ""}`;
  $app.querySelectorAll("[data-lcjoin]").forEach(b => b.onclick = () => openSafeLink(b.dataset.lcjoin));
  if (isStaff()) {
    guardForm("lcBtn", ["lc_title", "lc_link", "lc_time", "lc_class"], () =>
      fv("lc_title").length > 0 && /^https?:\/\//i.test(fv("lc_link")) &&
      !!fv("lc_time") && new Date(fv("lc_time")).getTime() >= Date.now() - 5 * 60000);
    document.getElementById("lcCancel").onclick = () => {
      clearFields(["lc_title", "lc_link", "lc_time"]);
      document.getElementById("lcErr").textContent = "";
    };
    document.getElementById("lcBtn").onclick = async () => {
      const err = document.getElementById("lcErr");
      const class_id = +document.getElementById("lc_class").value;
      const title = document.getElementById("lc_title").value.trim();
      const meet_link = document.getElementById("lc_link").value.trim();
      const tval = document.getElementById("lc_time").value;
      if (!title) { err.textContent = "Enter a title"; return; }
      if (!/^https?:\/\//i.test(meet_link)) { err.textContent = "Enter a valid join link (starting with https://)"; return; }
      if (!tval) { err.textContent = "Choose the date and time"; return; }
      if (new Date(tval).getTime() < Date.now() - 5 * 60000) { err.textContent = "समय बीत चुका है — आगे का समय चुनें"; return; }
      const lcBtn = document.getElementById("lcBtn");
      const { data: lcRow, error } = await withBusy(lcBtn, () => sb.from("live_classes").insert({ class_id, title, meet_link, starts_at: new Date(tval).toISOString(), created_by: me.id }).select("id")) || {};
      if (error) { err.textContent = error.message; return; }
      if (!lcRow || !lcRow.length) { err.textContent = "Live class नहीं बनी — दोबारा try करें"; return; }
      const nres = await notifyClassStudents(class_id, "live", "📺 Live Class: " + title, fmt(new Date(tval).toISOString()) + " — you will find the join link in the Live Class section.");
      toastWithNotify("Live Class created 📺", nres); renderLive(true);
    };
    $app.querySelectorAll("[data-lcedit]").forEach(b => b.onclick = async () => {
      const r = (rows || []).find(x => x.id === +b.dataset.lcedit); if (!r) return;
      const title = await taPrompt("Title", r.title || ""); if (title === null) return;
      if (!title.trim()) return toast("Title खाली नहीं हो सकता");
      const link = await taPrompt("Join link", r.meet_link || ""); if (link === null) return;
      if (!safeLink(link.trim())) return toast("Link https:// से शुरू होना चाहिए");
      const localWhen = r.starts_at ? new Date(new Date(r.starts_at).getTime() - new Date(r.starts_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
      const when = await taPrompt("Date and time (YYYY-MM-DDTHH:MM)", localWhen); if (when === null) return;
      const dt = new Date(when); if (isNaN(dt)) return toast("सही date/time लिखें");
      if (dt.getTime() < Date.now() - 5 * 60000 && new Date(r.starts_at).getTime() > Date.now()) return toast("समय बीत चुका है — आगे का समय चुनें");
      const { data: upd, error } = await sb.from("live_classes").update({ title: title.trim(), meet_link: safeLink(link.trim()), starts_at: dt.toISOString() }).eq("id", r.id).select("id");
      if (error) return toast("Error: " + friendlyErr(error));
      if (!upd || !upd.length) return toast("बदलाव save नहीं हुआ — अनुमति जाँचें");
      const nres = await notifyClassStudents(r.class_id, "live", "📺 Live Class बदली: " + title.trim(), "Naya samay: " + fmt(dt.toISOString()) + " — join link Live Class section me hai.");
      toastWithNotify("Live class updated ✅", nres); renderLive(true);
    });
    $app.querySelectorAll("[data-lcdel]").forEach(b => b.onclick = async () => {
      const r = (rows || []).find(x => x.id === +b.dataset.lcdel);
      if (!(await taConfirm(`Delete this live class?${r ? "\n\n" + r.title + " • " + fmt(r.starts_at) : ""}`))) return;
      const { data: del, error } = await sb.from("live_classes").delete().eq("id", +b.dataset.lcdel).select("id");
      if (error) return toast("Error: " + friendlyErr(error));
      if (!del || !del.length) return toast("Delete नहीं हुआ — अनुमति जाँचें");
      const nres = r ? await notifyClassStudents(r.class_id, "live", "📺 Live Class रद्द: " + r.title, fmt(r.starts_at) + " वाली live class रद्द हो गई है।") : null;
      toastWithNotify("Live class delete हो गई 🗑", nres);
      renderLive(true);
    });
  }
}

let topClass = "all";
const topDataCache = new Map();
async function renderTop() {
  const topHit = topDataCache.get(String(topClass));
  let data;
  if (topHit && Date.now() - topHit.t < 60000) data = topHit.data;
  else {
    const res = await sb.rpc("get_leaderboard", { p_class_id: topClass === "all" ? null : +topClass });
    if (res.error) { showLoadError("🏆 Leaderboard", renderTop); return; }
    data = res.data;
    topDataCache.set(String(topClass), { t: Date.now(), data });
  }
  const medals = ["🥇", "🥈", "🥉"];
  $app.innerHTML = `
    <div class="card"><h3 class="m-0">🏆 Leaderboard</h3>
      <p class="muted mt-xs">Students with the best scores in tests — a salute to hard work!</p>
      <div class="row mt-10">
        <button class="${topClass === "all" ? "" : "light"} small" data-tclass="all">All Classes</button>
        ${myClasses.map(c => `<button class="${String(topClass) === String(c.id) ? "" : "light"} small" data-tclass="${c.id}">${esc(c.name)}</button>`).join("")}
      </div></div>
    ${(data || []).map((r, i) => `
      <div class="card" ${r.student_id === me.id ? `style="border:2px solid var(--gold,#c9a227)"` : ""}>
        <div class="row" style="justify-content:space-between">
          <b>${medals[i] || (i + 1) + "."} ${esc(r.full_name)}${r.student_id === me.id ? " (You)" : ""}</b>
          <span class="pill ${i === 0 ? "green" : ""}">${r.avg_pct}% average</span>
        </div>
        <div class="s muted mt-4">Tests: ${r.tests_given} (best score per test)</div>
      </div>`).join("") || `<div class="card"><p class="muted">No one has taken a test yet — the ranking will appear here after the first test.</p></div>`}`;
  $app.querySelectorAll("[data-tclass]").forEach(b => b.onclick = () => { topClass = b.dataset.tclass; renderTop(); });
}

/* ---------------- Voice: speak-to-ask + listen-to-answer ---------------- */
function voiceSupported() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); }
let _rec = null;
function startVoice(target, btn) {
  if (!target) return;
  if (_rec) { try { _rec.stop(); } catch (_) {} return; }
  if (!voiceSupported()) { toast("Voice typing needs Chrome — please open the app in Chrome"); return; }
  const SRC = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new SRC(); _rec = rec;
  rec.lang = "hi-IN"; rec.interimResults = true; rec.continuous = true;
  let base = target.value.replace(/\s+$/, ""); if (base) base += " ";
  const oldHTML = btn.innerHTML;
  const done = () => { if (_rec === rec) _rec = null; btn.innerHTML = oldHTML; btn.classList.remove("listening"); };
  btn.innerHTML = "🔴 Listening…"; btn.classList.add("listening");
  rec.onresult = (e) => {
    let fin = "", inter = "";
    for (const r of e.results) { if (r.isFinal) fin += r[0].transcript; else inter += r[0].transcript; }
    target.value = base + fin + inter;
    if (fin) { base = target.value.replace(/\s+$/, ""); if (base) base += " "; }
  };
  rec.onerror = (e) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") toast("Please allow microphone access, then try again"); done(); };
  rec.onend = done;
  try { rec.start(); } catch (_) { done(); }
}
let _sayBtn = null, _saySession = 0;
if ("speechSynthesis" in window) {
  try { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => { speechSynthesis.getVoices(); }; } catch (_) {}
}
function pickBestVoice(isMostlyEnglish = false) {
  const voices = speechSynthesis.getVoices() || [];
  if (!voices.length) return null;
  const targetLang = isMostlyEnglish ? "en-in" : "hi";
  const score = (v) => {
    const n = (v.name || "").toLowerCase();
    const l = (v.lang || "").toLowerCase();
    let s = 0;
    if (l.startsWith(targetLang)) s += 100;
    else if (l.startsWith("hi")) s += 85;
    else if (l.startsWith("en-in")) s += 70;
    else return -1;
    if (n.includes("natural") || n.includes("neural")) s += 60;
    if (n.includes("swara") || n.includes("madhur") || n.includes("neerja") || n.includes("prabhat")) s += 45;
    if (n.includes("google")) s += 40;
    if (n.includes("online") || n.includes("enhanced") || n.includes("premium") || n.includes("lekha")) s += 30;
    if (v.localService === false) s += 15;
    if (n.includes("espeak") || n.includes("compact")) s -= 40;
    return s;
  };
  let best = null, bestScore = -1;
  for (const v of voices) {
    const sc = score(v);
    if (sc > bestScore) { bestScore = sc; best = v; }
  }
  return best;
}
let _cloudAudio = null, _cloudFails = 0, _cloudFailAt = 0;
const _SILENT_WAV = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
function getSharedAudio() {
  if (!_cloudAudio) _cloudAudio = new Audio();
  return _cloudAudio;
}
function stopCloudAudio() {
  if (_cloudAudio) { try { _cloudAudio.onended = null; _cloudAudio.onerror = null; _cloudAudio.pause(); _cloudAudio.currentTime = 0; } catch (_) {} }
}
async function speakText(text, btn) {
  const isPlaying = _cloudAudio && !_cloudAudio.paused && _cloudAudio.src && _cloudAudio.src !== _SILENT_WAV;
  // Tap again on the same button = stop (cloud or browser voice).
  if ((isPlaying || (_sayBtn === btn && btn?.innerHTML?.includes("Loading"))) && _sayBtn === btn) {
    stopCloudAudio(); _saySession++; if (btn) btn.innerHTML = "🔊 Listen"; _sayBtn = null; return;
  }
  stopCloudAudio();
  if (_sayBtn && _sayBtn !== btn) { _sayBtn.innerHTML = "🔊 Listen"; _sayBtn = null; }
  const plain = String(text || "")
    .replace(/```[\s\S]*?```/g, " ").replace(/https?:\/\/\S+/g, " ")
    .replace(/\$+/g, "").replace(/\\[a-zA-Z]+/g, " ")
    .replace(/[*#_`>~{}[\]|•]/g, " ")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
    .replace(/\s+/g, " ").trim().slice(0, 900);
  if (!plain) return;
  // Auto-recover cloud TTS after 2 minutes instead of giving up for the whole session
  if (_cloudFails >= 2 && Date.now() - _cloudFailAt > 120000) _cloudFails = 0;
  if (navigator.onLine !== false && _cloudFails < 2) {
    const session = ++_saySession;
    if ("speechSynthesis" in window && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
    if (btn) { btn.innerHTML = "⏳ Loading…"; _sayBtn = btn; }
    // Unlock audio element synchronously inside the user tap so mobile Chrome/Safari allows playback after async fetch.
    const a = getSharedAudio();
    try { a.src = _SILENT_WAV; a.muted = true; await a.play().catch(() => {}); a.pause(); a.muted = false; } catch (_) {}
    // v125: Chunked pipelined TTS — short first chunk (~180 chars) starts playing in ~2-3s
    // while chunk 1+ prefetch in parallel in the background!
    const chunks = splitTTSChunks(plain, 180, 380).slice(0, 3);
    const chunkJobs = new Map();
    const fetchChunk = (i) => {
      if (!chunkJobs.has(i)) chunkJobs.set(i, cloudTTS(sb, chunks[i], "Kore", { timeoutMs: 14000 }));
      return chunkJobs.get(i);
    };
    const reset = () => { if (session === _saySession && _sayBtn === btn) { if (btn) btn.innerHTML = "🔊 Listen"; _sayBtn = null; } };
    try {
      let playedAny = false;
      for (let i = 0; i < chunks.length; i++) {
        if (session !== _saySession) return;
        const url = await fetchChunk(i);
        if (session !== _saySession) return;
        // Prefetch the next chunk immediately while this chunk plays
        if (i + 1 < chunks.length) fetchChunk(i + 1).catch(() => {});
        await new Promise((resolve, reject) => {
          a.onended = () => resolve();
          a.onerror = () => reject(new Error("audio-play-error"));
          a.src = url;
          a.muted = false;
          if (btn) btn.innerHTML = "⏹ Stop";
          a.play().then(() => { playedAny = true; _cloudFails = 0; }).catch(reject);
        });
      }
      reset();
      return;
    } catch (ttsErr) {
      if (session !== _saySession) return;
      _cloudFails++;
      _cloudFailAt = Date.now();
      stopCloudAudio();
      if (btn) btn.innerHTML = "🔊 Listen";
      if (_sayBtn === btn) _sayBtn = null;
      // If chunk 0 failed, fall back seamlessly to instant browser voice
      if (!window._ttsFallbackTold) { window._ttsFallbackTold = true; toast("AI voice slow ya limit par hai — phone ki voice se suna raha hoon", 4000); }
    }
  }
  speakBrowser(text, btn);
}
function speakBrowser(text, btn) {
  if (!("speechSynthesis" in window)) { toast("Listening isn't supported in this browser"); return; }
  if (speechSynthesis.speaking && _sayBtn === btn) {
    _saySession++;
    speechSynthesis.cancel();
    if (btn) btn.innerHTML = "🔊 Listen";
    _sayBtn = null;
    return;
  }
  _saySession++;
  const mySession = _saySession;
  const wasBusy = speechSynthesis.speaking || speechSynthesis.pending;
  if (wasBusy) speechSynthesis.cancel();
  if (_sayBtn && _sayBtn !== btn) _sayBtn.innerHTML = "🔊 Listen";
  const clean = String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\$+/g, "")
    .replace(/\\[a-zA-Z]+/g, " ")
    .replace(/[*#_`>~{}[\]|•]/g, " ")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2400);
  if (!clean) return;
  const hiChars = (clean.match(/[\u0900-\u097F]/g) || []).length;
  const isMostlyEnglish = hiChars < clean.length * 0.12;
  const voice = pickBestVoice(isMostlyEnglish);
  const parts = clean.match(/[^।.!?\n]+[।.!?\n]*/g) || [clean];
  const chunks = [];
  let buf = "";
  for (const p of parts) {
    if ((buf + " " + p).length > 180 && buf) { chunks.push(buf.trim()); buf = p; }
    else buf += " " + p;
  }
  if (buf.trim()) chunks.push(buf.trim());
  const reset = () => { if (mySession === _saySession && _sayBtn === btn) { if (btn) btn.innerHTML = "🔊 Listen"; _sayBtn = null; } };
  if (btn) { btn.innerHTML = "⏹ Stop"; _sayBtn = btn; }
  let idx = 0;
  const next = () => {
    if (mySession !== _saySession || idx >= chunks.length) { reset(); return; }
    const u = new SpeechSynthesisUtterance(chunks[idx++]);
    u.lang = voice?.lang || (isMostlyEnglish ? "en-IN" : "hi-IN");
    if (voice) u.voice = voice;
    u.rate = 0.96;
    u.pitch = 1.02;
    u.onend = () => { if (mySession === _saySession) setTimeout(next, 100); };
    u.onerror = reset;
    try { speechSynthesis.resume(); } catch (_) {}
    speechSynthesis.speak(u);
  };
  if (wasBusy) setTimeout(next, 60);
  else next();
}

/* ---------------- AI Edge Function calls (shared retry) ----------------
   The AI features (ask-tutor, answer-doubt) run Gemini inside Supabase
   Edge Functions. When Gemini is overloaded the function answers 503,
   and a shaky connection can drop or hang the request — until now the
   app made exactly ONE attempt with no timeout, so every brief 503 was
   a dead end for the student. invokeAI keeps the same { data, error }
   shape as sb.functions.invoke but retries transient failures (network
   drop, timeout, HTTP 408/429/5xx) up to 3 times with backoff. Real
   errors (400/401/403/404 — bad request, no permission, daily limit)
   return at once, never retried or hidden. NOT used by video-study:
   generation there legitimately takes 1–3 minutes. */
async function invokeAI(name, body, { timeoutMs = 45000, tries = 3 } = {}) {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  let last = { data: null, error: new Error("AI call did not run") };
  for (let i = 0; i < tries; i++) {
    if (i) await sleep(1200 * Math.pow(2, i - 1));   // 1.2s, then 2.4s
    let timer = null;
    try {
      last = await Promise.race([
        sb.functions.invoke(name, { body }),
        new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("ai-timeout")), timeoutMs); }),
      ]);
    } catch (e) {
      last = { data: null, error: e };
    } finally { if (timer) clearTimeout(timer); }
    if (!last.error) return last;
    const err = last.error;
    const status = err && err.context && typeof err.context.status === "number" ? err.context.status : null;
    // v90 (M1): 429 = daily limit (retry bekaar); 502 par server quota
    // pehle hi kat chuka hota hai, retry = doosra quota. Sirf network/
    // timeout/503 retry hota hai, wo bhi kul 2 baar.
    const transient = !!err && i === 0 && (
      err.name === "FunctionsFetchError" || err.name === "FunctionsRelayError"
      || err.message === "ai-timeout"
      || status === 503
      || (status === null && /failed to send|fetch|network|timed out|timeout/i.test(err.message || ""))
    );
    if (!transient) return last;
  }
  return last;
}

/* ---------------- AI Tutor (v125 Live Streaming + Instant Open) ---------------- */
let tutorChat = [];   // {role:'me'|'ai', text} — kept while the app stays open
let tutorBusy = false;
let tutorMode = "normal";   // normal | easy | exam
let tutorPhoto = null;      // {data, mimeType, url} — pending question photo, IN MEMORY ONLY (never uploaded to Storage, never persisted)
let tutorWeak = [];         // student's weak chapters (<70 avg) for suggestion chips
let tutorWeakLoaded = false;
let tutorAbortCtrl = null;

/* Photo → base64 for the AI Tutor (v125: 896px/0.78 JPEG = ~40% smaller & faster Vision response). */
async function photoToBase64(file, maxDim = 896) {
  const { compressImageFile } = await loadMedia();
  let blob = await compressImageFile(file, maxDim, 0.78);
  if (blob.type !== "image/jpeg") {
    try {
      const bmp = await createImageBitmap(blob);
      const cv = document.createElement("canvas"); cv.width = bmp.width; cv.height = bmp.height;
      cv.getContext("2d").drawImage(bmp, 0, 0);
      if (bmp.close) bmp.close();
      blob = (await new Promise(r => cv.toBlob(r, "image/jpeg", 0.78))) || blob;
    } catch (_) { /* keep whatever we have */ }
  }
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
  return { data: String(url).split(",")[1] || "", mimeType: "image/jpeg", url: String(url) };
}

/* Stream live tokens from ask-tutor Edge Function via SSE, with transparent JSON fallback. */
async function streamTutorAI(body, onChunk, signal) {
  const { data: sessData } = await sb.auth.getSession();
  const token = sessData?.session?.access_token;
  if (!token) return { data: null, error: Object.assign(new Error("login required"), { context: { status: 401 } }) };
  let timer = null;
  const ctrl = new AbortController();
  const onOuterAbort = () => ctrl.abort();
  if (signal) {
    if (signal.aborted) ctrl.abort();
    else signal.addEventListener("abort", onOuterAbort, { once: true });
  }
  timer = setTimeout(() => ctrl.abort(), 35000);
  try {
    const resp = await fetch(`${SUPABASE_URL}/functions/v1/ask-tutor`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": `Bearer ${token}`,
      },
      body: JSON.stringify({ ...body, stream: true }),
      signal: ctrl.signal,
    });
    const ct = resp.headers.get("content-type") || "";
    if (!resp.ok) {
      let msg = "AI error";
      try { const j = await resp.json(); if (j && j.error) msg = j.error; } catch (_) {}
      const err = new Error(msg);
      err.context = { status: resp.status };
      return { data: null, error: err };
    }
    // Backward-compatible JSON response (e.g. if server returns non-stream JSON)
    if (!ct.includes("text/event-stream") || !resp.body) {
      const j = await resp.json().catch(() => null);
      if (j && j.answer) { onChunk(j.answer); return { data: j, error: null }; }
      return { data: null, error: new Error((j && j.error) || "empty") };
    }
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    let acc = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const parsed = parseSSEBuffer(buf);
      buf = parsed.rest;
      for (const ev of parsed.events) {
        if (ev.t) {
          acc += ev.t;
          onChunk(acc);
        }
      }
    }
    if (buf.trim()) {
      const tail = parseSSEBuffer(buf + "\n");
      for (const ev of tail.events) {
        if (ev.t) { acc += ev.t; onChunk(acc); }
      }
    }
    if (!acc.trim()) return { data: null, error: new Error("empty stream") };
    return { data: { answer: acc.trim() }, error: null };
  } catch (e) {
    return { data: null, error: e };
  } finally {
    if (timer) clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onOuterAbort);
  }
}

async function renderTutor() {
  const mySeq = navSeq;
  const { aiHTML } = await loadAiFormat();
  if (mySeq !== navSeq) return;
  // v127: AI Tutor test ke dauran bhi khula hai (user order 22 Dec 2026) — adhure attempt par koi rok nahi.
  // v125: Load weak chapters asynchronously in the background so Tutor opens in 0ms!
  if (!isStaff() && !tutorWeakLoaded) {
    tutorWeakLoaded = true;
    Promise.all([
      sb.from("test_attempts").select("test_id,percent").eq("student_id", me.id).neq("status", "in_progress"),
      sb.from("tests").select("id,chapter_id"),
      fetchChapters(),
    ]).then(([{ data: atts }, { data: tsts }, { data: chps }]) => {
      const chapOfTest = {}; (tsts || []).forEach(t => { if (t.chapter_id) chapOfTest[t.id] = t.chapter_id; });
      const agg = {};
      (atts || []).forEach(a => { const cid = chapOfTest[a.test_id]; if (!cid || a.percent == null) return; (agg[cid] = agg[cid] || []).push(+a.percent); });
      const nameOfCh = {}; (chps || []).forEach(c => nameOfCh[c.id] = c.name);
      tutorWeak = Object.entries(agg).map(([cid, arr]) => ({ id: +cid, name: nameOfCh[cid] || "", avg: arr.reduce((s, x) => s + x, 0) / arr.length })).filter(w => w.name && w.avg < 70).sort((a, b) => a.avg - b.avg).slice(0, 3);
      const host = document.getElementById("tutorWeakHost");
      if (host && tutorWeak.length && !tutorChat.length) {
        host.innerHTML = `<div class="tut-sec"><div class="tut-sec-l">🎯 कमज़ोर अध्याय</div><div class="tut-pills">${tutorWeak.map(w => `<button type="button" class="tut-pill" data-tweak="${esc(w.name)}">${esc(w.name)}</button>`).join("")}</div></div>`;
        host.querySelectorAll("[data-tweak]").forEach(b => b.onclick = () => { const f = document.getElementById("tutorInput"); if (f) { f.value = b.dataset.tweak + " को आसान उदाहरणों से समझाओ"; document.getElementById("tutorForm")?.requestSubmit(); } });
      }
    }).catch(() => { tutorWeak = []; });
  }
  const chips = [
    { ic: "🔦", t: "Refraction of Light", q: "प्रकाश का अपवर्तन (Refraction of light) आसान हिंदी में समझाओ" },
    { ic: "🌿", t: "Photosynthesis", q: "प्रकाश संश्लेषण (Photosynthesis) क्या है? समीकरण सहित समझाओ" },
    { ic: "📐", t: "Triangle Angles 180°", q: "त्रिभुज के तीनों कोणों का योग 180° क्यों होता है?" },
    { ic: "🧮", t: "Solve an Equation", q: "x + 5 = 12 को स्टेप-बाय-स्टेप कैसे हल करें?" },
  ];
  const bubble = (m, i) => m.role === "me"
    ? `<div class="chatrow me"><div class="bubble me">${m.img ? `<img src="${m.img}" alt="Question photo" class="tut-msg-img" loading="lazy" decoding="async">` : ""}<div class="tut-me-txt">${esc(m.text)}</div></div></div>`
    : `<div class="chatrow ai-row"><div class="tut-av">✨</div><div class="bubble ai"><div class="tut-bhead"><span>Target AI Tutor</span></div><div class="tut-body">${aiHTML(m.text)}</div><div class="tut-bfoot"><button type="button" class="tut-act" data-sayidx="${i}">🔊 Listen</button><button type="button" class="tut-act" data-copyidx="${i}">📋 Copy</button></div></div></div>`;
  $app.innerHTML = `
  <div class="tut-wrap">
    <div class="tut-scroll">
    <div class="card tut-hero${tutorChat.length ? " tut-compact" : ""}">
      <div class="tut-top">
        <div class="tut-av-lg">✨</div>
        <div class="flex-1-min">
          <div class="tut-title">AI Tutor</div>
          <div class="tut-sub">लिखें, बोलें 🎤 या फ़ोटो 📷 भेजें</div>
        </div>
        ${tutorChat.length ? `<button type="button" class="light small" id="tutorClear">🧹 Clear</button>` : `<span class="pill grey" title="Verify AI answers with your book or Sir">⚠️ Verify with Book</span>`}
      </div>
      <div class="seg-tabs tut-modes">
        <button type="button" class="${tutorMode === "normal" ? "on" : ""}" data-tmode="normal">🎓 Normal</button>
        <button type="button" class="${tutorMode === "easy" ? "on" : ""}" data-tmode="easy">🪜 Easy</button>
        <button type="button" class="${tutorMode === "exam" ? "on" : ""}" data-tmode="exam">📝 Exam</button>
      </div>
      ${tutorChat.length ? "" : `<div class="tut-grid">${chips.map(c => `<button type="button" class="tut-sug" data-tchip="${esc(c.q)}"><span class="tut-sic">${c.ic}</span><span class="tut-st">${esc(c.t)}</span></button>`).join("")}</div>
      <div id="tutorWeakHost">${!isStaff() && tutorWeak.length ? `<div class="tut-sec"><div class="tut-sec-l">🎯 कमज़ोर अध्याय</div><div class="tut-pills">${tutorWeak.map(w => `<button type="button" class="tut-pill" data-tweak="${esc(w.name)}">${esc(w.name)}</button>`).join("")}</div></div>` : ""}</div>
      <div class="tut-pills mt-10">
        <button type="button" class="tut-pill" data-tfill="मेरे लिए रोज़ का पढ़ने का Plan बनाओ">📌 Study Plan</button>
        <button type="button" class="tut-pill" data-tfill="मुझे याद करने के आसान तरीके बताओ">🧠 Memory Tips</button>
        <button type="button" class="tut-pill" data-tfill="परीक्षा में उत्तर लिखने की शैली समझाओ">✍️ Answer Writing</button>
      </div>`}
    </div>
    <div id="tutorMsgs" class="tut-msgs">${tutorChat.map((m, i) => bubble(m, i)).join("")}${tutorBusy ? `<div class="chatrow ai-row" id="tutorStreamRow"><div class="tut-av">✨</div><div class="bubble ai"><div class="tut-bhead"><span>Target AI Tutor</span></div><div class="tut-body" id="tutorStreamBody"><span class="tdot"></span><span class="tdot"></span><span class="tdot"></span></div></div></div>` : ""}</div>
    </div>
    <form id="tutorForm" class="tut-composer">
      ${tutorPhoto ? `<div class="tut-photo"><img src="${tutorPhoto.url}" alt="Question photo" loading="lazy" decoding="async"><span class="muted flex-1">Photo attached — tap Ask, or write a line with it.</span><button type="button" class="light small" id="tutorPhotoX">✕ Remove</button></div>` : ""}
      <div class="tut-bar">
        <button type="button" class="tut-ibtn" id="tutorPhotoBtn" title="Ask with a photo" ${tutorBusy ? "disabled" : ""}>📷</button>
        ${voiceSupported() ? `<button type="button" class="tut-ibtn" id="tutorMic" title="Ask by speaking" ${tutorBusy ? "disabled" : ""}>🎤</button>` : ""}
        <input id="tutorInput" placeholder="अपना सवाल यहाँ लिखें…" value="${esc(tutorDraft)}" ${tutorBusy ? "disabled" : ""}>
        ${tutorBusy ? `<button type="button" class="tut-send tut-stop" id="tutorStop" title="Stop">⏹</button>` : `<button type="submit" class="tut-send">➤</button>`}
      </div>
      <input type="file" id="tutorPhotoFile" accept="image/*" style="display:none">
    </form>
  </div>`;
  const scrollBottom = () => { const sc = $app.querySelector(".tut-scroll"); if (sc) sc.scrollTop = sc.scrollHeight; };
  if (tutorChat.length || tutorBusy) requestAnimationFrame(scrollBottom);
  const stopBtn = document.getElementById("tutorStop");
  if (stopBtn) stopBtn.onclick = () => { if (tutorAbortCtrl) tutorAbortCtrl.abort(); };

  const send = async (text) => {
    const q = (text || "").trim();
    const photo = tutorPhoto;
    if (tutorBusy || (!q && !photo)) return;
    tutorChat.push({ role: "me", text: q, img: photo ? photo.url : null });
    tutorPhoto = null;
    tutorBusy = true;
    tutorAbortCtrl = new AbortController();
    renderTutor();
    const history = tutorChat.slice(0, -1).map(m => ({ role: m.role === "ai" ? "ai" : "user", text: m.text }));
    const modePrefix = { easy: "इसे बहुत आसान भाषा में, रोज़ के उदाहरण से समझाओ: ", exam: "इसे परीक्षा के उत्तर की शैली में, मुख्य बिंदुओं के साथ समझाओ: " };
    const askQ = q || "Explain the question in this photo and give its answer.";
    const outQ = tutorMode === "normal" ? askQ : (modePrefix[tutorMode] || "") + askQ;
    const body = { question: outQ, history };
    if (photo) body.image = { data: photo.data, mimeType: "image/jpeg" };

    // Live rAF-throttled streaming paint into #tutorStreamBody
    let latestAcc = "";
    let rafPending = false;
    const paintLive = () => {
      rafPending = false;
      const el = document.getElementById("tutorStreamBody");
      if (el && latestAcc) {
        el.innerHTML = aiHTML(latestAcc) + `<span class="tut-stream-cur"></span>`;
        scrollBottom();
      }
    };
    const onChunk = (acc) => {
      latestAcc = acc;
      if (!rafPending) { rafPending = true; requestAnimationFrame(paintLive); }
    };

    let res = await streamTutorAI(body, onChunk, tutorAbortCtrl.signal);
    const wasAborted = tutorAbortCtrl.signal.aborted;
    // If stream transport failed before receiving any text (and user didn't click Stop), retry once via invokeAI
    if (!wasAborted && !latestAcc && res.error) {
      const st = res.error?.context?.status;
      if (st !== 401 && st !== 403 && st !== 429) {
        res = await invokeAI("ask-tutor", body, { timeoutMs: 28000, tries: 1 });
      }
    }
    tutorBusy = false;
    tutorAbortCtrl = null;
    const finalAnswer = (res.data?.answer || latestAcc || "").trim();
    if (finalAnswer) {
      tutorChat.push({ role: "ai", text: finalAnswer });
    } else if (wasAborted) {
      tutorChat.push({ role: "ai", text: "उत्तर रोक दिया गया। नया सवाल पूछें। 🙏" });
    } else {
      tutorChat.push({ role: "ai", text: aiQuotaHit(res.error) ? "आज की AI limit ख़त्म हो गई है — कल फिर पूछें। तब तक notes पढ़ें या Doubts में Sir से पूछें। 🙏" : "माफ़ करें, AI से जवाब नहीं आया — net धीमा हो सकता है। थोड़ी देर में फिर पूछें। 🙏" });
    }
    if (tab === "tutor") renderTutor();
  };
  const tInp = document.getElementById("tutorInput");
  if (tInp) tInp.oninput = () => { tutorDraft = tInp.value; };
  document.getElementById("tutorForm").onsubmit = (e) => { e.preventDefault(); const v = document.getElementById("tutorInput").value; tutorDraft = ""; send(v); };
  const tpb = document.getElementById("tutorPhotoBtn");
  const tpf = document.getElementById("tutorPhotoFile");
  if (tpb && tpf) {
    tpb.onclick = () => tpf.click();
    tpf.onchange = async () => {
      const f = tpf.files[0]; tpf.value = "";
      if (!f) return;
      try { tutorPhoto = await photoToBase64(f); renderTutor(); }
      catch (_) { toast("Could not read that photo — try another one"); }
    };
  }
  const tpx = document.getElementById("tutorPhotoX");
  if (tpx) tpx.onclick = () => { tutorPhoto = null; renderTutor(); };
  const tmic = document.getElementById("tutorMic");
  if (tmic) tmic.onclick = () => startVoice(document.getElementById("tutorInput"), tmic);
  $app.querySelectorAll("[data-sayidx]").forEach(b => b.onclick = () => speakText(tutorChat[+b.dataset.sayidx].text, b));
  $app.querySelectorAll("[data-copyidx]").forEach(b => b.onclick = () => {
    const txt = tutorChat[+b.dataset.copyidx]?.text || "";
    if (navigator.clipboard && txt) navigator.clipboard.writeText(txt).then(() => toast("📋 उत्तर कॉपी हो गया"), () => toast("कॉपी नहीं हो सका"));
  });
  $app.querySelectorAll("[data-tchip]").forEach(b => b.onclick = () => send(b.dataset.tchip));
  $app.querySelectorAll("[data-tmode]").forEach(b => b.onclick = () => { tutorMode = b.dataset.tmode; renderTutor(); });
  $app.querySelectorAll("[data-tweak]").forEach(b => b.onclick = () => send(b.dataset.tweak + " को आसान उदाहरणों से समझाओ"));
  $app.querySelectorAll("[data-tfill]").forEach(b => b.onclick = () => { const inp = document.getElementById("tutorInput"); if (inp) { inp.value = b.dataset.tfill; tutorDraft = b.dataset.tfill; inp.focus(); } });
  const clr = document.getElementById("tutorClear");
  if (clr) clr.onclick = () => { if (tutorAbortCtrl) tutorAbortCtrl.abort(); tutorChat = []; renderTutor(); };
  if (window._pendingTutorPrompt && !tutorBusy) {
    const p = window._pendingTutorPrompt;
    window._pendingTutorPrompt = null;
    send(p);
    return;
  }
}

/* ---------------- Doubts ---------------- */
let doubtTab = "open"; // staff filter: open | answered | all
let doubtsDataCache = null;
const pendingAiDoubtIds = new Set();
async function renderDoubts(force) {
  const mySeq = navSeq;
  if (force || !doubtsDataCache || Date.now() - doubtsDataCache.t >= 30000) $app.innerHTML = skeletonHTML("list");
  const { aiHTML } = await loadAiFormat();
  if (mySeq !== navSeq) return;
  const doubtsQ = isStaff()
    ? sb.from("doubts").select("id,student_id,class_id,subject_id,question_text,answer_text,ai_answer,answered_by,status,created_at,answered_at").order("created_at", { ascending: false })
    : sb.from("doubts").select("id,student_id,class_id,subject_id,question_text,answer_text,ai_answer,answered_by,status,created_at,answered_at").eq("student_id", me.id).order("created_at", { ascending: false });
  let doubts, subjects;
  if (!force && doubtsDataCache && Date.now() - doubtsDataCache.t < 30000) {
    ({ doubts, subjects } = doubtsDataCache);
  } else {
    const doubtsRes = await Promise.all([doubtsQ, fetchSubjects()]);
    if (firstErr(...doubtsRes)) { showLoadError("❓ Doubts", () => renderDoubts(true)); return; }
    doubts = doubtsRes[0].data; subjects = doubtsRes[1].data;
    doubtsDataCache = { t: Date.now(), doubts, subjects };
  }
  const list = doubts || [];
  const subName = (id) => (subjects || []).find(s => s.id === id)?.name || "";
  const clsName = (id) => (myClasses.find(c => c.id === id) || {}).name || "";
  const nameMap = {};
  if (isStaff() && list.length) {
    const ids = [...new Set(list.flatMap(d => [d.student_id, d.answered_by]).filter(Boolean))];
    const { data: profs } = await sb.from("profiles").select("id,full_name").in("id", ids);
    (profs || []).forEach(p => nameMap[p.id] = p.full_name);
  }
  const statusPill = (d) => d.status === "answered"
    ? `<span class="pill green">✅ Answered by Sir</span>`
    : d.status === "closed" ? `<span class="pill">Closed</span>`
    : d.ai_answer ? `<span class="pill blue">🤖 AI Answered — Sir's Reply Pending</span>`
    : `<span class="pill gold">⏳ Awaiting Reply</span>`;
  const doubtCard = (d, staffView) => `
    <div class="card">
      <div style="display:flex; justify-content:space-between; gap:10px; align-items:flex-start">
        <div style="font-weight:700; font-size:15.5px; line-height:1.45">❓ ${esc(d.question_text)}</div>
        ${statusPill(d)}
      </div>
      <p class="muted mt-xs">${staffView ? `👤 ${esc(nameMap[d.student_id] || "Student")} • ` : ""}${d.class_id ? esc(clsName(d.class_id)) + " • " : ""}${d.subject_id ? esc(subName(d.subject_id)) + " • " : ""}${new Date(d.created_at).toLocaleString("en-IN")}</p>
      ${d.answer_text ? `<div class="expl-box mt-10">💬 <b>Answer${staffView && d.answered_by && nameMap[d.answered_by] ? ` — ${esc(nameMap[d.answered_by])}` : ""}:</b><br><span style="white-space:pre-wrap">${esc(d.answer_text)}</span>${d.answered_at ? `<br><span class="muted">${new Date(d.answered_at).toLocaleString("en-IN")}</span>` : ""}<br><button type="button" class="light small mt-xs" data-saydoubt="${d.id}" data-kind="ans">🔊 Listen</button></div>` : ""}
      ${d.ai_answer ? `<div class="expl-box" style="margin-top:10px; background:#eef4ff; border-color:#9db9e8">🤖 <b>AI का जवाब</b> <span class="muted txt-xs">(गलत भी हो सकता है — Sir का जवाब ही final होगा)</span><br>${aiHTML(d.ai_answer)}<br><button type="button" class="light small mt-xs" data-saydoubt="${d.id}" data-kind="ai">🔊 Listen</button></div>`
        : pendingAiDoubtIds.has(d.id) ? `<div class="ai-pending-box"><span class="ai-pending-dot"></span><span>✨ AI जवाब तैयार कर रहा है…</span></div>`
        : d.status === "open" ? `<div class="mt-10"><button class="light small" data-dai="${d.id}">🤖 Get AI Answer</button></div>` : ""}
      ${staffView && d.status !== "open" ? `<div class="mt-10"><button class="light small" data-deditans="${d.id}">✏️ Edit Answer</button></div>` : ""}
      ${!staffView && d.status === "open" ? `<div class="row mt-10"><button class="light small" data-deditq="${d.id}">✏️ Edit Question</button><button class="light small" data-dclose="${d.id}">Close Doubt</button></div>` : ""}
      ${staffView && d.status === "open" ? `
        <label style="margin-top:10px">Write your answer</label>
        <textarea id="da-${d.id}" placeholder="Explain and write the answer…"></textarea>
        <div class="error" id="de-${d.id}"></div>
        <button class="gold w-full" data-dans="${d.id}">Send Answer</button>` : ""}
    </div>`;

  const wireAI = () => {
    $app.querySelectorAll("[data-dai]").forEach(b => b.onclick = async () => {
      const did = +b.dataset.dai;
      pendingAiDoubtIds.add(did);
      b.disabled = true; b.textContent = "✨ AI जवाब लिख रहा है…";
      const { error } = await invokeAI("answer-doubt", { doubt_id: did });
      pendingAiDoubtIds.delete(did);
      if (error) toast(aiQuotaHit(error) ? "आज की AI limit ख़त्म — Sir जवाब देंगे" : "AI से जवाब नहीं आया — Sir जवाब देंगे", 4500);
      if (tab === "doubts") renderDoubts(true);
    });
  };
  const wireEdit = () => {
    $app.querySelectorAll("[data-deditans]").forEach(b => b.onclick = async () => {
      const d = list.find(x => x.id === +b.dataset.deditans); if (!d) return;
      const txt = await taPrompt("Answer", d.answer_text || ""); if (txt === null) return;
      if (!txt.trim()) return toast("Answer खाली नहीं हो सकता");
      const { data: upd, error } = await sb.from("doubts").update({ answer_text: txt.trim(), answered_by: me.id, status: "answered", answered_at: new Date().toISOString() }).eq("id", d.id).select("id");
      if (error) return toast("Error: " + friendlyErr(error));
      if (!upd || !upd.length) return toast("Answer save नहीं हुआ — अनुमति जाँचें");
      toast("Answer updated ✅"); renderDoubts(true);
    });
    $app.querySelectorAll("[data-deditq]").forEach(b => b.onclick = async () => {
      const d = list.find(x => x.id === +b.dataset.deditq); if (!d) return;
      const txt = await taPrompt("Your question", d.question_text || ""); if (txt === null) return;
      if (!txt.trim()) return toast("सवाल खाली नहीं हो सकता");
      const { data: upd, error } = await sb.from("doubts").update({ question_text: txt.trim() }).eq("id", d.id).eq("status", "open").select("id");
      if (error) return toast("Error: " + friendlyErr(error));
      if (!upd || !upd.length) return toast("बदलाव नहीं हुआ — जवाब आ गया होगा या अनुमति नहीं है");
      toast("Doubt updated ✅"); renderDoubts(true);
    });
    $app.querySelectorAll("[data-dclose]").forEach(b => b.onclick = async () => {
      if (!(await taConfirm("Close this doubt?"))) return;
      const { data: upd, error } = await sb.from("doubts").update({ status: "closed" }).eq("id", +b.dataset.dclose).eq("status", "open").select("id");
      if (error) return toast("Error: " + friendlyErr(error));
      if (!upd || !upd.length) return toast("Close नहीं हुआ — जवाब आ गया होगा");
      toast("Doubt closed"); renderDoubts(true);
    });
  };
  const wireSpeak = () => {
    $app.querySelectorAll("[data-saydoubt]").forEach(b => b.onclick = () => {
      const d = list.find(x => x.id === +b.dataset.saydoubt); if (!d) return;
      speakText(b.dataset.kind === "ai" ? d.ai_answer : d.answer_text, b);
    });
  };

  if (isStaff()) {
    const open = list.filter(d => d.status === "open");
    const answered = list.filter(d => d.status === "answered");
    const shown = doubtTab === "open" ? open : doubtTab === "answered" ? answered : list;
    $app.innerHTML = `
      <div class="card"><h3>❓ Students' Doubts</h3>
        <div class="row">
          <button class="${doubtTab === "open" ? "" : "light"}" data-dtab="open">⏳ Awaiting Reply (${open.length})</button>
          <button class="${doubtTab === "answered" ? "" : "light"}" data-dtab="answered">✅ Answered (${answered.length})</button>
          <button class="${doubtTab === "all" ? "" : "light"}" data-dtab="all">All (${list.length})</button>
        </div>
        <p class="muted mt-sm">Questions students ask appear here. Write and send an answer — the student will see it right away.</p>
      </div>
      ${shown.map(d => doubtCard(d, true)).join("") || `<div class="card"><p class="muted">No doubts in this list yet.</p></div>`}`;
    $app.querySelectorAll("[data-dtab]").forEach(b => b.onclick = () => { doubtTab = b.dataset.dtab; renderDoubts(); });
    $app.querySelectorAll("[data-dans]").forEach(b => b.onclick = async () => {
      const id = +b.dataset.dans;
      const txt = document.getElementById("da-" + id).value.trim();
      const err = document.getElementById("de-" + id);
      if (!txt) { err.textContent = "Write the answer first"; return; }
      const { data: upd, error } = await withBusy(b, () => sb.from("doubts").update({ answer_text: txt, answered_by: me.id, status: "answered", answered_at: new Date().toISOString() }).eq("id", id).select("id")) || {};
      if (!error && (!upd || !upd.length)) { err.textContent = "Answer save नहीं हुआ — अनुमति जाँचें"; return; }
      if (error) { err.textContent = error.message; return; }
      const d0 = (list || []).find(x => x.id === id);
      const nres = d0 ? await notifyUsers([d0.student_id], "doubt", "✅ Your doubt has been answered", (d0.question_text || "").slice(0, 120)) : null;
      toastWithNotify("Answer sent ✅", nres); renderDoubts(true);
    });
    wireAI(); wireSpeak(); wireEdit();
    return;
  }

  // Student view: ask + my doubts
  const enrolledIds = myClasses.map(c => c.id); // v93: boot se ready
  const mySubjs = (subjects || []).filter(s => enrolledIds.includes(s.class_id));
  $app.innerHTML = `
    <div class="card"><h3>❓ Ask Your Doubt</h3>
      <p class="muted mt-0">Write or speak here whatever you don't understand in your studies — Sir will answer.</p>
      <label>Subject</label>
      <select id="db_subject"><option value="">— General question —</option>${mySubjs.map(s => `<option value="${s.id}">${esc(subjLabel(s))}</option>`).join("")}</select>
      <label>Write your question</label>
      <textarea id="db_q" placeholder="e.g. What is refraction of light? Explain with an example…">${esc(doubtDraft)}</textarea>
      ${voiceSupported() ? `<button type="button" class="light w-full mt-xs" id="db_mic">🎤 Ask by Speaking</button>` : ""}
      <div class="error" id="db_err"></div>
      <button class="gold w-full" id="db_ask">Send Doubt</button>
    </div>
    <div class="card"><h3>🙋 My Doubts (${list.length})</h3>
      <p class="muted m-0">When an answer arrives, a ✅ will show here.</p>
    </div>
    ${list.map(d => doubtCard(d, false)).join("") || `<div class="card"><p class="muted">You haven't asked any doubt yet.</p></div>`}`;
  const dbQ = document.getElementById("db_q");
  if (dbQ) dbQ.oninput = () => { doubtDraft = dbQ.value; };
  let doubtSending = false;
  document.getElementById("db_ask").onclick = async (ev) => {
    if (doubtSending) return;
    const err = document.getElementById("db_err"); err.textContent = "";
    const q = document.getElementById("db_q").value.trim();
    if (!q) { err.textContent = "Write your question first"; return; }
    doubtSending = true; ev.currentTarget.disabled = true;
    const sid = document.getElementById("db_subject").value;
    const subj = mySubjs.find(s => s.id === +sid);
    const { data: nd, error } = await sb.from("doubts").insert({
      student_id: me.id,
      subject_id: subj ? subj.id : null,
      class_id: subj ? subj.class_id : (enrolledIds[0] || null),
      question_text: q,
    }).select().single();
    if (error) { doubtSending = false; document.getElementById("db_ask").disabled = false; err.textContent = friendlyErr(error); return; }
    doubtDraft = "";
    toast("Doubt भेज दिया गया ✅ — ✨ AI जवाब तैयार हो रहा है…");
    if (nd) {
      pendingAiDoubtIds.add(nd.id);
      doubtsDataCache = null;
      renderDoubts(true);
      invokeAI("answer-doubt", { doubt_id: nd.id })
        .catch(() => {})
        .finally(() => {
          pendingAiDoubtIds.delete(nd.id);
          doubtsDataCache = null;
          if (tab === "doubts") renderDoubts(true);
        });
    } else {
      renderDoubts(true);
    }
  };
  const dbmic = document.getElementById("db_mic");
  if (dbmic) dbmic.onclick = () => startVoice(document.getElementById("db_q"), dbmic);
  wireAI(); wireSpeak(); wireEdit();
}

/* ---------------- Homework ---------------- */
let hwClassId = null, hwOpenId = null, hwSubmitId = null;
let hwViewTab = "list"; // list | create (staff)
let hwFilterStatus = "all"; // all | pending | submitted | reviewed

let hwDataCache = null;
async function renderHomework(force) {
  if (force || !hwDataCache || Date.now() - hwDataCache.t >= 30000) $app.innerHTML = skeletonHTML("dashboard");
  const hwClassIds = myClasses.map(c => c.id);
  const hwClsQ = (qb) => hwClassIds.length ? qb.in("class_id", hwClassIds) : qb.eq("class_id", -1);
  let assigns, subs, subjects;
  if (!force && hwDataCache && Date.now() - hwDataCache.t < 30000) {
    ({ assigns, subs, subjects } = hwDataCache);
  } else {
    const hwRes = await Promise.all([
      isStaff()
        ? sb.from("assignments").select("id,class_id,subject_id,title,instructions,due_at,max_marks,allow_resubmit,status,created_at").order("created_at", { ascending: false })
        : hwClsQ(sb.from("assignments").select("id,class_id,subject_id,title,instructions,due_at,max_marks,allow_resubmit,status,created_at").eq("status", "published").order("created_at", { ascending: false })),
      isStaff()
        ? sb.from("submissions").select("id,assignment_id,student_id,body,file_path,submitted_at,marks,feedback,status")
        : sb.from("submissions").select("id,assignment_id,student_id,body,file_path,submitted_at,marks,feedback,status").eq("student_id", me.id),
      fetchSubjects(),
    ]);
    if (firstErr(...hwRes)) { showLoadError("📒 Homework", () => renderHomework(true)); return; }
    assigns = hwRes[0].data; subs = hwRes[1].data; subjects = hwRes[2].data;
    hwDataCache = { t: Date.now(), assigns, subs, subjects };
  }
  const subName = (id) => (subjects || []).find(s => s.id === id)?.name || "";
  const clsName = (id) => (myClasses.find(c => c.id === id) || {}).name || "";
  const allAssigns = assigns || [];
  const byClass = allAssigns.filter(a => !hwClassId || a.class_id === hwClassId);
  const mySub = (aid) => (subs || []).find(s => s.assignment_id === aid && s.student_id === me.id);

  const cntAll = byClass.length;
  const cntSub = !isStaff() ? byClass.filter(a => !!mySub(a.id)).length : (subs || []).length;
  const cntPend = !isStaff() ? cntAll - cntSub : (subs || []).filter(s => s.status !== "reviewed").length;
  const cntRev = !isStaff() ? byClass.filter(a => mySub(a.id)?.status === "reviewed").length : 0;
  const hwPct = !isStaff() && cntAll ? Math.round((cntSub / cntAll) * 100) : 0;

  const list = !isStaff() ? byClass.filter(a => {
    const m = mySub(a.id);
    if (hwFilterStatus === "pending") return !m;
    if (hwFilterStatus === "submitted") return !!m;
    if (hwFilterStatus === "reviewed") return m?.status === "reviewed";
    return true;
  }) : byClass;

  const cards = list.map(a => {
    const mine = !isStaff() ? mySub(a.id) : null;
    const subCount = (subs || []).filter(s => s.assignment_id === a.id).length;
    const overdue = a.due_at && new Date(a.due_at) < new Date();
    const statusPill = isStaff()
      ? `<span class="pill ${a.status === "published" ? "green" : "gold"}">${a.status === "published" ? "Live" : esc(a.status || "Draft")}</span> <span class="pill blue">📥 ${subCount} submitted</span>`
      : mine
        ? `<span class="pill ${mine.status === "reviewed" ? "green" : "gold"}">${mine.status === "reviewed" ? "🏅 Checked" : "✅ Submitted"}</span>`
        : `<span class="pill red">${overdue ? "⚠️ Overdue" : "⏳ Pending"}</span>`;
    return `<div class="fee-card">
      <div class="fee-top">
        <div class="flex-1-min">
          <div class="fee-sname">📒 ${esc(a.title)}</div>
          <div class="fee-meta">${esc(clsName(a.class_id))}${a.subject_id ? " • " + esc(subName(a.subject_id)) : ""}</div>
        </div>
        ${statusPill}
      </div>
      <div class="test-chips">
        ${a.due_at ? `<span class="tchip ${overdue && !mine ? "tchip-bad" : ""}">📅 Due: ${new Date(a.due_at).toLocaleDateString("hi-IN", { day: "numeric", month: "short" })}</span>` : ""}
        ${a.max_marks ? `<span class="tchip tchip-acc">🎯 ${a.max_marks} marks</span>` : ""}
      </div>
      ${a.instructions ? `<p style="white-space:pre-wrap; margin:10px 0 0; font-size:14px; color:var(--ink); line-height:1.6">${esc(a.instructions)}</p>` : ""}
      ${isStaff() ? `
        <div class="fee-acts">
          <button type="button" class="small" data-hwopen="${a.id}">${hwOpenId === a.id ? "▲ Hide Submissions" : `📋 View Submissions (${subCount})`}</button>
          <button type="button" class="light small" data-hwedit="${a.id}">✏️ Edit</button>
          <button type="button" class="light small txt-bad" data-hwdel="${a.id}">🗑 Delete</button>
        </div>
        ${hwOpenId === a.id ? `<div class="fee-ledger">${(subs || []).filter(s => s.assignment_id === a.id).map(s => `
          <div class="item"><div class="flex-1-min"><div class="t txt-md" data-subname="${s.student_id}">Student</div>
            <div class="s">${new Date(s.submitted_at).toLocaleString("en-IN")}${s.body ? `<br>${esc(s.body)}` : ""}</div>
            ${s.file_path ? `<button type="button" class="small light mt-xs" data-hwfile="${esc(s.file_path)}">📎 Open File</button>` : ""}
            <div class="row" style="margin-top:8px; align-items:flex-end">
              <div><label style="margin-top:0">अंक</label><input type="number" id="gm-${s.id}" value="${s.marks ?? ""}" style="width:90px"></div>
              <div style="flex:2"><label style="margin-top:0">टिप्पणी</label><input id="gf-${s.id}" value="${esc(s.feedback || "")}" placeholder="बढ़िया / सुधार करें…"></div>
              <div style="flex:0 0 auto"><button type="button" class="small gold" data-grade="${s.id}">💾 Save</button>
              <button type="button" class="small light" data-hwcorr="${s.id}">Request Correction</button></div>
            </div></div>
            <span class="pill ${s.status === "reviewed" ? "green" : "gold"}">${esc(s.status)}</span></div>`).join("") || `<p class="muted m-0">अभी किसी छात्र ने जमा नहीं किया है।</p>`}</div>` : ""}`
      : mine ? `
        <div class="test-score">
          <div class="test-sc-row">
            <span>✅ जमा: ${new Date(mine.submitted_at).toLocaleDateString("hi-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
            ${mine.status === "reviewed" ? `<b>🏅 ${mine.marks ?? "—"}${a.max_marks ? " / " + a.max_marks : ""}</b>` : `<span class="muted txt-xs">शिक्षक जाँच करेंगे</span>`}
          </div>
          ${mine.feedback ? `<div class="muted" style="margin-top:4px; font-size:13px">💬 ${esc(mine.feedback)}</div>` : ""}
        </div>
        <div class="fee-acts">
          ${mine.file_path ? `<button type="button" class="small light" data-hwfile="${esc(mine.file_path)}">📎 My File</button>` : ""}
          ${mine.status === "correction_requested" ? `<span class="pill red">✏️ Correction Requested</span>` : ""}
          ${profile.role !== "parent" && (a.allow_resubmit || mine.status === "correction_requested") ? `<button type="button" class="small light" data-hwsub="${a.id}">🔁 Resubmit</button>` : ""}
        </div>`
      : profile.role === "parent" ? `<div class="fee-acts"><span class="muted txt-sm">👀 अभिभावक दृश्य — जमा छात्र अपने login से करेगा।</span></div>`
      : `<div class="fee-acts"><button type="button" class="gold small" data-hwsub="${a.id}">📤 Submit Homework</button></div>`}
      ${hwSubmitId === a.id && !isStaff() ? `<div class="fee-ledger mt-10">
          <label style="margin-top:0">अपना उत्तर लिखें</label><textarea id="sub_body" placeholder="यहाँ अपना होमवर्क लिखें…">${esc(hwDrafts[a.id] ?? (mine ? (mine.body || "") : ""))}</textarea>
          <label>फ़ोटो / PDF फ़ाइल (वैकल्पिक, अधिकतम 10 MB)</label><input id="sub_file" type="file" accept="image/*,.pdf">
          <div class="error" id="sub_err"></div>
          <button type="button" class="gold w-full mt-xs" id="sub_send">📤 Submit</button></div>` : ""}
    </div>`;
  }).join("");

  $app.innerHTML = `
    <div class="card fee-summary">
      <div class="fee-sum-head">
        <div>
          <h3 class="m-0">📒 Homework</h3>
          <p class="muted mt-4 txt-sm">${isStaff() ? "होमवर्क दें, सबमिशन देखें और अंक दें" : "समय पर होमवर्क जमा करें और +15 XP पाएँ"}</p>
        </div>
      </div>
      <div class="stats mt-md">
        ${isStaff() ? `
          <div class="stat"><div class="si t-blue">📒</div><div class="n">${cntAll}</div><div class="l">कुल होमवर्क</div></div>
          <div class="stat"><div class="si t-green">📥</div><div class="n txt-ok">${cntSub}</div><div class="l">सबमिशन</div></div>
          <div class="stat"><div class="si t-amber">⏳</div><div class="n">${cntPend}</div><div class="l">जाँचना बाकी</div></div>
        ` : `
          <div class="stat"><div class="si t-blue">📒</div><div class="n">${cntAll}</div><div class="l">कुल होमवर्क</div></div>
          <div class="stat"><div class="si t-green">✅</div><div class="n txt-ok">${cntSub}</div><div class="l">जमा किए</div></div>
          <div class="stat"><div class="si t-red">⏳</div><div class="n" style="color:${cntPend ? "var(--bad)" : "var(--ok)"}">${cntPend}</div><div class="l">बाकी हैं</div></div>
        `}
      </div>
      ${!isStaff() && cntAll ? `<div class="prog mt-md"><div style="width:${hwPct}%"></div></div>` : ""}
    </div>

    ${isStaff() ? `<div class="seg-tabs mb-14">
      <button type="button" class="${hwViewTab === "list" ? "on" : ""}" data-hwtab="list">📋 Homework List (${cntAll})</button>
      <button type="button" class="${hwViewTab === "create" ? "on" : ""}" data-hwtab="create">➕ Give Homework</button>
    </div>` : ""}

    ${(!isStaff() || hwViewTab === "list") ? `
      <div class="card" style="padding:14px 16px">
        ${myClasses.length > 1 ? `<div style="margin-bottom:${!isStaff() ? "10px" : "0"}"><select id="hwClsSel">
          <option value="">🎓 सभी कक्षाएँ</option>
          ${myClasses.map(c => `<option value="${c.id}" ${c.id === hwClassId ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
        </select></div>` : ""}
        ${!isStaff() ? `<div class="fee-filter-pills">
          <button type="button" class="chip ${hwFilterStatus === "all" ? "on" : ""}" data-hwst="all">All (${cntAll})</button>
          <button type="button" class="chip ${hwFilterStatus === "pending" ? "on" : ""}" data-hwst="pending">⏳ Pending (${cntPend})</button>
          <button type="button" class="chip ${hwFilterStatus === "submitted" ? "on" : ""}" data-hwst="submitted">✅ Submitted (${cntSub})</button>
          <button type="button" class="chip ${hwFilterStatus === "reviewed" ? "on" : ""}" data-hwst="reviewed">🏅 Checked (${cntRev})</button>
        </div>` : ""}
      </div>
      <div class="fee-list">${cards || `<div class="card"><p class="muted m-0 ta-center">इस फ़िल्टर में कोई होमवर्क नहीं है।</p></div>`}</div>
    ` : `
      <div class="card"><h3>➕ Give Homework</h3>
        <label>शीर्षक • Title</label><input id="hw_title" placeholder="जैसे: अध्याय 5, प्रश्न 1 से 10">
        <div class="row">
          <div><label>कक्षा • Class</label><select id="hw_class">${myClasses.map(c => `<option value="${c.id}" ${c.id === hwClassId ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
          <div><label>विषय • Subject</label><select id="hw_subject"><option value="">— कोई नहीं —</option>${(subjects || []).filter(s => s.class_id === (hwClassId || myClasses[0]?.id)).map(s => `<option value="${s.id}">${esc(subjLabel(s))}</option>`).join("")}</select></div>
        </div>
        <label>निर्देश • Instructions</label><textarea id="hw_ins" placeholder="छात्रों को क्या करना है, साफ़-साफ़ लिखें…"></textarea>
        <div class="row">
          <div><label>अंतिम तिथि • Last Date</label><input id="hw_due" type="date"></div>
          <div><label>पूर्णांक • Full Marks</label><input id="hw_marks" type="number" placeholder="जैसे: 10"></div>
        </div>
        <label class="checkrow"><input type="checkbox" id="hw_resubmit"><span><b>Allow Resubmit</b> — छात्र जमा करने के बाद भी जवाब बदल सकेगा</span></label>
        <div class="error" id="hw_err"></div>
        <button type="button" class="gold w-full mt-xs" id="hw_add">📤 Send Homework</button>
        <button type="button" class="light w-full mt-sm" id="hw_cancel">Cancel</button>
      </div>
    `}`;

  $app.querySelectorAll("[data-hwtab]").forEach(b => b.onclick = () => { hwViewTab = b.dataset.hwtab; renderHomework(); });
  $app.querySelectorAll("[data-hwst]").forEach(b => b.onclick = () => { hwFilterStatus = b.dataset.hwst; renderHomework(); });
  const hwClsSel = document.getElementById("hwClsSel");
  if (hwClsSel) hwClsSel.onchange = () => { hwClassId = hwClsSel.value ? +hwClsSel.value : null; renderHomework(); };
  if (isStaff()) {
    const addBtn = document.getElementById("hw_add");
    const hwClsEl = document.getElementById("hw_class"), hwSubEl = document.getElementById("hw_subject");
    if (hwClsEl && hwSubEl) hwClsEl.onchange = () => {
      hwSubEl.innerHTML = `<option value="">— कोई नहीं —</option>` + (subjects || []).filter(s => s.class_id === +hwClsEl.value).map(s => `<option value="${s.id}">${esc(subjLabel(s))}</option>`).join("");
    };
    if (addBtn) {
      guardForm(addBtn, ["hw_title", "hw_class", "hw_marks", "hw_due"], () =>
        fv("hw_title").length > 0 && !!fv("hw_class") &&
        (!fv("hw_marks") || +fv("hw_marks") > 0) &&
        (!fv("hw_due") || fv("hw_due") >= istToday()));
      document.getElementById("hw_cancel").onclick = () => {
        clearFields(["hw_title", "hw_ins", "hw_due", "hw_marks", "hw_resubmit", "hw_subject"]);
        document.getElementById("hw_err").textContent = "";
      };
    }
    if (addBtn) addBtn.onclick = async () => {
      const err = document.getElementById("hw_err"); err.textContent = "";
      const title = document.getElementById("hw_title").value.trim();
      if (!title) { err.textContent = "कृपया शीर्षक लिखें"; return; }
      const due = document.getElementById("hw_due").value;
      const hwMarks = document.getElementById("hw_marks").value.trim();
      if (hwMarks && (!Number.isFinite(+hwMarks) || +hwMarks <= 0)) { err.textContent = "Full Marks 0 से ज़्यादा रखें"; return; }
      const hwClassId2 = +document.getElementById("hw_class").value;
      const hwSubjId2 = document.getElementById("hw_subject").value ? +document.getElementById("hw_subject").value : null;
      if (hwSubjId2 && !(subjects || []).some(s => s.id === hwSubjId2 && s.class_id === hwClassId2)) { err.textContent = "विषय इस कक्षा का नहीं है — सही विषय चुनें"; return; }
      if (due && due < istToday()) { err.textContent = "अंतिम तिथि बीत चुकी है — आगे की तिथि चुनें"; return; }
      const { data: hwRow, error } = await withBusy(addBtn, () => sb.from("assignments").insert({
        teacher_id: me.id, title, class_id: hwClassId2,
        subject_id: hwSubjId2,
        instructions: document.getElementById("hw_ins").value.trim() || null,
        due_at: due ? new Date(due + "T23:59:00").toISOString() : null,
        max_marks: hwMarks ? +hwMarks : null,
        allow_resubmit: document.getElementById("hw_resubmit").checked,
        status: "published" }).select("id")) || {};
      if (error) { err.textContent = error.message; return; }
      if (!hwRow || !hwRow.length) { err.textContent = "Homework नहीं बना — दोबारा try करें"; return; }
      const nres = await notifyClassStudents(hwClassId2, "assignment", "📒 New Homework: " + title, due ? "Last date: " + due : "Homework section me dekhein.");
      toastWithNotify("होमवर्क भेज दिया गया 📒", nres); hwViewTab = "list"; renderHomework(true);
    };
    $app.querySelectorAll("[data-hwdel]").forEach(b => b.onclick = async () => {
      if (!(await taConfirm("यह होमवर्क और इसके सभी सबमिशन डिलीट हो जाएँगे। क्या आप पक्का हैं?"))) return;
      const { data: del, error } = await sb.from("assignments").delete().eq("id", +b.dataset.hwdel).select("id");
      if (error) return toast("Error: " + friendlyErr(error));
      if (!del || !del.length) return toast("Delete नहीं हुआ — अनुमति जाँचें");
      toast("Homework delete हो गया 🗑"); renderHomework(true);
    });
    $app.querySelectorAll("[data-hwedit]").forEach(b => b.onclick = async () => {
      const a = allAssigns.find(x => x.id === +b.dataset.hwedit); if (!a) return;
      const title = await taPrompt("Homework ka title:", a.title || ""); if (title === null) return;
      if (!title.trim()) return toast("Title खाली नहीं हो सकता");
      const dueIn = await taPrompt("अंतिम तिथि (YYYY-MM-DD) — खाली छोड़ें तो कोई तिथि नहीं:", a.due_at ? String(a.due_at).slice(0, 10) : ""); if (dueIn === null) return;
      let due_at = null;
      if (dueIn.trim()) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dueIn.trim()) || isNaN(new Date(dueIn.trim()))) return toast("तिथि YYYY-MM-DD में लिखें, जैसे 2026-12-25");
        due_at = new Date(dueIn.trim() + "T23:59:00").toISOString();
      }
      const classSubs = (subjects || []).filter(s => s.class_id === a.class_id);
      const subList = classSubs.map((s, i) => `${i + 1}. ${s.name}`).join("\n");
      const subIn = await taPrompt(`Subject चुनें — number लिखें, 0 = कोई subject नहीं:\n${subList || "(इस class में subject नहीं है)"}`, String(Math.max(0, classSubs.findIndex(s => s.id === a.subject_id) + 1))); if (subIn === null) return;
      const subN = Number(subIn.trim());
      if (!Number.isInteger(subN) || subN < 0 || subN > classSubs.length) return toast("सही number लिखें");
      const { data: upd, error } = await sb.from("assignments").update({ title: title.trim(), due_at, subject_id: subN ? classSubs[subN - 1].id : null }).eq("id", a.id).select("id");
      if (error) return toast("Error: " + friendlyErr(error));
      if (!upd || !upd.length) return toast("बदलाव save नहीं हुआ — अनुमति जाँचें");
      toast("Homework ठीक हो गया ✅"); renderHomework(true);
    });
    $app.querySelectorAll("[data-hwopen]").forEach(b => b.onclick = async () => {
      hwOpenId = hwOpenId === +b.dataset.hwopen ? null : +b.dataset.hwopen;
      await renderHomework();
      if (hwOpenId) {
        const ids = [...new Set([...$app.querySelectorAll("[data-subname]")].map(el => el.dataset.subname))];
        if (ids.length) {
          const { data: names } = await sb.from("profiles").select("id,full_name").in("id", ids);
          $app.querySelectorAll("[data-subname]").forEach(el => el.textContent = (names || []).find(n => n.id === el.dataset.subname)?.full_name || "Student");
        }
      }
    });
    $app.querySelectorAll("[data-hwcorr]").forEach(b => b.onclick = async () => {
      const sid = +b.dataset.hwcorr;
      const fb = document.getElementById("gf-" + sid).value.trim();
      const { data: upd, error } = await sb.from("submissions").update({ status: "correction_requested", feedback: fb || "कृपया सुधार करके दोबारा जमा करें" }).eq("id", sid).select("id");
      if (error) return toast("Error: " + friendlyErr(error));
      if (!upd || !upd.length) return toast("सेव नहीं हुआ — कृपया अनुमति या नेटवर्क जाँचें");
      const sub0 = (subs || []).find(x => x.id === sid);
      const nres = sub0 ? await notifyUsers([sub0.student_id], "assignment", "✏️ Homework correction requested", fb || "सुधार करके दोबारा जमा करें।") : null;
      toastWithNotify("Correction requested ✏️", nres); renderHomework(true);
    });
    $app.querySelectorAll("[data-grade]").forEach(b => b.onclick = async () => {
      const sid = +b.dataset.grade;
      const sub0 = (subs || []).find(x => x.id === sid);
      const asg0 = allAssigns.find(x => x.id === sub0?.assignment_id);
      const mVal = document.getElementById("gm-" + sid).value.trim();
      if (mVal === "" || !Number.isFinite(+mVal) || +mVal < 0 || (asg0?.max_marks && +mVal > +asg0.max_marks)) {
        return toast(asg0?.max_marks ? `Marks 0 se ${asg0.max_marks} के बीच भरें` : "सही marks भरें (0 या ज़्यादा)");
      }
      const { data: upd, error } = await sb.from("submissions").update({
        marks: +mVal,
        feedback: document.getElementById("gf-" + sid).value.trim() || null,
        status: "reviewed" }).eq("id", sid).select("id");
      if (error) return toast("Error: " + friendlyErr(error));
      if (!upd || !upd.length) return toast("अंक save नहीं हुए — अनुमति जाँचें");
      toast("अंक सेव हो गए 🏅"); renderHomework(true);
    });
  } else {
    $app.querySelectorAll("[data-hwsub]").forEach(b => b.onclick = () => { hwSubmitId = hwSubmitId === +b.dataset.hwsub ? null : +b.dataset.hwsub; renderHomework(); });
    const send = document.getElementById("sub_send");
    enhanceFilePicker(document.getElementById("sub_file"));
    const subBodyEl = document.getElementById("sub_body");
    if (subBodyEl && hwSubmitId) subBodyEl.oninput = () => { hwDrafts[hwSubmitId] = subBodyEl.value; };
    let hwSending = false;
    if (send) send.onclick = async () => {
      if (hwSending) return;
      const err = document.getElementById("sub_err"); err.textContent = "";
      const a = list.find(x => x.id === hwSubmitId);
      if (!a) return;
      if (profile.role === "parent") { err.textContent = "अभिभावक जमा नहीं कर सकते — छात्र अपने login से जमा करे।"; return; }
      let bodyTxt = document.getElementById("sub_body").value.trim();
      const oldSub = mySub(a.id);
      // v99: khaali text se resubmit par purana jawab chup-chaap na mite
      if (!bodyTxt && oldSub?.body) {
        if (!(await taConfirm("Aapne jawab khaali chhoda hai. Purana likha jawab waisa hi rakhein?\n\nCancel dabane par kuch jama nahi hoga।", { okText: "Yes, Keep Old Answer" }))) return;
        bodyTxt = oldSub.body;
      }
      const fCheck = document.getElementById("sub_file").files[0];
      if (fCheck) {
        const okType = /^image\//.test(fCheck.type) || fCheck.type === "application/pdf" || /\.(jpe?g|png|webp|gif|pdf)$/i.test(fCheck.name);
        if (!okType) { err.textContent = "Sirf photo (JPG/PNG) ya PDF file lagegi"; return; }
        if (fCheck.size > 10 * 1024 * 1024) { err.textContent = "File 10 MB se badi hai — chhoti photo/PDF lagayein"; return; }
      }
      const hasFile = !!fCheck || !!oldSub?.file_path;
      if (!bodyTxt && !hasFile) { err.textContent = "Pehle jawab likhein ya photo/file lagayein — khaali homework jama nahi hoga"; return; }
      hwSending = true; send.disabled = true;
      const firstSubmit = !mySub(a.id);
      try {
        let file_path = mySub(a.id)?.file_path || null;
        const f0 = document.getElementById("sub_file").files[0];
        if (f0) {
          const f = await prepareUploadFile(f0);
          const ext = (f.name.split(".").pop() || "bin").toLowerCase();
          file_path = `${me.id}/hw-${a.id}-${Date.now()}.${ext}`;
          const { error: ue } = await sb.storage.from("submissions").upload(file_path, f, { upsert: true });
          if (ue) throw ue;
        }
        const { error } = await sb.from("submissions").upsert({
          assignment_id: a.id, student_id: me.id,
          body: bodyTxt || null,
          file_path, status: "submitted", submitted_at: new Date().toISOString(),
          marks: null, feedback: null, // v99: resubmit = fresh janch, purane ank/tippani saaf
        }, { onConflict: "assignment_id,student_id" });
        if (error) throw error;
        if (firstSubmit) recordStudyActivity(me.id, 15, "hw_" + a.id);
        delete hwDrafts[a.id];
        hwSubmitId = null; toast(firstSubmit ? "होमवर्क जमा हो गया ✅ (+15 XP)" : "होमवर्क dobara जमा हो गया ✅"); renderHomework(true);
      } catch (e) { hwSending = false; send.disabled = false; err.textContent = friendlyErr(e); }
    };
  }
  $app.querySelectorAll("[data-hwfile]").forEach(b => b.onclick = () => openStoredFile("submissions", b.dataset.hwfile));
}

/* ---------------- Attendance ---------------- */
let attClassId = null, attDate = null, attMarks = {}, attSaved = {}, attSearch = "";
let attMarksKey = "", attGen = 0; // v99: marks class+date+slot se bandhe
let attSlot = 1; // v86 (M2): separate same-day batch slots
let attMonth = null; // v44: student attendance calendar month (YYYY-MM)
async function renderAttendance() {
  $app.innerHTML = skeletonHTML("dashboard");
  const today = istToday();
  if (!attDate) attDate = today;
  const clsName = (id) => (myClasses.find(c => c.id === id) || {}).name || "";

  if (isStaff()) {
    if (!attClassId || !myClasses.some(c => c.id === attClassId)) attClassId = myClasses.length ? myClasses[0].id : null;
    const attKey = attClassId + "|" + attDate + "|" + attSlot;
    if (attMarksKey !== attKey) { attMarks = {}; attSaved = {}; attMarksKey = attKey; }
    const myGen = ++attGen;
    // v121: roster bhi hamesha fresh — naya student turant dikhe,
    // attendance/fees data kabhi cache nahi (niyam).
    const rosterP = (async () => {
      const { data: enr, error: enrErr } = await sb.from("enrollments").select("user_id").eq("class_id", attClassId);
      if (enrErr) return { error: enrErr, data: [] };
      const ids = (enr || []).map(e => e.user_id);
      if (!ids.length) return { data: [] };
      return sb.from("profiles").select("id,full_name").in("id", ids);
    })();
    const attRes = await Promise.all([
      rosterP,
      sb.from("attendance").select("student_id,status,session_slot").eq("class_id", attClassId).eq("on_date", attDate).eq("session_slot", attSlot),
    ]);
    if (myGen !== attGen) return; // purani slow query naye class/date par na likhe
    if (firstErr(...attRes)) { showLoadError("✅ Attendance", renderAttendance); return; }
    const studs = attRes[0].data;
    const existing = attRes[1].data;
    attSaved = {};
    (existing || []).forEach(r => { attSaved[r.student_id] = r.status; if (!(r.student_id in attMarks)) attMarks[r.student_id] = r.status; });
    const attDirty = () => Object.keys(attMarks).some(sid => attMarks[sid] !== attSaved[sid]);
    const attSwitch = async (apply) => {
      if (attDirty() && !(await taConfirm("Kuch attendance save nahi hui hai. Bina save kiye badlein? Wo marks kho jayenge.", { okText: "Yes, Change Without Saving" }))) { renderAttendance(); return; }
      apply(); attMarks = {}; attSaved = {}; renderAttendance();
    };
    const allStuds = (studs || []).slice().sort((a, b) => String(a.full_name || "").localeCompare(String(b.full_name || "")));
    const pCnt = allStuds.filter(s => attMarks[s.id] === "present").length;
    const aCnt = allStuds.filter(s => attMarks[s.id] === "absent").length;
    const lCnt = allStuds.filter(s => attMarks[s.id] === "leave").length;
    const aq = attSearch.trim().toLowerCase();
    const visStuds = aq ? allStuds.filter(s => String(s.full_name || "").toLowerCase().includes(aq)) : allStuds;
    $app.innerHTML = `
      <div class="card fee-summary">
        <div class="fee-sum-head">
          <div>
            <h3 class="m-0">✅ Mark Attendance</h3>
            <p class="muted mt-4 txt-sm">एक क्लिक में सभी को उपस्थित करें और सिर्फ़ अनुपस्थित छात्र बदलें</p>
          </div>
          <button type="button" class="light small" id="att_csv">⬇ CSV</button>
        </div>
        <div class="stats mt-md">
          <div class="stat"><div class="si t-green">✅</div><div class="n txt-ok" id="attCntP">${pCnt}</div><div class="l">उपस्थित (P)</div></div>
          <div class="stat"><div class="si t-red">❌</div><div class="n txt-bad" id="attCntA">${aCnt}</div><div class="l">अनुपस्थित (A)</div></div>
          <div class="stat"><div class="si t-amber">🟡</div><div class="n" id="attCntL">${lCnt}</div><div class="l">छुट्टी (L)</div></div>
        </div>
      </div>
      <div class="card">
        <div class="row mb-10">
          <div><label style="margin-top:0">कक्षा • Class</label><select id="att_class">${myClasses.map(c => `<option value="${c.id}" ${c.id === attClassId ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
          <div><label style="margin-top:0">तारीख़ • Date</label><input id="att_date" type="date" value="${attDate}" max="${today}">
            <div class="muted" style="font-size:12.5px; margin-top:4px">${new Date(attDate + "T00:00:00").toLocaleDateString("hi-IN", { weekday: "long", day: "numeric", month: "long" })}${new Date(attDate + "T00:00:00").getDay() === 0 ? " — रविवार है, छुट्टी हो तो उपस्थिति न लगाएँ" : ""}</div></div>
          <div><label style="margin-top:0">Batch / Slot</label><select id="att_slot">${[1, 2, 3, 4].map(n => `<option value="${n}" ${attSlot === n ? "selected" : ""}>Slot ${n}</option>`).join("")}</select></div>
        </div>
        <div class="row mb-10">
          <button type="button" class="small" id="attAllP" style="background:var(--ok)">✅ Mark All Present (${allStuds.length})</button>
          <button type="button" class="light small" id="attAllA">❌ Mark All Absent</button>
        </div>
        ${allStuds.length > 5 ? `<input type="search" id="attSearchIn" value="${esc(attSearch)}" placeholder="🔍 छात्र का नाम खोजें…" style="margin-bottom:10px">` : ""}
        ${visStuds.map(s => `<div class="item"><div class="t" style="font-size:14.5px">${esc(s.full_name)}</div>
          <div style="display:flex; gap:6px; flex:0 0 auto">
            ${[["present", "P", "var(--ok)"], ["absent", "A", "var(--bad)"], ["leave", "L", "#b8860b"]].map(([v, l, col]) => `
              <button type="button" class="small ${attMarks[s.id] === v ? "" : "light"}" data-att="${s.id}:${v}" style="min-width:40px; ${attMarks[s.id] === v ? `background:${col}; color:#fff; border-color:${col}` : ""}">${l}</button>`).join("")}
            <button type="button" class="small light" data-attclear="${s.id}" title="Clear">✕</button>
          </div></div>`).join("") || `<p class="muted my-6">इस कक्षा में कोई छात्र नहीं है।</p>`}
        <button type="button" class="gold" id="att_save" style="width:100%; margin-top:14px" ${pCnt + aCnt + lCnt ? "" : "disabled"}>💾 Save Attendance</button>
      </div>`;
    document.getElementById("att_class").onchange = (e) => attSwitch(() => { attClassId = +e.target.value; });
    document.getElementById("att_date").onchange = (e) => {
      if (e.target.value > today) { toast("Aane wali tareekh ki attendance nahi lag sakti"); e.target.value = attDate; return; }
      if (!e.target.value) { e.target.value = attDate; return; }
      attSwitch(() => { attDate = e.target.value; });
    };
    document.getElementById("att_slot").onchange = (e) => attSwitch(() => { attSlot = +e.target.value; });
    const asIn = document.getElementById("attSearchIn");
    if (asIn) asIn.oninput = () => {
      attSearch = asIn.value;
      const ql = attSearch.trim().toLowerCase();
      $app.querySelectorAll(".item").forEach(row => {
        if (!row.querySelector("[data-att]")) return;
        row.style.display = !ql || row.textContent.toLowerCase().includes(ql) ? "" : "none";
      });
    };
    // v90 (M11): tap par poora page dobara load nahi — sirf button/count badlo
    const paintAtt = () => {
      $app.querySelectorAll("[data-att]").forEach(b => {
        const [sid, v] = b.dataset.att.split(":");
        const col = v === "present" ? "var(--ok)" : v === "absent" ? "var(--bad)" : "#b8860b";
        const on = attMarks[sid] === v;
        b.className = "small" + (on ? "" : " light");
        b.style.cssText = `min-width:40px; ${on ? `background:${col}; color:#fff; border-color:${col}` : ""}`;
      });
      const set = (id, n) => { const el = document.getElementById(id); if (el) el.textContent = n; };
      set("attCntP", allStuds.filter(s => attMarks[s.id] === "present").length);
      set("attCntA", allStuds.filter(s => attMarks[s.id] === "absent").length);
      set("attCntL", allStuds.filter(s => attMarks[s.id] === "leave").length);
      const sv = document.getElementById("att_save");
      if (sv) sv.disabled = !Object.keys(attMarks).length;
    };
    document.getElementById("attAllP").onclick = () => { allStuds.forEach(s => { attMarks[s.id] = "present"; }); paintAtt(); };
    document.getElementById("attAllA").onclick = () => { allStuds.forEach(s => { attMarks[s.id] = "absent"; }); paintAtt(); };
    $app.querySelectorAll("[data-att]").forEach(b => b.onclick = () => {
      const [sid, v] = b.dataset.att.split(":"); attMarks[sid] = v; paintAtt();
    });
    $app.querySelectorAll("[data-attclear]").forEach(b => b.onclick = async () => {
      const sid = b.dataset.attclear;
      if (attSaved[sid] && !(await taConfirm("Is student ki saved attendance clear kar dein? Ye record hat jayega."))) return;
      delete attMarks[sid]; paintAtt();
      if (attSaved[sid]) {
        const { data: del, error } = await sb.from("attendance").delete().eq("student_id", sid).eq("class_id", attClassId).eq("on_date", attDate).eq("session_slot", attSlot).select("student_id");
        if (error || !del || !del.length) { toast("Clear nahi hua — " + (error ? friendlyErr(error) : "अनुमति जाँचें")); renderAttendance(); return; }
        delete attSaved[sid]; toast("Attendance clear ho gayi");
      }
    });
    document.getElementById("att_save").onclick = async (ev) => {
      const rows = Object.entries(attMarks).map(([sid, st]) => ({ student_id: sid, class_id: attClassId, on_date: attDate, session_slot: attSlot, status: st, marked_by: me.id }));
      if (!rows.length) return toast("पहले उपस्थिति मार्क करें");
      const unmarked = allStuds.filter(s => !(s.id in attMarks)).length;
      if (unmarked && !(await taConfirm(`${unmarked} छात्र अभी unmarked हैं। फिर भी save करें? Unmarked छात्रों की कोई attendance दर्ज नहीं होगी।`, { okText: "Yes, Save" }))) return;
      const { data: savedRows, error } = await withBusy(ev.currentTarget, () => sb.from("attendance").upsert(rows, { onConflict: "student_id,class_id,on_date,session_slot" }).select("student_id")) || {};
      if (error) return toast("Error: " + friendlyErr(error));
      if (!savedRows || savedRows.length !== rows.length) return toast("⚠️ Attendance poori save nahi hui — dobara Save dabayein", 5500);
      const changed = rows.filter(r => attSaved[r.student_id] !== r.status).length;
      toast(changed ? `उपस्थिति सेव हो गई ✅ (${changed} अपडेट)` : "उपस्थिति सेव हो गई ✅"); attMarks = {}; renderAttendance();
    };
    document.getElementById("att_csv").onclick = () => {
      if (!allStuds.length) return toast("डाउनलोड करने के लिए कोई छात्र नहीं है");
      downloadCSV(`attendance-${attDate}.csv`, ["Student", "Class", "Date", "Slot", "Status"],
        allStuds.map(s => [s.full_name, clsName(attClassId), attDate, attSlot, attMarks[s.id] || "Not marked"]));
      toast("CSV डाउनलोड हो गई ⬇");
    };
    return;
  }

  // Student view — month calendar (photo 7)
  if (profile.role !== "parent") {
    if (!attMonth) { const nd = new Date(); attMonth = nd.getFullYear() + "-" + String(nd.getMonth() + 1).padStart(2, "0"); }
    const [ay, am] = attMonth.split("-").map(Number);
    const aPad = (n) => String(n).padStart(2, "0");
    const aLastDay = new Date(ay, am, 0).getDate();
    const { data: mrecs, error: mErr } = await sb.from("attendance").select("on_date,status,class_id,session_slot").eq("student_id", me.id)
      .gte("on_date", `${ay}-${aPad(am)}-01`).lte("on_date", `${ay}-${aPad(am)}-${aPad(aLastDay)}`).order("on_date", { ascending: true });
    if (mErr) { showLoadError("✅ Attendance", renderAttendance); return; }
    const mrows = mrecs || [];
    const byDate = {};
    mrows.forEach(r => { if (r.status === "present") byDate[r.on_date] = "present"; else if (!byDate[r.on_date]) byDate[r.on_date] = r.status; });
    const mTotal = mrows.length;
    const mPresent = mrows.filter(r => r.status === "present").length;
    const mAbsent = mrows.filter(r => r.status === "absent").length;
    const mLeave = mrows.filter(r => r.status === "leave").length;
    const mPct = mTotal ? Math.round((mPresent / mTotal) * 100) : null;
    const curMonthKey = today.slice(0, 7);
    const isCurMonth = attMonth >= curMonthKey;
    const RC = 2 * Math.PI * 44;
    const moName = new Date(ay, am - 1, 1).toLocaleDateString("hi-IN", { month: "long", year: "numeric" });
    const firstDow = (new Date(ay, am - 1, 1).getDay() + 6) % 7; // Monday-first
    let cells = "";
    for (let i = 0; i < firstDow; i++) cells += `<div class="cal-cell empty"></div>`;
    for (let d = 1; d <= aLastDay; d++) {
      const ds = `${ay}-${aPad(am)}-${aPad(d)}`;
      const st = byDate[ds];
      cells += `<div class="cal-cell ${st === "present" ? "p" : st === "absent" ? "a" : st === "leave" ? "l" : ""}${ds === today ? " today" : ""}">${d}</div>`;
    }
    const stPill = { present: ["Present", "green"], absent: ["Absent", "red"], leave: ["Leave", "gold"] };
    $app.innerHTML = `
      <div class="card"><h3 class="mt-0">✅ Attendance</h3>
        <div class="cal-head"><button class="light small" id="attPrev">‹ Prev Month</button><div class="mo">${moName}</div><button class="light small" id="attNext" ${isCurMonth ? "disabled" : ""}>Next Month ›</button></div>
        <div class="cal-grid" id="attCalGrid">${["सो", "मं", "बु", "गु", "शु", "श", "र"].map(d => `<div class="cal-dow">${d}</div>`).join("")}${cells}</div>
        <div class="cal-legend"><span><span class="dot" style="background:#0e9f6e"></span>उपस्थित</span><span><span class="dot" style="background:#d64541"></span>अनुपस्थित</span><span><span class="dot" style="background:#f2b705"></span>छुट्टी</span></div>
      </div>
      <div class="card"><div class="ring-wrap" style="flex-wrap:wrap">
        <div style="flex:1; min-width:180px"><h3 class="mt-0 mb-4">📊 This Month's Summary</h3>
          <div class="drow"><span class="dl">कुल क्लास</span><span class="dv">${mTotal}</span></div>
          <div class="drow"><span class="dl">उपस्थित</span><span class="dv txt-ok">${mPresent}</span></div>
          <div class="drow"><span class="dl">अनुपस्थित</span><span class="dv txt-bad">${mAbsent}</span></div>
          ${mLeave ? `<div class="drow"><span class="dl">छुट्टी</span><span class="dv" style="color:#8a6400">${mLeave}</span></div>` : ""}
        </div>
        <div class="ring">
          <svg width="104" height="104"><circle cx="52" cy="52" r="44" stroke="#e6ecf6" stroke-width="10" fill="none"/>
          <circle cx="52" cy="52" r="44" stroke="#0e9f6e" stroke-width="10" fill="none" stroke-linecap="round" stroke-dasharray="${RC}" stroke-dashoffset="${RC - (RC * (mPct || 0)) / 100}"/></svg>
          <div class="ring-c">${mPct === null ? "—" : mPct + "%"}<br><span style="font-size:11px; color:var(--muted)">${mPct === null ? "रिकॉर्ड नहीं" : "उपस्थिति"}</span></div>
        </div>
      </div></div>
      <div class="card"><h3 class="mt-0">📋 Details</h3>
        ${[...mrows].reverse().map(r => `<div class="item"><div><div class="t txt-md">${new Date(r.on_date + "T00:00:00").toLocaleDateString("hi-IN", { weekday: "short", day: "numeric", month: "short" })}</div>
          <div class="s">${esc(clsName(r.class_id))}${r.session_slot ? " • Slot " + r.session_slot : ""}</div></div>
          <span class="pill ${(stPill[r.status] || ["—", "grey"])[1]}">${(stPill[r.status] || ["—"])[0]}</span></div>`).join("") || `<p class="muted m-0">इस महीने कोई उपस्थिति दर्ज नहीं है।</p>`}
      </div>`;
    const setMonth = (delta) => { const d = new Date(ay, am - 1 + delta, 1); attMonth = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); renderAttendance(); };
    document.getElementById("attPrev").onclick = () => setMonth(-1);
    document.getElementById("attNext").onclick = () => { if (!isCurMonth) setMonth(1); };
    return;
  }

  // Parent view
  const { data: recs, error: recErr } = await sb.from("attendance").select("student_id,class_id,on_date,status,session_slot").order("on_date", { ascending: false }).limit(60);
  if (recErr) { showLoadError("✅ Attendance", renderAttendance); return; }
  let nameOf = () => "";
  if (profile.role === "parent" && (recs || []).length) {
    const ids = [...new Set(recs.map(r => r.student_id))];
    const { data: kids } = await sb.from("profiles").select("id,full_name").in("id", ids);
    nameOf = (id) => (kids || []).find(k => k.id === id)?.full_name || "Student";
  }
  const mine = (recs || []);
  const total = mine.length, present = mine.filter(r => r.status === "present").length;
  const pct = total ? Math.round((present / total) * 100) : 0;
  $app.innerHTML = `
    <div class="card"><h3>✅ ${profile.role === "parent" ? "Children's Attendance" : "My Attendance"}</h3>
      <div class="stats">
        <div class="stat"><div class="si t-green">🙋</div><div class="n">${present}</div><div class="l">Present Days</div></div>
        <div class="stat"><div class="si t-blue">📅</div><div class="n">${total}</div><div class="l">Total Days</div></div>
        <div class="stat"><div class="si t-amber">📊</div><div class="n">${pct}%</div><div class="l">Attendance</div></div>
      </div></div>
    <div class="card"><h3>Recent Attendance</h3>
      ${mine.map(r => `<div class="item"><div><div class="t txt-md">${new Date(r.on_date + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</div>
        <div class="s">${esc(clsName(r.class_id))}${r.session_slot ? " • Slot " + r.session_slot : ""}${profile.role === "parent" ? " • " + esc(nameOf(r.student_id)) : ""}</div></div>
        <span class="pill ${r.status === "present" ? "green" : r.status === "absent" ? "red" : "gold"}">${r.status}</span></div>`).join("") || `<p class="muted">No attendance recorded yet.</p>`}
    </div>`;
}

/* ---------------- Timetable ---------------- */
let ttClassId = null;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ttDataCache = new Map();
async function renderTimetable(force) {
  if (!myClasses.some(c => c.id === ttClassId)) ttClassId = myClasses.length ? myClasses[0].id : null;
  const ttHit = ttDataCache.get(ttClassId);
  if (force || !ttHit || Date.now() - ttHit.t >= 60000) $app.innerHTML = skeletonHTML("list");
  let entries, subjects, staffList;
  if (!force && ttHit && Date.now() - ttHit.t < 60000) {
    ({ entries, subjects, staffList } = ttHit);
  } else {
    const ttRes = await Promise.all([
      sb.from("timetable_entries").select("id,class_id,subject_id,teacher_id,weekday,starts_at,ends_at").eq("class_id", ttClassId).order("starts_at"),
      fetchSubjects(),
      // v99: teacher ke naam sabko (sirf naam) — pehle chhatron ko
      // timetable me teacher kabhi dikhta hi nahi tha.
      taCached("staff_list", 300000, () => sb.from("profiles").select("id,full_name,role").in("role", ["teacher", "admin"])),
    ]);
    // staff naam na mile to timetable phir bhi khule (naam ke bina)
    if (firstErr(ttRes[0], ttRes[1])) { showLoadError("🗓️ Timetable", () => renderTimetable(true), firstErr(ttRes[0], ttRes[1])); return; }
    entries = ttRes[0].data; subjects = ttRes[1].data; staffList = ttRes[2].data;
    ttDataCache.set(ttClassId, { t: Date.now(), entries, subjects, staffList });
  }
  const subName = (id) => (subjects || []).find(s => s.id === id)?.name || "—";
  const staffName = (id) => (staffList || []).find(s => s.id === id)?.full_name || "";
  const fmt = (t) => (t || "").slice(0, 5);
  $app.innerHTML = `
    <div class="card"><h3>🗓️ Timetable</h3>
      <div class="row">${myClasses.map(c => `<button class="${c.id === ttClassId ? "" : "light"}" data-ttcls="${c.id}">${esc(c.name)}</button>`).join("")}</div>
    </div>
    ${isStaff() ? `<div class="card"><h3>➕ Add Period</h3>
      <div class="row">
        <div><label>Day</label><select id="tt_day">${WEEKDAYS.map((d, i) => `<option value="${i}">${d}</option>`).join("")}</select></div>
        <div><label>Subject</label><select id="tt_subject">${(subjects || []).filter(s => s.class_id === ttClassId).map(s => `<option value="${s.id}">${esc(subjLabel(s))}</option>`).join("") || `<option value="">— No subject —</option>`}</select></div>
      </div>
      <div class="row">
        <div><label>Start</label><input id="tt_from" type="time" value="09:00"></div>
        <div><label>End</label><input id="tt_to" type="time" value="09:45"></div>
        <div><label>Teacher</label><select id="tt_teacher"><option value="">— None —</option>${(staffList || []).map(s => `<option value="${s.id}">${esc(s.full_name)}</option>`).join("")}</select></div>
      </div>
      <div class="error" id="tt_err"></div>
      <button class="gold w-full" id="tt_add">Add Period</button>
      <button class="light w-full mt-sm" id="tt_cancel">Cancel</button></div>` : ""}
    ${WEEKDAYS.map((d, i) => {
      const dayEntries = (entries || []).filter(e => e.weekday === i);
      if (!dayEntries.length) return "";
      return `<div class="card"><h3>${d}</h3>
        ${dayEntries.map(e => `<div class="item"><div><div class="t txt-md">${esc(subName(e.subject_id))}</div>
          <div class="s">🕐 ${fmt(e.starts_at)} – ${fmt(e.ends_at)}${e.teacher_id && staffName(e.teacher_id) ? " • 👨‍🏫 " + esc(staffName(e.teacher_id)) : ""}</div></div>
          ${isStaff() ? `<span style="display:flex;gap:6px"><button class="light small" data-ttedit="${e.id}">✏️ Edit</button><button class="danger small" data-ttdel="${e.id}">✕</button></span>` : ""}</div>`).join("")}
      </div>`;
    }).join("") || `<div class="card"><p class="muted">This class's timetable has not been made yet.</p></div>`}`;

  $app.querySelectorAll("[data-ttcls]").forEach(b => b.onclick = () => { ttClassId = +b.dataset.ttcls; renderTimetable(); });
  if (isStaff()) {
    let ttEditId = null;
    const ttAddBtn = document.getElementById("tt_add");
    const ttCancelBtn = document.getElementById("tt_cancel");
    const syncTtGuard = guardForm(ttAddBtn, ["tt_day", "tt_subject", "tt_from", "tt_to"], () =>
      !!fv("tt_subject") && !!fv("tt_from") && !!fv("tt_to") && fv("tt_to") > fv("tt_from"));
    ttCancelBtn.onclick = () => {
      ttEditId = null;
      clearFields(["tt_teacher"]);
      document.getElementById("tt_day").selectedIndex = 0;
      document.getElementById("tt_subject").selectedIndex = 0;
      document.getElementById("tt_from").value = "09:00";
      document.getElementById("tt_to").value = "09:45";
      ttAddBtn.textContent = "Add Period";
      document.getElementById("tt_err").textContent = "";
      syncTtGuard();
    };
    $app.querySelectorAll("[data-ttedit]").forEach(b => b.onclick = () => {
      const e = (entries || []).find(x => x.id === +b.dataset.ttedit); if (!e) return;
      ttEditId = e.id;
      document.getElementById("tt_day").value = e.weekday;
      document.getElementById("tt_subject").value = e.subject_id || "";
      document.getElementById("tt_from").value = fmt(e.starts_at);
      document.getElementById("tt_to").value = fmt(e.ends_at);
      document.getElementById("tt_teacher").value = e.teacher_id || "";
      ttAddBtn.textContent = "💾 Save Period";
      syncTtGuard();
      ttAddBtn.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    ttAddBtn.onclick = async () => {
      const err = document.getElementById("tt_err"); err.textContent = "";
      const from = document.getElementById("tt_from").value, to = document.getElementById("tt_to").value;
      const day = +document.getElementById("tt_day").value;
      if (!from || !to) { err.textContent = "Choose the time"; return; }
      if (to <= from) { err.textContent = "End time, start time ke baad hona chahiye"; return; }
      const clash = (entries || []).find(e => e.id !== ttEditId && e.weekday === day && fmt(e.starts_at) < to && from < fmt(e.ends_at));
      if (clash && !(await taConfirm(`Is samay par pehle se period hai: ${subName(clash.subject_id)} (${fmt(clash.starts_at)} – ${fmt(clash.ends_at)}).\n\nPhir bhi ${ttEditId ? "save" : "add"} करें?`))) return;
      const row = {
        class_id: ttClassId, weekday: day,
        subject_id: document.getElementById("tt_subject").value ? +document.getElementById("tt_subject").value : null,
        teacher_id: document.getElementById("tt_teacher").value || null,
        starts_at: from, ends_at: to };
      const { data: savedTt, error } = await withBusy(ttAddBtn, () => ttEditId
        ? sb.from("timetable_entries").update(row).eq("id", ttEditId).select("id")
        : sb.from("timetable_entries").insert(row).select("id")) || {};
      if (error) { err.textContent = friendlyErr(error); return; }
      if (!savedTt || !savedTt.length) { err.textContent = "सेव नहीं हुआ — कृपया अनुमति या नेटवर्क जाँचें"; return; }
      toast(ttEditId ? "Period updated 🗓️" : "Period added 🗓️"); renderTimetable(true);
    };
    $app.querySelectorAll("[data-ttdel]").forEach(b => b.onclick = async () => {
      const e = (entries || []).find(x => x.id === +b.dataset.ttdel);
      if (!(await taConfirm(`Ye period delete करें?${e ? `\n${WEEKDAYS[e.weekday]} • ${subName(e.subject_id)} • ${fmt(e.starts_at)} – ${fmt(e.ends_at)}` : ""}`))) return;
      const { data: del, error } = await sb.from("timetable_entries").delete().eq("id", +b.dataset.ttdel).select("id");
      if (error) return toast("Error: " + friendlyErr(error));
      if (!del || !del.length) return toast("Delete नहीं हुआ — अनुमति जाँचें");
      toast("Period deleted"); renderTimetable(true);
    });
  }
}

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
    pickerCache.clear();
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
    studyDataCache = null;
    toast("📗 Notes saved — students can see them in the Notes section");
  };
}
