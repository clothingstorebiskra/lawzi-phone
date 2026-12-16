const STORE_SUPABASE_CONFIG = {
  url: "https://sibakrfvqobsgnjcwwgx.supabase.co",
  key: "sb_publishable_48-jjzu8UfPZ5QAftyUSZQ_oKh6u4qh"
};

const STORE_WHATSAPP_KEY = "lawzi_store_whatsapp_v1";
const STORE_STAFF_PHONES_KEY = "lawzi_store_staff_phones_v1";
const DEFAULT_STORE_WHATSAPP = "213774890097";
const STORE_LOGO_SRC = "lawzi-logo.jpg";

function normalizeStoreWhatsapp(val) {
  let rawStr = String(val || "");
  const waMatch = rawStr.match(/wa\.me\/([0-9+]+)/i);
  if (waMatch && waMatch[1]) {
    rawStr = waMatch[1];
  }
  let digits = rawStr.replace(/[^0-9]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith("0")) {
    digits = "213" + digits.slice(1);
  }
  return digits || DEFAULT_STORE_WHATSAPP;
}

function getActiveStoreWhatsapp() {
  try {
    const saved = localStorage.getItem(STORE_WHATSAPP_KEY);
    return normalizeStoreWhatsapp(saved || DEFAULT_STORE_WHATSAPP);
  } catch (e) {
    return DEFAULT_STORE_WHATSAPP;
  }
}

function buildWhatsAppUrl(phoneDigits, messageText = "") {
  const cleanPhone = normalizeStoreWhatsapp(phoneDigits);
  const base = `https://wa.me/${cleanPhone}`;
  if (!messageText) return base;
  return `${base}?text=${encodeURIComponent(String(messageText))}`;
}

