/* Brand logo — v126 zero-waste probe (eliminates repeated 400 Bad Request errors on every boot). */
import { SUPABASE_URL } from "../config.js?v=16";

export const BRAND_LOGO_URL = `${SUPABASE_URL}/storage/v1/object/public/images/branding/logo.png`;
export const BUNDLED_LOGO = "icon.svg?v=31";
const MISS_KEY = "ta_logo_missing_at";
const MISS_TTL_MS = 60 * 60 * 1000; // 1 hour negative cache when no custom logo is uploaded

let _probeState = null; // null | "ok" | "missing"
let _probeInflight = null;

export const brandLogoURL = () => {
  let v = "";
  try { v = localStorage.getItem("logo_v") || ""; } catch (_) {}
  return BRAND_LOGO_URL + "?v=" + (v || "1");
};

export function resetBrandLogoProbe() {
  _probeState = null;
  _probeInflight = null;
  try { localStorage.removeItem(MISS_KEY); } catch (_) {}
}

function swapAll(root, url) {
  root.querySelectorAll("img.brand-logo").forEach((img) => {
    if (img.getAttribute("src") !== url) img.src = url;
    if ("zoom" in img.dataset) img.dataset.zoom = url;
  });
}

export function applyBrandLogo(root = document) {
  const url = brandLogoURL();
  if (_probeState === "ok") { swapAll(root, url); return; }
  if (_probeState === "missing") return; // keep bundled icon.svg?v=31 with zero network error
  // If no custom logo_v was explicitly uploaded, respect 1h negative cache to avoid HTTP 400 every load.
  try {
    const hasCustomV = !!localStorage.getItem("logo_v");
    const missAt = Number(localStorage.getItem(MISS_KEY) || "0");
    if (!hasCustomV && missAt && Date.now() - missAt < MISS_TTL_MS) {
      _probeState = "missing";
      return;
    }
  } catch (_) {}
  if (!_probeInflight) {
    _probeInflight = new Promise((resolve) => {
      const probe = new Image();
      probe.decoding = "async";
      probe.onload = () => { _probeState = "ok"; resolve(true); };
      probe.onerror = () => {
        _probeState = "missing";
        try { localStorage.setItem(MISS_KEY, String(Date.now())); } catch (_) {}
        resolve(false);
      };
      probe.src = url;
    }).finally(() => { _probeInflight = null; });
  }
  _probeInflight.then((ok) => { if (ok) swapAll(root, url); });
}
