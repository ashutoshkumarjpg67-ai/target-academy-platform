/* Target Academy — AI Markdown & Math Formatter (Stage 2 modularisation) */
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function aiMath(t) {
  t = t.replace(/\\text\{([^}]*)\}/g, "$1").replace(/\\mathrm\{([^}]*)\}/g, "$1").replace(/\\mathbf\{([^}]*)\}/g, "$1");
  t = t.replace(/\\xrightarrow\s*(?:\[([^\]]*)\])?\s*(?:\{([^}]*)\})?/g,
    (m, below, above) => { const parts = [below, above].filter(x => x && x.trim()); return parts.length ? ` → (${parts.join(", ")}) ` : " → "; });
  t = t.replace(/\\rightarrow/g, "→").replace(/\\leftarrow/g, "←").replace(/\\to(?![a-zA-Z])/g, "→");
  t = t.replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "($1)/($2)");
  t = t.replace(/\\sqrt\{([^}]*)\}/g, "√($1)").replace(/\\sqrt/g, "√");
  t = t.replace(/_\{([^}]*)\}/g, "<sub>$1</sub>").replace(/\^\{([^}]*)\}/g, "<sup>$1</sup>");
  t = t.replace(/([A-Za-z0-9\)])_([0-9]+|[a-z])(?![A-Za-z0-9_])/g, "$1<sub>$2</sub>").replace(/([A-Za-z0-9\)])\^([0-9+\-]+|[a-z])(?![A-Za-z0-9])/g, "$1<sup>$2</sup>");
  const sym = { "\\alpha": "α", "\\beta": "β", "\\gamma": "γ", "\\delta": "δ", "\\Delta": "Δ", "\\theta": "θ", "\\lambda": "λ", "\\mu": "μ", "\\pi": "π", "\\sigma": "σ", "\\omega": "ω", "\\Omega": "Ω", "\\times": "×", "\\div": "÷", "\\pm": "±", "\\le": "≤", "\\ge": "≥", "\\neq": "≠", "\\ne": "≠", "\\approx": "≈", "\\infty": "∞", "\\degree": "°", "\\circ": "°", "\\cdot": "·" };
  for (const k in sym) t = t.split(k).join(sym[k]);
  t = t.replace(/\\[,;:! ]/g, " ").replace(/\\([A-Za-z]+)/g, "$1").replace(/\\/g, "");
  return t;
}

/* v135: AI jawab me chipke shabd theek karo — "हलx = 2औरx = 3",
   "ऊर्जाATP(...)" — Devanagari<->Latin/ank seema par space, aur
   Devanagari ke saath chipka Arabic-script kachra hatao. Code span
   surakshit rakhe jate hain taaki formula/code na bigde. */
export function aiFixSpacing(s) {
  s = String(s || "");
  s = s.replace(/([\u0900-\u097F])[\u0600-\u06FF\u0750-\u077F]+/g, "$1");
  s = s.replace(/[\u0600-\u06FF\u0750-\u077F]+([\u0900-\u097F])/g, "$1");
  s = s.replace(/([\u0900-\u097F])([A-Za-z])/g, "$1 $2");
  s = s.replace(/([A-Za-z])([\u0900-\u097F])/g, "$1 $2");
  s = s.replace(/([0-9])([\u0900-\u097F])/g, "$1 $2");
  /* v136: live QA me phir chipka mila — "चरण 1:बीच", "चरण1", "(ATP)ऊर्जा" */
  s = s.replace(/([:;])([\u0900-\u097F])/g, "$1 $2");
  s = s.replace(/([\u0900-\u097F])([0-9])/g, "$1 $2");
  s = s.replace(/([\]\)])([\u0900-\u097F])/g, "$1 $2");
  return s;
}

export function aiInline(s) {
  const codeSpans = [];
  s = s.replace(/`([^`]+)`/g, (m, inner) => { codeSpans.push(inner); return "\u0001" + (codeSpans.length - 1) + "\u0002"; });
  s = aiFixSpacing(s);
  s = s.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/__([^_]+)__/g, "<b>$1</b>");
  s = s.replace(/\$\$([^$]+)\$\$/g, (m, inner) => aiMath(inner));
  s = s.replace(/\$([^$]+)\$/g, (m, inner) => aiMath(inner));
  s = aiMath(s);
  s = s.replace(/(^|[^*\w])\*([^*\n]+)\*/g, "$1<i>$2</i>");
  s = s.replace(/(<\/(?:b|i)>)(?=[\w\u0900-\u097F])/g, "$1 ");
  s = s.replace(/([\w\u0900-\u097F])(<(?:b|i)>)/g, "$1 $2");
  s = s.replace(/\u0001(\d+)\u0002/g, (m, i) => "<code>" + codeSpans[+i] + "</code>");
  return s;
}

export function aiHTML(text) {
  const lines = String(text || "").split(/\r?\n/);
  const out = [];
  let inCode = false, codeBuf = [], listOpen = false;
  const closeList = () => { if (listOpen) { out.push("</div>"); listOpen = false; } };
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      if (inCode) { out.push(`<pre class="ai-code">${esc(codeBuf.join("\n"))}</pre>`); codeBuf = []; inCode = false; }
      else { closeList(); inCode = true; }
      continue;
    }
    if (inCode) { codeBuf.push(line); continue; }
    const t = line.trim();
    if (!t) { closeList(); continue; }
    if (/^[-*_]{3,}$/.test(t)) { closeList(); out.push('<hr class="ai-hr">'); continue; }
    const h = t.match(/^#{1,4}\s+(.*)$/);
    if (h) { closeList(); out.push(`<div class="ai-h">${aiInline(esc(h[1]))}</div>`); continue; }
    const num = t.match(/^(\d+)[\.\)]\s+(.*)$/);
    if (num) {
      if (!listOpen) { out.push('<div class="ai-list">'); listOpen = true; }
      out.push(`<div class="ai-li ai-num"><span class="ai-n">${num[1]}</span><span>${aiInline(esc(num[2]))}</span></div>`);
      continue;
    }
    const b = t.match(/^[•\-\*]\s+(.*)$/);
    if (b) {
      if (!listOpen) { out.push('<div class="ai-list">'); listOpen = true; }
      out.push(`<div class="ai-li"><span class="ai-dot"></span><span>${aiInline(esc(b[1]))}</span></div>`);
      continue;
    }
    closeList();
    out.push(`<div class="ai-p">${aiInline(esc(t))}</div>`);
  }
  if (inCode && codeBuf.length) out.push(`<pre class="ai-code">${esc(codeBuf.join("\n"))}</pre>`);
  closeList();
  return out.join("");
}
