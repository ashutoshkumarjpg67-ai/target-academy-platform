import {
  esc, istToday, istMonthPeriod, normalizePeriod, periodLabel,
  friendlyErr, emptyStateHTML, roundCurrency, formatPayNote, computeFeeStatus,
} from "./core.js?v=7";
import { skeletonHTML } from "./enhancements.js?v=5";

export function createStaffFees(ctx) {
  const {
    sb, $app, getMe, getProfile, getMyClasses, getNavSeq,
    toast, toastWithNotify, taConfirm, taPrompt, withBusy,
    guardForm, fv, clearFields, notifyUsers, downloadCSV,
  } = ctx;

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
  const me = getMe();
  const profile = getProfile();
  const myClasses = getMyClasses();
  const mySeq = getNavSeq();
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
  if (mySeq !== getNavSeq() || myFeeSeq !== feeRenderSeq) return;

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
  if (mySeq !== getNavSeq() || myFeeSeq !== feeRenderSeq) return;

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

  return {
    renderFeesPage,
    setTab(t) { feeAdminTab = t; },
    reset() {
      feeAdminTab = "records";
      feeFilterStatus = "all";
      feeFilterClass = "";
      feeSearch = "";
      feeCreateMode = "class";
      feePage = 0;
    },
  };
}