function sanitizeWhatsAppHref(rawHref, fallbackPhone = null) {
  const fallback = normalizeStoreWhatsapp(fallbackPhone || getActiveStoreWhatsapp());
  const str = String(rawHref || "").trim();
  if (!str) return buildWhatsAppUrl(fallback);

  const match = str.match(/https?:\/\/(?:api\.whatsapp\.com\/send\?phone=|wa\.me\/)([0-9]+)(?:\?text=([^"'\s)]+))?/i);
  if (match && match[1]) {
    const phone = normalizeStoreWhatsapp(match[1]);
    const rawText = match[2] ? decodeURIComponent(match[2]) : "";
    return buildWhatsAppUrl(phone, rawText);
  }

  return buildWhatsAppUrl(fallback);
}

function openWhatsAppUrl(url) {
  const cleanUrl = sanitizeWhatsAppHref(url);
  if (!cleanUrl) return;
  try {
    const win = window.open(cleanUrl, "_blank", "noopener,noreferrer");
    if (!win || win.closed || typeof win.closed === "undefined") {
      window.location.assign(cleanUrl);
    }
  } catch (e) {
    window.location.assign(cleanUrl);
  }
}

function getStaffContactNumbers() {
  try {
    const raw = localStorage.getItem(STORE_STAFF_PHONES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(item => {
        const clean = normalizeStoreWhatsapp(item?.phone || "");
        const label = String(item?.label || "").trim() || "عامل المحل";
        return clean && clean.length >= 8 ? { label, phone: clean } : null;
      })
      .filter(Boolean);
  } catch (e) {
    return [];
  }
}

function getAllContactNumbers() {
  const mainNum = getActiveStoreWhatsapp();
  const list = [{ label: "المالك / المحل", phone: mainNum }];
  getStaffContactNumbers().forEach((st, idx) => {
    if (st.phone !== mainNum) {
      list.push({ label: st.label || `عامل ${idx + 1}`, phone: st.phone });
    }
  });
  return list;
}

function formatDisplayWhatsapp(numDigits) {
  const clean = normalizeStoreWhatsapp(numDigits);
  return `+${clean}`;
}

const STORE_WHATSAPP_NUMBER = getActiveStoreWhatsapp();

function storeSbHeaders(prefer = "return=representation") {
  return {
    "Content-Type": "application/json",
    "apikey": STORE_SUPABASE_CONFIG.key,
    "Authorization": `Bearer ${STORE_SUPABASE_CONFIG.key}`,
    "Prefer": prefer
  };
}

async function storeSbSelect(table, query = "") {
  try {
    const res = await fetch(`${STORE_SUPABASE_CONFIG.url}/rest/v1/${table}${query}`, {
      method: "GET",
      headers: storeSbHeaders()
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}

async function storeSbInsert(table, payload) {
  try {
    const res = await fetch(`${STORE_SUPABASE_CONFIG.url}/rest/v1/${table}`, {
      method: "POST",
      headers: storeSbHeaders("return=representation"),
      body: JSON.stringify(payload)
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}

async function storeSbPatch(table, query, payload) {
  try {
    const res = await fetch(`${STORE_SUPABASE_CONFIG.url}/rest/v1/${table}${query}`, {
      method: "PATCH",
      headers: storeSbHeaders("return=representation"),
      body: JSON.stringify(payload)
    });
    return res.ok;
  } catch (e) {
    return false;
  }
}

async function storeSbDelete(table, query) {
  try {
    const res = await fetch(`${STORE_SUPABASE_CONFIG.url}/rest/v1/${table}${query}`, {
      method: "DELETE",
      headers: storeSbHeaders("return=minimal")
    });
    return res.ok;
  } catch (e) {
    return false;
  }
}

const STORE_THEME_KEY = "lawzi_theme_mode";
const EXTRA_PRODUCTS_KEY = "lawzi_extra_products_v1";
const OWNER_ORDERS_KEY = "lawzi_owner_orders_v1";
const OWNER_REPAIRS_KEY = "lawzi_owner_repairs_v1";

const defaultStoreProducts = [];

let cart = [];
let cardQtyMap = {};
let currentCategory = "الكل";
let cloudProducts = [];
let activeIdxGroup1 = 0;
let activeIdxGroup2 = 0;
let lastListGroup1 = [];
let lastListGroup2 = [];

function parseStorePrice(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  const cleaned = String(val ?? "").replace(/[^0-9.-]/g, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function fmtStorePrice(num) {
  return `${parseStorePrice(num).toLocaleString("en-US")} د.ج`;
}

function hasExplicitQuantity(item) {
  return item && item.quantity !== undefined && item.quantity !== null && item.quantity !== "";
}

function getProductStockQuantity(item) {
  if (!hasExplicitQuantity(item)) return null;
  const parsed = parseInt(item.quantity, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function isProductOutOfStock(item) {
  const stockQty = getProductStockQuantity(item);
  return stockQty !== null && stockQty <= 0;
}

function isProductExpired(item) {
  if (!item || !item.expiresAt) return false;
  const exp = Number(item.expiresAt);
  if (!Number.isFinite(exp) || exp <= 0) return false;
  return Date.now() >= exp;
}

function getRemainingTimerText(item) {
  if (!item || !item.expiresAt) return "";
  const exp = Number(item.expiresAt);
  const diffMs = exp - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return "";
  const totalSec = Math.floor(diffMs / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `⏳ متبقي ${hrs}س ${mins}د`;
  if (mins > 0) return `⏳ متبقي ${mins}د ${secs}ث`;
  return `⏳ متبقي ${secs}ث`;
}

function getCardDraftQty(productId) {
  const k = String(productId);
  const q = Number(cardQtyMap[k] ?? 1);
  const prod = getAllStoreProducts().find(p => String(p.id) === k);
  const maxStock = prod ? getProductStockQuantity(prod) : null;
  const baseQty = Number.isFinite(q) && q >= 1 ? Math.floor(q) : 1;
  if (maxStock !== null && maxStock > 0) {
    return Math.min(baseQty, maxStock);
  }
  return baseQty;
}

function adjustCardQty(productId, delta, event) {
  if (event) event.stopPropagation();
  const k = String(productId);
  const prod = getAllStoreProducts().find(p => String(p.id) === k);
  const maxStock = prod ? getProductStockQuantity(prod) : null;
  const current = getCardDraftQty(productId);
  let next = Math.max(1, current + delta);
  if (maxStock !== null && maxStock > 0) {
    next = Math.min(next, maxStock);
  }
  cardQtyMap[k] = next;
  renderAllCarousels();
}

function readLocalExtraProducts() {
  try {
    const raw = localStorage.getItem(EXTRA_PRODUCTS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    const activeOnly = list.filter(p => !isProductExpired(p) && !isProductOutOfStock(p));
    if (activeOnly.length !== list.length) {
      localStorage.setItem(EXTRA_PRODUCTS_KEY, JSON.stringify(activeOnly));
    }
    return activeOnly;
  } catch (e) {
    return [];
  }
}

function normalizeProductImg(rawImg) {
  if (!rawImg || typeof rawImg !== "string" || rawImg.includes("data:image/svg+xml")) {
    return `<img src="${STORE_LOGO_SRC}" alt="Lawzi Phone" style="max-width:100%; max-height:105px; width:auto; height:auto; object-fit:contain; border-radius:10px; display:block; margin:0 auto;" />`;
  }
  return rawImg
    .replace(/class="prod-photo"/g, 'class="cf-prod-photo"')
    .replace(
      /<img /g,
      '<img style="max-width:100%; max-height:105px; width:auto; height:auto; object-fit:contain; border-radius:10px; display:block; margin:0 auto;" '
    );
}

function getAllStoreProducts() {
  const localExtra = readLocalExtraProducts();
  const activeCloud = (Array.isArray(cloudProducts) ? cloudProducts : []).filter(
    p => !isProductExpired(p) && !isProductOutOfStock(p)
  );
  const merged = [...localExtra, ...activeCloud];
  const seen = new Set();
  const uniqueExtra = [];

  for (const item of merged) {
    if (!item || !item.name || isProductExpired(item) || isProductOutOfStock(item)) continue;
    const key = String(item.id ?? item.name);
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueExtra.push({
      ...item,
      id: item.id ?? Date.now() + Math.floor(Math.random() * 1000),
      rank: item.rank || "جديد",
      name: item.name,
      category: item.category || "الهواتف",
      price: parseStorePrice(item.price),
      quantity: hasExplicitQuantity(item) ? getProductStockQuantity(item) : undefined,
      img: normalizeProductImg(item.img),
      expiresAt: item.expiresAt || null
    });
  }

  return [...uniqueExtra, ...defaultStoreProducts.filter(p => !isProductExpired(p) && !isProductOutOfStock(p))];
}

(function injectCardControlsStyles() {
  if (document.getElementById("lawziCardControlsStyle")) return;
  const st = document.createElement("style");
  st.id = "lawziCardControlsStyle";
  st.textContent = `
    .cf-card-actions {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 7px;
      width: 100%;
      margin-top: 6px;
    }
    .cf-qty-stepper {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      background: rgba(15, 23, 42, 0.55);
      border: 1px solid rgba(148, 197, 255, 0.28);
      border-radius: 10px;
      padding: 2px 6px;
    }
    .cf-qty-btn {
      width: 25px;
      height: 25px;
      border-radius: 7px;
      border: 1px solid rgba(148, 197, 255, 0.35);
      background: rgba(30, 58, 138, 0.65);
      color: #ffffff;
      font-weight: 800;
      font-size: 0.92rem;
      line-height: 1;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .cf-qty-btn:hover {
      background: #2563eb;
    }
    .cf-qty-val {
      min-width: 20px;
      text-align: center;
      font-weight: 800;
      font-size: 0.88rem;
      color: #f8fafc;
    }
    .cf-add-btn {
      width: 92%;
      max-width: 195px;
      padding: 7px 10px;
      border-radius: 10px;
      border: none;
      background: linear-gradient(135deg, #2563eb, #0284c7);
      color: #ffffff;
      font-weight: 800;
      font-size: 0.82rem;
      cursor: pointer;
      white-space: nowrap;
      box-shadow: 0 6px 16px rgba(2, 132, 199, 0.35);
    }
    .cf-add-btn:hover {
      filter: brightness(1.08);
    }
    @media (max-width: 768px) {
      .cf-card-actions {
        gap: 6px;
        margin-top: 4px;
      }
      .cf-qty-stepper {
        gap: 5px;
        padding: 2px 5px;
      }
      .cf-qty-btn {
        width: 22px;
        height: 22px;
        font-size: 0.85rem;
      }
      .cf-add-btn {
        width: 100%;
        padding: 6px 8px;
        font-size: 0.76rem;
      }
    }
    .lawzi-direct-confirm-btn {
      width: 100%;
      padding: 11px 14px;
      border-radius: 12px;
      border: none;
      background: linear-gradient(135deg, #2563eb, #0284c7);
      color: #ffffff;
      font-weight: 800;
      font-size: 0.9rem;
      cursor: pointer;
      box-shadow: 0 8px 20px rgba(2, 132, 199, 0.35);
    }
    .lawzi-direct-confirm-btn:hover {
      filter: brightness(1.07);
    }
    #productDetailsModal .modal-box {
      max-height: 88vh;
      overflow-y: auto;
    }
    @media (max-width: 768px) {
      #productDetailsModal .modal-box {
        width: calc(100% - 24px);
        max-height: 85vh;
        padding: 14px;
      }
    }
  `;
  document.head.appendChild(st);
})();

function ensureDirectOrderButton() {
  const cartModal = document.getElementById("cartModal");
  if (!cartModal || document.getElementById("directSiteConfirmBtn")) return;

  const actionsRow = cartModal.querySelector(".modal-actions-row");
  if (!actionsRow) return;

  const callLink = actionsRow.querySelector('a[href^="tel:"]');
  if (callLink) {
    callLink.style.display = "none";
  }

  const directBtn = document.createElement("button");
  directBtn.type = "button";
  directBtn.id = "directSiteConfirmBtn";
  directBtn.className = "lawzi-direct-confirm-btn order-glow-btn";
  directBtn.textContent = "تأكيد الطلب مباشرة";
  directBtn.addEventListener("click", () => {
    submitDirectOrderFromSite();
  });

  actionsRow.prepend(directBtn);
}

function getSelectedContactPhone() {
  const sel = document.getElementById("storeContactRecipientSelect");
  if (sel && sel.value) {
    return normalizeStoreWhatsapp(sel.value);
  }
  return getActiveStoreWhatsapp();
}

function renderContactRecipientsUi() {
  const contacts = getAllContactNumbers();
  const mainWa = getActiveStoreWhatsapp();
  const formattedMain = formatDisplayWhatsapp(mainWa);

  document.querySelectorAll('a[href*="wa.me/"], a[href*="whatsapp.com"]').forEach(link => {
    const cleanHref = sanitizeWhatsAppHref(link.getAttribute("href"), mainWa);
    link.setAttribute("href", cleanHref);
    link.removeAttribute("target");
    link.removeAttribute("rel");

    if (!link.dataset.waBound) {
      link.dataset.waBound = "1";
      link.addEventListener("click", (ev) => {
        ev.preventDefault();
        const targetHref = sanitizeWhatsAppHref(link.getAttribute("href"), getActiveStoreWhatsapp());
        openWhatsAppUrl(targetHref);
      });
    }

    const txt = (link.textContent || "").trim();
    if (/واتساب|whatsapp|\+?\d{8,}/i.test(txt)) {
      const replacedText = txt.replace(/(\+?\d[\d\s-]{7,}\d)/g, formattedMain);
      if (replacedText !== txt) {
        link.textContent = replacedText;
      } else if (txt.includes("واتساب")) {
        link.textContent = `تواصل مع المالك عبر واتساب (${formattedMain})`;
      }
    }
  });

  document.querySelectorAll('a[href^="tel:"]').forEach(link => {
    link.setAttribute("href", `tel:+${mainWa}`);
    const txt = (link.textContent || "").trim();
    if (/(\+?\d[\d\s-]{7,}\d)/.test(txt)) {
      link.textContent = txt.replace(/(\+?\d[\d\s-]{7,}\d)/g, formattedMain);
    }
  });

  const modals = [document.getElementById("cartModal"), document.getElementById("partModal")];
  modals.forEach((modal, idx) => {
    if (!modal) return;
    const actionsRow = modal.querySelector(".modal-actions-row");
    if (!actionsRow) return;

    let pickerWrap = modal.querySelector(".lawzi-contact-picker");
    if (!pickerWrap) {
      pickerWrap = document.createElement("div");
      pickerWrap.className = "lawzi-contact-picker";
      pickerWrap.style.cssText =
        "margin-bottom:10px; padding:9px 11px; border-radius:11px; background:var(--bg-main); border:1px solid var(--border-color);";
      actionsRow.insertAdjacentElement("beforebegin", pickerWrap);
    }

    if (contacts.length <= 1) {
      pickerWrap.style.display = "none";
      return;
    }

    pickerWrap.style.display = "block";
    const selectId = idx === 0 ? "storeContactRecipientSelect" : "partContactRecipientSelect";
    const prevVal = document.getElementById(selectId)?.value || "";
    pickerWrap.innerHTML = `
      <label style="display:block; font-size:0.78rem; font-weight:800; color:var(--text-muted); margin-bottom:4px;">اختر رقم المحل أو العامل للتواصل عبر واتساب / الاتصال:</label>
      <select id="${selectId}" class="form-select" style="margin-bottom:0; padding:7px 10px; font-size:0.82rem;">
        ${contacts
          .map(
            c => `<option value="${c.phone}">${c.label} (+${c.phone})</option>`
          )
          .join("")}
      </select>
    `;

    const selEl = document.getElementById(selectId);
    if (selEl && prevVal && contacts.some(c => c.phone === prevVal)) {
      selEl.value = prevVal;
    }
    const callBtnInModal = modal.querySelector('a[href^="tel:"]');
    if (selEl && callBtnInModal) {
      callBtnInModal.setAttribute("href", `tel:+${selEl.value}`);
      selEl.addEventListener("change", () => {
        callBtnInModal.setAttribute("href", `tel:+${selEl.value}`);
      });
    }
  });

  const fabPop = document.getElementById("fabPopover");
  if (fabPop) {
    fabPop.querySelectorAll(".lawzi-staff-fab-item").forEach(el => el.remove());
    const staffOnly = getStaffContactNumbers();
    staffOnly.forEach(st => {
      const waBtn = document.createElement("button");
      waBtn.type = "button";
      waBtn.className = "fab-action-item lawzi-staff-fab-item";
      waBtn.innerHTML = `<span>واتساب: ${st.label} (+${st.phone})</span><span class="fab-icon-wa">💬</span>`;
      waBtn.addEventListener("click", () => {
        toggleFabMenu();
        openWhatsAppUrl(buildWhatsAppUrl(st.phone, `السلام عليكم ${st.label} - LAWZI PHONE`));
      });

      const telLink = document.createElement("a");
      telLink.className = "fab-action-item lawzi-staff-fab-item";
      telLink.href = `tel:+${st.phone}`;
      telLink.innerHTML = `<span>اتصال: ${st.label} (+${st.phone})</span><span class="fab-icon-phone">📞</span>`;
      telLink.addEventListener("click", () => toggleFabMenu());

      fabPop.appendChild(waBtn);
      fabPop.appendChild(telLink);
    });
  }
}

function syncStoreWhatsappLinks() {
  renderContactRecipientsUi();
}

let storeToastTimer = null;
function showToast(msg) {
  const el = document.getElementById("toastBanner");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(storeToastTimer);
  storeToastTimer = setTimeout(() => {
    el.classList.remove("show");
  }, 2400);
}

function syncStoreFullViewportBg(isDark) {
  const bg = isDark ? "#0b0f17" : "#f9f8f4";
  document.documentElement.style.background = bg;
  document.body.style.background = bg;
}

function applyStoreTheme(isDark) {
  const darkActive = Boolean(isDark);
  document.body.classList.toggle("dark-theme", darkActive);
  syncStoreFullViewportBg(darkActive);
  const iconEl = document.getElementById("themeIcon");
  const labelEl = document.getElementById("themeLabel");
  if (iconEl) iconEl.textContent = darkActive ? "☀️" : "🌙";
  if (labelEl) labelEl.textContent = darkActive ? "فاتح" : "أسود";
  try {
    localStorage.setItem(STORE_THEME_KEY, darkActive ? "dark" : "cream");
  } catch (e) {}
}

function toggleTheme() {
  applyStoreTheme(!document.body.classList.contains("dark-theme"));
}

(function initStoreTheme() {
  try {
    applyStoreTheme(localStorage.getItem(STORE_THEME_KEY) === "dark");
  } catch (e) {
    applyStoreTheme(false);
  }
})();

function getFilteredProducts() {
  const q = (document.getElementById("searchInput")?.value || "").trim().toLowerCase();
  const statusEl = document.getElementById("filterStatusText");
  if (statusEl) {
    statusEl.textContent = q ? `التصنيف: ${currentCategory} • بحث: "${q}"` : `التصنيف: ${currentCategory}`;
  }

  return getAllStoreProducts().filter(p => {
    const matchCat = currentCategory === "الكل" || p.category === currentCategory;
    const matchSearch =
      !q ||
      String(p.name).toLowerCase().includes(q) ||
      String(p.category).toLowerCase().includes(q) ||
      String(p.price).includes(q);
    return matchCat && matchSearch;
  });
}

function bindCarouselSwipe(stage, groupNum) {
  if (!stage || stage.dataset.swipeBound === "1") return;
  stage.dataset.swipeBound = "1";
  let startX = 0;
  let isDown = false;

  stage.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    isDown = true;
    startX = e.clientX;
  });

  stage.addEventListener("pointerup", (e) => {
    if (!isDown) return;
    isDown = false;
    const diff = e.clientX - startX;
    if (Math.abs(diff) > 36) {
      stepCarousel(groupNum, diff < 0 ? 1 : -1);
    }
  });

  stage.addEventListener("pointercancel", () => {
    isDown = false;
  });
}

function renderSingleCarousel(groupNum, list, activeIndex) {
  const stage = document.getElementById(`stageGroup${groupNum}`);
  const dotsRow = document.getElementById(`dotsGroup${groupNum}`);
  const captionTitle = document.getElementById(`captionTitleGroup${groupNum}`);
  const captionCounter = document.getElementById(`captionCounterGroup${groupNum}`);
  if (!stage) return;

  bindCarouselSwipe(stage, groupNum);

  if (!list.length) {
    stage.innerHTML = `<div style="text-align:center; padding:34px 16px; color:var(--text-muted); width:100%;">لا توجد منتجات مطابقة حالياً.</div>`;
    if (dotsRow) dotsRow.innerHTML = "";
    if (captionTitle) captionTitle.textContent = "";
    if (captionCounter) captionCounter.textContent = "0 / 0";
    return;
  }

  const safeIdx = ((activeIndex % list.length) + list.length) % list.length;
  if (groupNum === 1) activeIdxGroup1 = safeIdx;
  else activeIdxGroup2 = safeIdx;

  const isMobile = window.innerWidth <= 768;
  const stepX = isMobile ? 64 : 88;

  stage.innerHTML = list
    .map((p, idx) => {
      const offset = idx - safeIdx;
      const absOffset = Math.abs(offset);
      if (absOffset > 2) return "";

      const translateX = offset * stepX;
      const translateZ = offset === 0 ? 0 : absOffset === 1 ? -72 : -145;
      const rotateY = offset === 0 ? 0 : offset > 0 ? -9 * absOffset : 9 * absOffset;
      const scale =
        offset === 0
          ? 1
          : absOffset === 1
          ? isMobile
            ? 0.78
            : 0.82
          : isMobile
          ? 0.62
          : 0.68;
      const opacity = offset === 0 ? 1 : absOffset === 1 ? 0.64 : 0.28;
      const zIndex = 30 - absOffset * 8;
      const isCenter = offset === 0;
      const qtyDraft = getCardDraftQty(p.id);
      const timerLabel = getRemainingTimerText(p);

      return `
        <div role="group"
             aria-roledescription="slide"
             aria-label="${idx + 1} من ${list.length}: ${p.name}"
             aria-hidden="${isCenter ? "false" : "true"}"
             class="cf-card ${isCenter ? "is-active" : ""}"
             style="transform: translate3d(${translateX}%, 0px, ${translateZ}px) rotateY(${rotateY}deg) scale(${scale}); opacity:${opacity}; z-index:${zIndex};"
             onclick="setCarouselIndex(${groupNum}, ${idx})">
          <div class="cf-rank">${p.rank || "جديد"}</div>
          ${timerLabel ? `<div class="cf-timer-badge">${timerLabel}</div>` : ""}
          <div class="cf-img-wrap" style="${isCenter ? "cursor:pointer;" : ""}" onclick="${isCenter ? `event.stopPropagation(); openProductDetails('${p.id}')` : ""}">${p.img}</div>
          <div class="cf-cat">${p.category}</div>
          <div class="cf-title" style="${isCenter ? "cursor:pointer;" : ""}" onclick="${isCenter ? `event.stopPropagation(); openProductDetails('${p.id}')` : ""}">${p.name}</div>
          <div class="cf-price">${fmtStorePrice(p.price)}</div>
          <div class="cf-card-actions" onclick="event.stopPropagation()">
            <div class="cf-qty-stepper">
              <button type="button" class="cf-qty-btn" onclick="adjustCardQty(${p.id}, -1, event)" aria-label="إنقاص الكمية">-</button>
              <span class="cf-qty-val">${qtyDraft}</span>
              <button type="button" class="cf-qty-btn" onclick="adjustCardQty(${p.id}, 1, event)" aria-label="زيادة الكمية">+</button>
            </div>
            <button type="button" class="cf-add-btn order-glow-btn" onclick="addToCart(${p.id}, ${qtyDraft}, event)">أضف إلى الطلب</button>
          </div>
        </div>
      `;
    })
    .join("");

  if (dotsRow) {
    const maxDots = 18;
    if (list.length <= maxDots) {
      dotsRow.innerHTML = list
        .map(
          (_, i) =>
            `<button type="button" class="cf-dot ${i === safeIdx ? "active" : ""}" onclick="setCarouselIndex(${groupNum}, ${i})" aria-label="منتج ${i + 1}"></button>`
        )
        .join("");
    } else {
      const start = Math.max(0, Math.min(safeIdx - 8, list.length - maxDots));
      const sliceDots = [];
      for (let i = start; i < start + maxDots; i++) {
        sliceDots.push(
          `<button type="button" class="cf-dot ${i === safeIdx ? "active" : ""}" onclick="setCarouselIndex(${groupNum}, ${i})" aria-label="منتج ${i + 1}"></button>`
        );
      }
      dotsRow.innerHTML = sliceDots.join("");
    }
  }

  const currentItem = list[safeIdx];
  if (captionTitle) captionTitle.textContent = currentItem ? `${currentItem.name} — ${fmtStorePrice(currentItem.price)}` : "";
  if (captionCounter) captionCounter.textContent = `${safeIdx + 1} / ${list.length}`;
}

function renderAllCarousels() {
  const filtered = getFilteredProducts();
  const half = Math.ceil(filtered.length / 2);
  const g1 = filtered.slice(0, half);
  const g2 = filtered.length > 1 ? filtered.slice(half) : filtered;

  lastListGroup1 = g1;
  lastListGroup2 = g2;

  renderSingleCarousel(1, g1, activeIdxGroup1);
  renderSingleCarousel(2, g2, activeIdxGroup2);
}

function setCarouselIndex(groupNum, idx) {
  if (groupNum === 1) {
    activeIdxGroup1 = idx;
    renderSingleCarousel(1, lastListGroup1, activeIdxGroup1);
  } else {
    activeIdxGroup2 = idx;
    renderSingleCarousel(2, lastListGroup2, activeIdxGroup2);
  }
}

function stepCarousel(groupNum, delta) {
  if (groupNum === 1) {
    if (!lastListGroup1.length) return;
    activeIdxGroup1 = (activeIdxGroup1 + delta + lastListGroup1.length) % lastListGroup1.length;
    renderSingleCarousel(1, lastListGroup1, activeIdxGroup1);
  } else {
    if (!lastListGroup2.length) return;
    activeIdxGroup2 = (activeIdxGroup2 + delta + lastListGroup2.length) % lastListGroup2.length;
    renderSingleCarousel(2, lastListGroup2, activeIdxGroup2);
  }
}

function selectCategory(cat, btnEl) {
  currentCategory = cat || "الكل";
  activeIdxGroup1 = 0;
  activeIdxGroup2 = 0;
  document.querySelectorAll(".cat-pill-btn").forEach(b => b.classList.remove("active"));
  if (btnEl) btnEl.classList.add("active");
  renderAllCarousels();
}

function resetFilters() {
  currentCategory = "الكل";
  activeIdxGroup1 = 0;
  activeIdxGroup2 = 0;
  const searchInp = document.getElementById("searchInput");
  if (searchInp) searchInp.value = "";
  document.querySelectorAll(".cat-pill-btn").forEach((b, i) => {
    b.classList.toggle("active", i === 0);
  });
  renderAllCarousels();
}

function quickSearchBrand(brandName) {
  const searchInp = document.getElementById("searchInput");
  if (searchInp) {
    searchInp.value = brandName;
    searchInp.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  activeIdxGroup1 = 0;
  activeIdxGroup2 = 0;
  renderAllCarousels();
}

function addToCart(productId, customQty = null, event = null) {
  if (event) event.stopPropagation();
  const prod = getAllStoreProducts().find(p => Number(p.id) === Number(productId));
  if (!prod || isProductOutOfStock(prod)) return;

  const maxStock = getProductStockQuantity(prod);
  let qtyToAdd = customQty !== null ? Math.max(1, Math.floor(Number(customQty) || 1)) : getCardDraftQty(productId);
  if (maxStock !== null && maxStock > 0) {
    qtyToAdd = Math.min(qtyToAdd, maxStock);
  }

  const existing = cart.find(item => Number(item.id) === Number(prod.id));
  if (existing) {
    const nextTotalQty = existing.qty + qtyToAdd;
    existing.qty = maxStock !== null && maxStock > 0 ? Math.min(nextTotalQty, maxStock) : nextTotalQty;
  } else {
    cart.push({
      id: prod.id,
      name: prod.name,
      price: parseStorePrice(prod.price),
      qty: qtyToAdd
    });
  }

  cardQtyMap[String(productId)] = 1;
  updateCartBadge();
  renderCartItems();
  renderAllCarousels();
  showToast(`🛒 تمت إضافة (${qtyToAdd}) من "${prod.name}" إلى الطلب`);
}

function changeCartQty(idx, delta) {
  const item = cart[idx];
  if (!item) return;
  const prod = getAllStoreProducts().find(p => Number(p.id) === Number(item.id));
  const maxStock = prod ? getProductStockQuantity(prod) : null;
  let nextQty = item.qty + delta;
  if (maxStock !== null && maxStock > 0 && nextQty > maxStock) {
    nextQty = maxStock;
  }
  item.qty = nextQty;
  if (item.qty <= 0) {
    cart.splice(idx, 1);
  }
  updateCartBadge();
  renderCartItems();
}

function updateCartBadge() {
  const count = cart.reduce((sum, item) => sum + item.qty, 0);
  const topBadge = document.getElementById("cartCount");
  const bottomBadge = document.getElementById("bottomCartCount");
  if (topBadge) topBadge.textContent = String(count);
  if (bottomBadge) bottomBadge.textContent = String(count);
}

function renderCartItems() {
  const container = document.getElementById("cartItemsList");
  const totalEl = document.getElementById("cartTotalPrice");
  if (!container || !totalEl) return;

  if (!cart.length) {
    container.innerHTML = `<div style="text-align:center; padding:20px; color:var(--text-muted);">السلة فارغة حالياً.</div>`;
    totalEl.textContent = "0 د.ج";
    return;
  }

  const total = cart.reduce((sum, item) => sum + parseStorePrice(item.price) * item.qty, 0);
  totalEl.textContent = fmtStorePrice(total);

  container.innerHTML = cart
    .map(
      (item, idx) => `
      <div class="cart-item-row">
        <div>
          <div style="font-weight:700; font-size:0.9rem;">${item.name}</div>
          <div style="font-size:0.8rem; color:var(--text-muted);">${fmtStorePrice(item.price)}</div>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <button type="button" class="qty-btn" onclick="changeCartQty(${idx}, -1)">-</button>
          <span style="font-weight:800;">${item.qty}</span>
          <button type="button" class="qty-btn" onclick="changeCartQty(${idx}, 1)">+</button>
        </div>
      </div>
    `
    )
    .join("");
}

function openCart() {
  ensureDirectOrderButton();
  syncStoreWhatsappLinks();
  const partSel = document.getElementById("partContactRecipientSelect");
  const cartSel = document.getElementById("storeContactRecipientSelect");
  if (partSel && cartSel && partSel.value) {
    cartSel.value = partSel.value;
    cartSel.dispatchEvent(new Event("change"));
  }
  renderCartItems();
  const modal = document.getElementById("cartModal");
  if (modal) modal.classList.add("open");
}

function closeCart() {
  const modal = document.getElementById("cartModal");
  if (modal) modal.classList.remove("open");
}

function openPartModal() {
  syncPartSearch();
  syncStoreWhatsappLinks();
  const modal = document.getElementById("partModal");
  if (modal) modal.classList.add("open");
}

function closePartModal() {
  const modal = document.getElementById("partModal");
  if (modal) modal.classList.remove("open");
}

function openProductDetails(productId) {
  const p = getAllStoreProducts().find(item => String(item.id) === String(productId));
  if (!p) return;

  const modal = document.getElementById("productDetailsModal");
  if (!modal) return;

  const titleEl = document.getElementById("detailsTitle");
  const catEl = document.getElementById("detailsCategory");
  const priceEl = document.getElementById("detailsPrice");
  const qtyEl = document.getElementById("detailsQty");
  const descEl = document.getElementById("detailsDesc");
  const imgBox = document.getElementById("detailsImgBox");

  if (titleEl) titleEl.textContent = p.name || "تفاصيل المنتج";
  if (catEl) catEl.textContent = p.category ? `التصنيف: ${p.category}` : "";
  if (priceEl) priceEl.textContent = fmtStorePrice(p.price);

  const qtyVal = getProductStockQuantity(p);
  if (qtyEl) {
    qtyEl.textContent = qtyVal !== null ? `الكمية المتوفرة: ${qtyVal}` : "";
  }

  const descText = p.desc || p.description || p.specs || p.details || "لا توجد مواصفات إضافية مسجلة لهذا المنتج.";
  if (descEl) descEl.textContent = descText;

  if (imgBox) {
    const isMobile = window.innerWidth <= 768;
    const maxImgH = isMobile ? "175px" : "220px";
    imgBox.innerHTML = p.img || "";
    const innerImg = imgBox.querySelector("img");
    if (innerImg) {
      innerImg.style.maxWidth = "100%";
      innerImg.style.maxHeight = maxImgH;
      innerImg.style.width = "auto";
      innerImg.style.height = "auto";
      innerImg.style.objectFit = "contain";
      innerImg.style.borderRadius = "10px";
      innerImg.style.display = "block";
      innerImg.style.margin = "0 auto";
    }
  }

  modal.classList.add("open");
}

function closeProductDetails() {
  const modal = document.getElementById("productDetailsModal");
  if (modal) modal.classList.remove("open");
}

function syncPartSearch() {
  const query = (document.getElementById("partModelInput")?.value || "").trim().toLowerCase();
  const out = document.getElementById("partInstantMatches");
  if (!out) return;
  if (!query) {
    out.textContent = "";
    return;
  }
  const matches = getAllStoreProducts().filter(p => String(p.name).toLowerCase().includes(query)).slice(0, 3);
  if (matches.length) {
    out.textContent = `متوفر لدينا حالياً: ${matches.map(m => `${m.name} (${fmtStorePrice(m.price)})`).join(" • ")}`;
  } else {
    out.textContent = "غير ظاهر في القائمة الحالية — يمكنك إرسال طلب توفيره مباشرة عبر واتساب.";
  }
}

function requestPartWhatsApp() {
  const sel = document.getElementById("partContactRecipientSelect");
  const waNum = sel && sel.value ? normalizeStoreWhatsapp(sel.value) : getActiveStoreWhatsapp();
  const model = (document.getElementById("partModelInput")?.value || "").trim() || "هاتف / قطعة";
  const notes = (document.getElementById("partNotesInput")?.value || "").trim();
  const msg = `السلام عليكم LAWZI PHONE، أبحث عن / أطلب: ${model}${notes ? `\nملاحظات: ${notes}` : ""}`;
  openWhatsAppUrl(buildWhatsAppUrl(waNum, msg));
}

function buildOrderPayloadFromForm(itemsList = cart) {
  const name = (document.getElementById("customerNameInput")?.value || "").trim() || "زبون المتجر";
  const phone = (document.getElementById("customerPhoneInput")?.value || "").trim();
  const delivery = (document.getElementById("deliveryMethodSelect")?.value || "").trim();
  const itemsText = itemsList.map(i => `${i.name} (×${i.qty})`).join(" + ");
  const totalPrice = itemsList.reduce((sum, i) => sum + parseStorePrice(i.price) * itemQty(i), 0);

  return {
    name,
    phone,
    delivery,
    itemsText,
    totalPrice,
    payload: {
      customer: name,
      phone,
      item: `${itemsText}${delivery ? ` [${delivery}]` : ""}`,
      price: totalPrice,
      status: "معلق"
    }
  };
}

function itemQty(i) {
  return Number(i?.qty || 1);
}

async function processOrderedProductsStock(orderedItems) {
  if (!Array.isArray(orderedItems) || !orderedItems.length) return;

  let localExtra = [];
  try {
    const raw = localStorage.getItem(EXTRA_PRODUCTS_KEY);
    localExtra = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(localExtra)) localExtra = [];
  } catch (e) {
    localExtra = [];
  }

  for (const ordered of orderedItems) {
    const orderedQty = Math.max(1, itemQty(ordered));
    const targetId = ordered?.id;
    const targetName = String(ordered?.name || "").trim();

    localExtra = localExtra.filter(prod => {
      const matches =
        (targetId !== undefined && targetId !== null && String(prod?.id) === String(targetId)) ||
        (targetName && String(prod?.name || "").trim() === targetName);
      if (!matches) return true;
      if (!hasExplicitQuantity(prod)) return true;

      const nextQty = getProductStockQuantity(prod) - orderedQty;
      if (nextQty <= 0) {
        return false;
      }
      prod.quantity = nextQty;
      return true;
    });

    const cloudMatch = (Array.isArray(cloudProducts) ? cloudProducts : []).find(
      p =>
        (targetId !== undefined && targetId !== null && String(p?.id) === String(targetId)) ||
        (targetName && String(p?.name || "").trim() === targetName)
    );

    if (cloudMatch && hasExplicitQuantity(cloudMatch)) {
      const nextCloudQty = getProductStockQuantity(cloudMatch) - orderedQty;
      const filterQuery =
        cloudMatch.id !== undefined && cloudMatch.id !== null
          ? `?id=eq.${encodeURIComponent(String(cloudMatch.id))}`
          : `?name=eq.${encodeURIComponent(String(cloudMatch.name))}`;

      if (nextCloudQty <= 0) {
        await storeSbDelete("products", filterQuery);
        cloudProducts = cloudProducts.filter(p => p !== cloudMatch);
      } else {
        await storeSbPatch("products", filterQuery, { quantity: nextCloudQty });
        cloudMatch.quantity = nextCloudQty;
      }
    }
  }

  try {
    localStorage.setItem(EXTRA_PRODUCTS_KEY, JSON.stringify(localExtra));
  } catch (e) {}

  renderAllCarousels();
  await loadProductsFromSupabase();
}

async function saveOrderToStoreAndCloud(orderObj, orderedItems = []) {
  await storeSbInsert("orders", orderObj.payload);
  try {
    const existing = JSON.parse(localStorage.getItem(OWNER_ORDERS_KEY) || "[]");
    existing.unshift({ id: Date.now(), ...orderObj.payload, time: "" });
    localStorage.setItem(OWNER_ORDERS_KEY, JSON.stringify(existing));
  } catch (e) {}
  await processOrderedProductsStock(orderedItems);
}

async function submitDirectOrderFromSite() {
  if (!cart.length) {
    alert("يرجى إضافة منتج واحد على الأقل إلى الطلب.");
    return;
  }

  const snapshotCart = cart.map(i => ({ ...i }));
  const orderObj = buildOrderPayloadFromForm(snapshotCart);
  await saveOrderToStoreAndCloud(orderObj, snapshotCart);

  cart = [];
  updateCartBadge();
  renderCartItems();
  closeCart();
  showToast("✅ تم تأكيد طلبك وحفظه مباشرة في الموقع");
}

async function confirmOrderWhatsApp() {
  if (!cart.length) {
    alert("يرجى إضافة منتج واحد على الأقل إلى الطلب.");
    return;
  }

  const snapshotCart = cart.map(i => ({ ...i }));
  const waNum = getSelectedContactPhone();
  const orderObj = buildOrderPayloadFromForm(snapshotCart);
  await saveOrderToStoreAndCloud(orderObj, snapshotCart);

  const waText =
    `طلب جديد من متجر LAWZI PHONE:\n` +
    `الزبون: ${orderObj.name}\n` +
    (orderObj.phone ? `الهاتف: ${orderObj.phone}\n` : "") +
    `المنتجات: ${orderObj.itemsText}\n` +
    `المجموع: ${fmtStorePrice(orderObj.totalPrice)}\n` +
    (orderObj.delivery ? `الاستلام: ${orderObj.delivery}` : "");

  cart = [];
  updateCartBadge();
  renderCartItems();
  closeCart();
  showToast("✅ تم حفظ طلبك وتسجيله للإدارة");
  openWhatsAppUrl(buildWhatsAppUrl(waNum, waText));
}

async function checkRepair() {
  const receiptInput = document.getElementById("receiptInput");
  const resultEl = document.getElementById("trackResult");
  if (!resultEl) return;

  const cleanReceipt = String(receiptInput?.value || "").trim().replace(/^#/, "");
  if (!cleanReceipt) {
    resultEl.style.display = "block";
    resultEl.textContent = "يرجى إدخال رقم وصل الصيانة أولاً.";
    return;
  }

  let found = null;
  try {
    const localRepairs = JSON.parse(localStorage.getItem(OWNER_REPAIRS_KEY) || "[]");
    found = localRepairs.find(r => String(r.receipt).replace(/^#/, "") === cleanReceipt) || null;
  } catch (e) {}

  if (!found) {
    const rows = await storeSbSelect("repairs", `?receipt=eq.${encodeURIComponent(cleanReceipt)}&limit=1`);
    if (Array.isArray(rows) && rows.length > 0) {
      found = rows[0];
    }
  }

  resultEl.style.display = "block";
  if (found) {
    resultEl.textContent = `الوصل #${cleanReceipt} • الجهاز: ${found.device} • الخدمة: ${found.service} • الحالة: ${found.status}`;
  } else {
    resultEl.textContent = `لم يتم العثور على وصل برقم #${cleanReceipt} حالياً.`;
  }
}

function toggleFabMenu() {
  syncStoreWhatsappLinks();
  const pop = document.getElementById("fabPopover");
  const icon = document.getElementById("fabIconText");
  if (!pop) return;
  const isOpen = pop.classList.toggle("open");
  if (icon) icon.textContent = isOpen ? "✕" : "💬";
}

async function loadProductsFromSupabase() {
  const rows = await storeSbSelect("products", "?order=created_at.desc&limit=500");
  if (Array.isArray(rows)) {
    cloudProducts = rows;
    renderAllCarousels();
  }
}

(function applyStoreLogo() {
  function renderLogo() {
    const badges = document.querySelectorAll(".top-nav .brand-mini-badge, .brand-mini-badge, .store-logo-badge");
    badges.forEach(badge => {
      badge.style.cssText =
        "width:34px; height:34px; min-width:34px; max-width:34px; max-height:34px; padding:0; overflow:hidden; border-radius:50%; background:#0a1628; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;";
      badge.innerHTML = `<img src="${STORE_LOGO_SRC}" alt="Lawzi Phone" style="width:100%; height:100%; object-fit:cover; display:block;" />`;
    });

    const topNav = document.querySelector(".top-nav");
    if (topNav && badges.length === 0 && !document.getElementById("lawziTopNavLogo")) {
      const logoEl = document.createElement("span");
      logoEl.id = "lawziTopNavLogo";
      logoEl.style.cssText =
        "width:34px; height:34px; min-width:34px; max-width:34px; max-height:34px; padding:0; overflow:hidden; border-radius:50%; background:#0a1628; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;";
      logoEl.innerHTML = `<img src="${STORE_LOGO_SRC}" alt="Lawzi Phone" style="width:100%; height:100%; object-fit:cover; display:block;" />`;
      topNav.prepend(logoEl);
    }
  }
  renderLogo();
  window.addEventListener("load", renderLogo);
})();

window.addEventListener("resize", () => {
  renderAllCarousels();
});

document.addEventListener("DOMContentLoaded", () => {
  ensureDirectOrderButton();
  syncStoreWhatsappLinks();
  renderAllCarousels();
  updateCartBadge();
  loadProductsFromSupabase();

  setInterval(() => {
    renderAllCarousels();
  }, 15000);
});

const STORE_APP_VERSION = "1.0.4";
const STORE_VERSION_CHECK_URL = "version.json";

function showStoreUpdateBanner(remoteVersion, messageText) {
  if (document.getElementById("lawziUpdateBanner")) return;

  const banner = document.createElement("div");
  banner.id = "lawziUpdateBanner";
  banner.style.cssText =
    "position:fixed; top:62px; left:50%; transform:translateX(-50%); z-index:300; background:var(--bg-card); color:var(--text-white); border:1px solid var(--primary-blue); box-shadow:var(--shadow-card); border-radius:14px; padding:10px 14px; display:flex; align-items:center; gap:10px; max-width:94vw; font-size:0.82rem; font-weight:800;";

  const textSpan = document.createElement("span");
  textSpan.textContent = `${messageText || "يتوفر تحديث جديد"} (v${remoteVersion})`;

  const reloadBtn = document.createElement("button");
  reloadBtn.type = "button";
  reloadBtn.textContent = "تحديث الآن";
  reloadBtn.style.cssText =
    "background:var(--primary-blue); color:var(--btn-contrast-text); border:none; border-radius:9px; padding:6px 12px; font-weight:800; font-size:0.78rem; cursor:pointer; white-space:nowrap;";

  reloadBtn.addEventListener("click", async () => {
    try {
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      }
    } catch (e) {}
    const cleanUrl = window.location.href.split("?")[0];
    window.location.replace(`${cleanUrl}?v=${encodeURIComponent(remoteVersion)}_${Date.now()}`);
  });

  banner.appendChild(textSpan);
  banner.appendChild(reloadBtn);
  document.body.appendChild(banner);
}

async function checkForStoreUpdate() {
  try {
    const res = await fetch(`${STORE_VERSION_CHECK_URL}?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    const remoteVer = String(data?.version || "").trim();
    if (remoteVer && remoteVer !== STORE_APP_VERSION) {
      showStoreUpdateBanner(remoteVer, data?.message);
    }
  } catch (e) {}
}

document.addEventListener("DOMContentLoaded", () => {
  checkForStoreUpdate();
});
