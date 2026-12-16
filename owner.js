const OWNER_KEYS = {
  theme: "lawzi_theme_mode",
  repairs: "lawzi_owner_repairs_v1",
  stats: "lawzi_owner_stats_v1",
  orders: "lawzi_owner_orders_v1",
  extraProducts: "lawzi_extra_products_v1",
  session: "lawzi_owner_session_v1",
  whatsapp: "lawzi_store_whatsapp_v1",
  staffPhones: "lawzi_store_staff_phones_v1",
  password: "lawzi_owner_pass_v1"
};

const OWNER_SUPABASE = {
  url: "https://sibakrfvqobsgnjcwwgx.supabase.co",
  key: "sb_publishable_48-jjzu8UfPZ5QAftyUSZQ_oKh6u4qh"
};

const ALLOWED_OWNER_PHONE = "213652481017";
const INITIAL_OWNER_PASSWORD = "abd21el03ali2001@";
const DEFAULT_STORE_WHATSAPP = "213774890097";
const OWNER_LOGO_SRC = "lawzi-logo.jpg";

function normalizePhoneDigits(val) {
  let digits = String(val || "").replace(/[^0-9]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith("0")) {
    digits = "213" + digits.slice(1);
  }
  return digits;
}

const ownerDefaultImgs = {
  phone: `<img class="prod-photo" src="${OWNER_LOGO_SRC}" alt="Lawzi Phone" />`,
  headset: `<img class="prod-photo" src="${OWNER_LOGO_SRC}" alt="Lawzi Phone" />`
};

function parseUnlimitedNum(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  const cleaned = String(val ?? "").replace(/[^0-9.-]/g, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function fmtNum(num) {
  return parseUnlimitedNum(num).toLocaleString("en-US");
}

function readOwnerData(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

function writeOwnerData(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {}
}

function getActiveOwnerPassword() {
  try {
    const saved = localStorage.getItem(OWNER_KEYS.password);
    return saved && String(saved).length > 0 ? String(saved) : INITIAL_OWNER_PASSWORD;
  } catch (e) {
    return INITIAL_OWNER_PASSWORD;
  }
}

function setActiveOwnerPassword(nextPass) {
  const clean = String(nextPass || "").trim();
  if (!clean) return false;
  try {
    localStorage.setItem(OWNER_KEYS.password, clean);
  } catch (e) {}
  sbOwnerInsert("owner_settings", {
    owner_phone: ALLOWED_OWNER_PHONE,
    owner_password: clean,
    updated_at: new Date().toISOString()
  });
  return true;
}

function getStoreWhatsappNumber() {
  try {
    const saved = localStorage.getItem(OWNER_KEYS.whatsapp);
    const clean = normalizePhoneDigits(saved);
    return clean || DEFAULT_STORE_WHATSAPP;
  } catch (e) {
    return DEFAULT_STORE_WHATSAPP;
  }
}

function setStoreWhatsappNumber(newNum) {
  const clean = normalizePhoneDigits(newNum);
  if (!clean || clean.length < 8) return "";
  try {
    localStorage.setItem(OWNER_KEYS.whatsapp, clean);
  } catch (e) {}
  return clean;
}

function getStoreStaffContacts() {
  const rawList = readOwnerData(OWNER_KEYS.staffPhones, []);
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map(item => {
      const phone = normalizePhoneDigits(item?.phone || "");
      const label = String(item?.label || "").trim() || "عامل المحل";
      return phone.length >= 8 ? { label, phone } : null;
    })
    .filter(Boolean);
}

function saveStoreStaffContacts(list) {
  const cleanList = Array.isArray(list)
    ? list
        .map(item => {
          const phone = normalizePhoneDigits(item?.phone || "");
          const label = String(item?.label || "").trim() || "عامل المحل";
          return phone.length >= 8 ? { label, phone } : null;
        })
        .filter(Boolean)
    : [];
  writeOwnerData(OWNER_KEYS.staffPhones, cleanList);
  return cleanList;
}

function sbOwnerHeaders(prefer = "return=representation") {
  return {
    "Content-Type": "application/json",
    "apikey": OWNER_SUPABASE.key,
    "Authorization": `Bearer ${OWNER_SUPABASE.key}`,
    "Prefer": prefer
  };
}

async function sbOwnerInsert(table, payload) {
  try {
    const res = await fetch(`${OWNER_SUPABASE.url}/rest/v1/${table}`, {
      method: "POST",
      headers: sbOwnerHeaders("return=representation"),
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error(`Supabase insert failed [${table}]:`, res.status, errText);
      if (table === "repairs") {
        showOwnerToast(`⚠️ تعذر حفظ الصيانة في قاعدة البيانات (${res.status})`);
      }
      return null;
    }
    return await res.json();
  } catch (e) {
    console.error(`Supabase insert network error [${table}]:`, e);
    if (table === "repairs") {
      showOwnerToast("⚠️ خطأ في الاتصال بقاعدة البيانات أثناء حفظ الصيانة");
    }
    return null;
  }
}

async function sbOwnerUpdate(table, matchQuery, payload) {
  try {
    const res = await fetch(`${OWNER_SUPABASE.url}/rest/v1/${table}?${matchQuery}`, {
      method: "PATCH",
      headers: sbOwnerHeaders("return=representation"),
      body: JSON.stringify(payload)
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}

async function sbOwnerDelete(table, matchQuery) {
  try {
    const res = await fetch(`${OWNER_SUPABASE.url}/rest/v1/${table}?${matchQuery}`, {
      method: "DELETE",
      headers: sbOwnerHeaders("return=representation")
    });
    return res.ok;
  } catch (e) {
    return false;
  }
}

function extractSoldQtyFromText(rawText, fallbackQty = 1) {
  const match = String(rawText || "").match(/[×x*]\s*(\d+)/i);
  if (match && match[1]) {
    return Math.max(1, parseInt(match[1], 10) || 1);
  }
  return Math.max(1, parseInt(fallbackQty, 10) || 1);
}

async function decrementProductStockByName(productName, soldQty = 1) {
  const rawInput = String(productName || "").trim();
  const cleanName = rawInput.replace(/\s*\([×x*]\s*\d+\)\s*/gi, "").replace(/\s*\[[^\]]*\]\s*$/g, "").trim();
  const effectiveSoldQty = extractSoldQtyFromText(rawInput, soldQty);
  if (!cleanName) return;

  const extra = readOwnerData(OWNER_KEYS.extraProducts, []);
  const lowerName = cleanName.toLowerCase();
  const idx = extra.findIndex(p => {
    const pName = String(p?.name || "").trim().toLowerCase();
    return pName === lowerName || pName.includes(lowerName) || lowerName.includes(pName);
  });

  if (idx !== -1) {
    const targetProd = extra[idx];
    const currentQty = Math.max(0, parseInt(targetProd.quantity, 10) || 0);
    const nextQty = currentQty - effectiveSoldQty;
    const dbMatchName = encodeURIComponent(targetProd.name);

    if (nextQty <= 0) {
      extra.splice(idx, 1);
      writeOwnerData(OWNER_KEYS.extraProducts, extra);
      await sbOwnerDelete("products", `name=eq.${dbMatchName}`);
      showOwnerToast(`🗑️ نفدت كمية "${targetProd.name}" وتم حذفه تلقائياً`);
    } else {
      targetProd.quantity = nextQty;
      writeOwnerData(OWNER_KEYS.extraProducts, extra);
      await sbOwnerUpdate("products", `name=eq.${dbMatchName}`, { quantity: nextQty });
    }
    return;
  }

  try {
    const encoded = encodeURIComponent(cleanName);
    const res = await fetch(`${OWNER_SUPABASE.url}/rest/v1/products?name=eq.${encoded}&select=id,name,quantity`, {
      headers: sbOwnerHeaders("return=representation")
    });
    if (!res.ok) return;
    const rows = await res.json();
    if (!Array.isArray(rows) || !rows.length) return;
    const row = rows[0];
    const currentQty = Math.max(0, parseInt(row.quantity, 10) || 0);
    const nextQty = currentQty - effectiveSoldQty;

    if (nextQty <= 0) {
      await sbOwnerDelete("products", `id=eq.${encodeURIComponent(row.id)}`);
      showOwnerToast(`🗑️ نفدت كمية "${row.name}" وتم حذفه تلقائياً`);
    } else {
      await sbOwnerUpdate("products", `id=eq.${encodeURIComponent(row.id)}`, { quantity: nextQty });
    }
  } catch (e) {}
}

let ownerToastTimer = null;
function showOwnerToast(message) {
  const el = document.getElementById("toastBanner");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(ownerToastTimer);
  ownerToastTimer = setTimeout(() => {
    el.classList.remove("show");
  }, 2400);
}

function syncFullViewportBg(isDark) {
  const bg = isDark ? "#0b0f17" : "#f9f8f4";
  document.documentElement.style.background = bg;
  document.body.style.background = bg;
}

function applyOwnerTheme(isDark) {
  const darkActive = Boolean(isDark);
  document.body.classList.toggle("dark-theme", darkActive);
  syncFullViewportBg(darkActive);
  const iconEl = document.getElementById("themeIcon");
  const labelEl = document.getElementById("themeLabel");
  if (iconEl) iconEl.textContent = darkActive ? "☀️" : "🌙";
  if (labelEl) labelEl.textContent = darkActive ? "فاتح" : "أسود";
  try {
    localStorage.setItem(OWNER_KEYS.theme, darkActive ? "dark" : "cream");
  } catch (e) {}
}

function toggleTheme() {
  applyOwnerTheme(!document.body.classList.contains("dark-theme"));
}

(function initOwnerTheme() {
  try {
    applyOwnerTheme(localStorage.getItem(OWNER_KEYS.theme) === "dark");
  } catch (e) {
    applyOwnerTheme(false);
  }
})();

let ownerStats = readOwnerData(OWNER_KEYS.stats, {
  weekProfit: 0,
  monthProfit: 0,
  monthSales: 0,
  monthRepair: 0,
  yearProfit: 0,
  activePhones: 0
});

let ownerOrdersData = readOwnerData(OWNER_KEYS.orders, []);

let ownerRepairsData = readOwnerData(OWNER_KEYS.repairs, []);

function persistOwnerRecords() {
  writeOwnerData(OWNER_KEYS.stats, ownerStats);
  writeOwnerData(OWNER_KEYS.orders, ownerOrdersData);
  writeOwnerData(OWNER_KEYS.repairs, ownerRepairsData);
}

function exitOwnerMode() {
  try {
    sessionStorage.removeItem(OWNER_KEYS.session);
  } catch (e) {}
}

function playOwnerRing() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    [880, 1174.66, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.16;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.22, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.16);
    });
  } catch (e) {}
}

function testOrderRing() {
  playOwnerRing();
  showOwnerToast("🔔 تم تشغيل رنين إشعارات الطلبات الجديدة");
}

function addOwnerProfit(amount, sourceType) {
  const num = parseUnlimitedNum(amount);
  if (num <= 0) return;
  ownerStats.weekProfit = parseUnlimitedNum(ownerStats.weekProfit) + num;
  ownerStats.monthProfit = parseUnlimitedNum(ownerStats.monthProfit) + num;
  ownerStats.yearProfit = parseUnlimitedNum(ownerStats.yearProfit) + num;
  if (sourceType === "repair") {
    ownerStats.monthRepair = parseUnlimitedNum(ownerStats.monthRepair) + num;
  } else {
    ownerStats.monthSales = parseUnlimitedNum(ownerStats.monthSales) + num;
  }
  persistOwnerRecords();
  renderOwnerStats();
}

function renderOwnerStats() {
  const wEl = document.getElementById("kpiWeekProfit");
  const mEl = document.getElementById("kpiMonthProfit");
  const mSubEl = document.getElementById("kpiMonthBreakdown");
  const yEl = document.getElementById("kpiYearProfit");
  const aEl = document.getElementById("kpiActiveWork");
  const bEl = document.getElementById("ownerOrdersBadge");

  if (wEl) wEl.textContent = `${fmtNum(ownerStats.weekProfit)} د.ج`;
  if (mEl) mEl.textContent = `${fmtNum(ownerStats.monthProfit)} د.ج`;
  if (mSubEl) {
    mSubEl.textContent = `المبيعات: ${fmtNum(ownerStats.monthSales)} | الصيانة: ${fmtNum(ownerStats.monthRepair)}`;
  }
  if (yEl) yEl.textContent = `${fmtNum(ownerStats.yearProfit)} د.ج`;
  if (aEl) aEl.textContent = `${fmtNum(ownerStats.activePhones)} هاتفاً | ${fmtNum(ownerOrdersData.length)} طلبات`;
  if (bEl) bEl.textContent = fmtNum(ownerOrdersData.length);
}

function renderOwnerOrders(filterText = "") {
  const tbody = document.getElementById("ownerOrdersTbody");
  if (!tbody) return;
  const q = filterText.trim().toLowerCase();
  const rows = ownerOrdersData.filter(o =>
    !q ||
    String(o.customer).toLowerCase().includes(q) ||
    String(o.item).toLowerCase().includes(q) ||
    String(o.price).includes(q)
  );

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:var(--text-muted);">لا توجد طلبات مطابقة</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map(o => `
    <tr>
      <td><strong>${o.customer}</strong><br><span style="font-size:0.72rem; color:var(--text-muted);">${o.phone || ""}</span></td>
      <td>${o.item}</td>
      <td><strong>${fmtNum(o.price)} د.ج</strong></td>
      <td>
        ${o.status === "مؤكد"
          ? `<span class="owner-badge-ok">تم التأكيد</span>`
          : `<button type="button" class="owner-action-mini-btn" onclick="approveOwnerOrder(${o.id})">تأكيد البيع</button>`}
      </td>
    </tr>
  `).join("");
}

function approveOwnerOrder(orderId) {
  const target = ownerOrdersData.find(o => o.id === orderId);
  if (!target || target.status === "مؤكد") return;
  target.status = "مؤكد";
  addOwnerProfit(target.price, "sale");
  decrementProductStockByName(target.item, target.quantity || 1);
  persistOwnerRecords();
  renderOwnerOrders(document.getElementById("ownerSearchInput")?.value || "");
  playOwnerRing();
  showOwnerToast(`✅ تم تأكيد بيع طلب ${target.customer} وإضافة الربح`);
}

function getRepairStatusUrl(receiptCode) {
  const clean = String(receiptCode || "").trim().replace(/^#/, "");
  const origin = window.location.origin && window.location.origin !== "null" ? window.location.origin : "";
  const pathname = String(window.location.pathname || "/");
  const cleanPathname = pathname.endsWith("/")
    ? pathname
    : pathname.includes("/")
      ? pathname.slice(0, pathname.lastIndexOf("/") + 1)
      : "/";
  const dirUrl = origin ? `${origin}${cleanPathname}` : cleanPathname;
  return `${dirUrl}repair-status.html?receipt=${encodeURIComponent(clean)}`;
}

function getRepairQrImageSrc(receiptCode) {
  const targetUrl = getRepairStatusUrl(receiptCode);
  return `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(targetUrl)}`;
}

function openRepairQrPrintModal(repairItem) {
  if (!repairItem) return;
  const existing = document.getElementById("ownerRepairQrModal");
  if (existing) existing.remove();

  const statusUrl = getRepairStatusUrl(repairItem.receipt);
  const qrSrc = getRepairQrImageSrc(repairItem.receipt);
  const customerName = repairItem.customer_name || repairItem.customerName || "—";
  const customerPhone = repairItem.customer_phone || repairItem.customerPhone || "—";

  const printStyleId = "lawziRepairPrintStyle";
  if (!document.getElementById(printStyleId)) {
    const st = document.createElement("style");
    st.id = printStyleId;
    st.textContent = `
      @media print {
        body * { visibility: hidden !important; }
        #ownerRepairQrModal, #ownerRepairQrModal * { visibility: visible !important; }
        #ownerRepairQrModal {
          position: fixed !important;
          inset: 0 !important;
          background: #ffffff !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          padding: 12px !important;
        }
        #ownerRepairQrCard {
          box-shadow: none !important;
          border: 1px solid #000 !important;
          background: #ffffff !important;
          color: #000000 !important;
        }
        .no-print-qr { display: none !important; }
      }
    `;
    document.head.appendChild(st);
  }

  const modal = document.createElement("div");
  modal.id = "ownerRepairQrModal";
  modal.style.cssText =
    "position:fixed; inset:0; z-index:10000; background:rgba(0,0,0,0.68); display:flex; align-items:center; justify-content:center; padding:16px;";

  modal.innerHTML = `
    <div id="ownerRepairQrCard" style="width:100%; max-width:390px; background:var(--bg-card, #111827); color:var(--text-white, #f8fafc); border:1px solid var(--border-color, rgba(148,197,255,0.25)); border-radius:20px; padding:20px; text-align:center; box-shadow:0 20px 50px rgba(0,0,0,0.5);">
      <div style="font-weight:900; font-size:1.05rem; margin-bottom:4px;">LAWZI PHONE • وصل صيانة</div>
      <div style="font-size:0.82rem; opacity:0.8; margin-bottom:12px;">رقم الوصل: <strong>#${repairItem.receipt}</strong></div>

      <div style="background:#ffffff; padding:10px; border-radius:14px; display:inline-block; margin-bottom:12px;">
        <img src="${qrSrc}" alt="QR #${repairItem.receipt}" style="width:170px; height:170px; display:block;" />
      </div>

      <div style="text-align:right; font-size:0.84rem; line-height:1.7; background:rgba(255,255,255,0.04); padding:10px 12px; border-radius:12px; margin-bottom:14px;">
        <div><strong>الزبون:</strong> ${customerName}</div>
        <div><strong>رقم الهاتف:</strong> ${customerPhone}</div>
        <div><strong>الجهاز:</strong> ${repairItem.device || "—"}</div>
        <div><strong>العطل / الخدمة:</strong> ${repairItem.service || "—"}</div>
        <div><strong>السعر:</strong> ${fmtNum(repairItem.price)} د.ج</div>
        <div><strong>الحالة:</strong> ${repairItem.status || "قيد العمل"}</div>
        <div style="font-size:0.72rem; opacity:0.75; word-break:break-all; margin-top:4px;">${statusUrl}</div>
      </div>

      <div class="no-print-qr" style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">
        <button type="button" class="owner-pos-btn" onclick="window.print()">🖨️ طباعة QR والوصل</button>
        <button type="button" class="owner-action-mini-btn" onclick="document.getElementById('ownerRepairQrModal')?.remove()">إغلاق</button>
      </div>
    </div>
  `;

  modal.addEventListener("click", ev => {
    if (ev.target === modal) modal.remove();
  });

  document.body.appendChild(modal);
}

function renderOwnerRepairs(filterText = "") {
  const tbody = document.getElementById("ownerRepairsTbody");
  if (!tbody) return;
  const q = filterText.trim().toLowerCase();
  const rows = ownerRepairsData.filter(r => {
    const rName = r.customer_name || r.customerName || "";
    const rPhone = r.customer_phone || r.customerPhone || "";
    return (
      !q ||
      String(r.receipt).toLowerCase().includes(q) ||
      String(r.device).toLowerCase().includes(q) ||
      String(r.service).toLowerCase().includes(q) ||
      String(rName).toLowerCase().includes(q) ||
      String(rPhone).toLowerCase().includes(q)
    );
  });

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">لا توجد أجهزة صيانة مطابقة</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map((r, idx) => {
    const rName = r.customer_name || r.customerName || "";
    const rPhone = r.customer_phone || r.customerPhone || "";
    return `
    <tr>
      <td><strong>#${r.receipt}</strong></td>
      <td>${r.device}${rName ? `<br><span style="font-size:0.74rem; color:var(--text-muted);">👤 ${rName}${rPhone ? ` • ${rPhone}` : ""}</span>` : ""}</td>
      <td>${r.service}</td>
      <td><strong>${fmtNum(r.price)} د.ج</strong></td>
      <td>
        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
          <button type="button" class="${r.status === "جاهز للتسليم" ? "owner-badge-ok" : "owner-badge-work"}" style="border:none; cursor:pointer;" onclick="toggleRepairStatus(${idx})">
            ${r.status}
          </button>
          <button type="button" class="owner-action-mini-btn" onclick="openRepairQrPrintModal(ownerRepairsData[${idx}])">QR / طباعة</button>
        </div>
      </td>
    </tr>
  `;
  }).join("");
}

function toggleRepairStatus(idx) {
  const item = ownerRepairsData[idx];
  if (!item) return;
  const nextReady = item.status !== "جاهز للتسليم";
  const nextStatus = nextReady ? "جاهز للتسليم" : "قيد العمل";
  item.status = nextStatus;

  if (nextReady) {
    addOwnerProfit(item.price, "repair");
    ownerStats.activePhones = Math.max(0, parseUnlimitedNum(ownerStats.activePhones) - 1);
  } else {
    ownerStats.activePhones = parseUnlimitedNum(ownerStats.activePhones) + 1;
  }

  persistOwnerRecords();
  renderOwnerStats();
  renderOwnerRepairs(document.getElementById("ownerSearchInput")?.value || "");

  const cleanReceipt = String(item.receipt || "").trim().replace(/^#/, "");
  if (cleanReceipt) {
    const matchFilter = `receipt=in.(${encodeURIComponent(cleanReceipt)},${encodeURIComponent("#" + cleanReceipt)})`;
    sbOwnerUpdate("repairs", matchFilter, { status: nextStatus }).then(res => {
      if (Array.isArray(res) && res.length > 0) {
        showOwnerToast(`✅ تم تحديث حالة الوصل #${cleanReceipt} إلى "${nextStatus}"`);
      } else {
        showOwnerToast(`⚠️ تم التحديث محلياً، تحقق من صلاحية التعديل (PATCH) على repairs`);
      }
    });
  }
}

function openOwnerRepairModal() {
  const receipt = prompt("أدخل رقم وصل الصيانة الخاص بالهاتف (أي رقم غير محدود):");
  if (!receipt || !receipt.trim()) return;
  const customerName = prompt("أدخل اسم الزبون:");
  if (!customerName || !customerName.trim()) return;
  const customerPhone = prompt("أدخل رقم هاتف الزبون:") || "";
  const device = prompt("أدخل اسم الهاتف (مثال: Redmi Note 12):");
  if (!device || !device.trim()) return;
  const service = prompt("أدخل العطل أو الخدمة المطلوبة (مثال: بطارية، شاشة، شاحن، كاميرا، عطل):") || "صيانة عامة";
  const price = parseUnlimitedNum(prompt("أدخل سعر الصيانة بالدينار الجزائري (أي مبلغ):", "0"));

  const cleanReceipt = receipt.trim().replace(/^#/, "");
  const cleanCustomerName = customerName.trim();
  const cleanCustomerPhone = customerPhone.trim();
  const cleanDevice = device.trim();
  const cleanService = service.trim();

  const newItem = {
    receipt: cleanReceipt,
    customerName: cleanCustomerName,
    customerPhone: cleanCustomerPhone,
    customer_name: cleanCustomerName,
    customer_phone: cleanCustomerPhone,
    device: cleanDevice,
    service: cleanService,
    price,
    status: "قيد العمل"
  };

  const dbPayload = {
    receipt: cleanReceipt,
    customer_name: cleanCustomerName,
    customer_phone: cleanCustomerPhone,
    device: cleanDevice,
    service: cleanService,
    price,
    status: "قيد العمل"
  };

  ownerRepairsData.unshift(newItem);
  ownerStats.activePhones = parseUnlimitedNum(ownerStats.activePhones) + 1;
  persistOwnerRecords();
  sbOwnerInsert("repairs", dbPayload);
  renderOwnerStats();
  renderOwnerRepairs(document.getElementById("ownerSearchInput")?.value || "");
  openRepairQrPrintModal(newItem);
  showOwnerToast(`🔧 تمت إضافة الهاتف برقم الوصل #${cleanReceipt} وتم توليد QR للطباعة`);
}

function openOwnerPosQuick() {
  const desc = prompt("أدخل وصف البيع السريع POS:");
  if (!desc || !desc.trim()) return;
  const amount = parseUnlimitedNum(prompt("أدخل مبلغ البيع بالدينار الجزائري (أي مبلغ):", "0"));
  if (amount <= 0) {
    alert("يرجى إدخال مبلغ صحيح أكبر من صفر.");
    return;
  }
  addOwnerProfit(amount, "sale");
  decrementProductStockByName(desc.trim(), 1);
  playOwnerRing();
  showOwnerToast(`💰 تم تسجيل بيع POS بقيمة ${fmtNum(amount)} د.ج`);
}

let selectedOwnerProductImg = "";

function compressImageFile(file, maxWidth = 700, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("تعذر قراءة ملف الصورة"));
    reader.onload = ev => {
      const img = new Image();
      img.onerror = () => reject(new Error("تعذر تحميل الصورة"));
      img.onload = () => {
        let targetW = img.width;
        let targetH = img.height;

        if (targetW > maxWidth) {
          targetH = Math.round((targetH * maxWidth) / targetW);
          targetW = maxWidth;
        }

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;

        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(ev.target?.result || ""));
          return;
        }

        ctx.drawImage(img, 0, 0, targetW, targetH);
        const compressedDataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve(compressedDataUrl);
      };
      img.src = String(ev.target?.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function toggleCustomTimerInput() {
  const sel = document.getElementById("ownerProdTimer");
  const customInp = document.getElementById("ownerProdCustomHours");
  if (!sel || !customInp) return;
  customInp.style.display = sel.value === "custom" ? "block" : "none";
}

function computeProductExpiresAt() {
  const sel = document.getElementById("ownerProdTimer");
  const customInp = document.getElementById("ownerProdCustomHours");
  if (!sel || sel.value === "none") return null;

  let hours = 0;
  if (sel.value === "custom") {
    hours = Number(customInp?.value || 0);
  } else {
    hours = Number(sel.value || 0);
  }

  if (!Number.isFinite(hours) || hours <= 0) return null;
  return Date.now() + hours * 3600 * 1000;
}

function setupOwnerProductImageField() {
  const descInput = document.getElementById("ownerProdDesc");
  if (!descInput || document.getElementById("ownerProdImgFile")) return;

  const box = document.createElement("div");
  box.style.margin = "8px 0 10px";
  box.innerHTML = `
    <label style="font-size:0.8rem; font-weight:700; display:block; margin-bottom:4px;">صورة المنتج (اختياري)</label>
    <input type="file" id="ownerProdImgFile" accept="image/*" class="form-input" style="padding:7px;" />
    <div id="ownerProdImgPreviewWrap" style="display:none; margin-top:8px; align-items:center; gap:10px; flex-wrap:wrap;">
      <img id="ownerProdImgPreview" alt="معاينة صورة المنتج" style="width:58px; height:58px; object-fit:cover; border-radius:10px; border:1px solid var(--border-color); flex-shrink:0;" />
      <button type="button" id="ownerClearProdImgBtn" class="owner-action-mini-btn">إزالة الصورة</button>
    </div>
  `;
  descInput.insertAdjacentElement("afterend", box);

  const fileInput = document.getElementById("ownerProdImgFile");
  const previewWrap = document.getElementById("ownerProdImgPreviewWrap");
  const previewImg = document.getElementById("ownerProdImgPreview");
  const clearBtn = document.getElementById("ownerClearProdImgBtn");

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) {
      selectedOwnerProductImg = "";
      previewWrap.style.display = "none";
      return;
    }
    try {
      selectedOwnerProductImg = await compressImageFile(file, 700, 0.72);
      if (selectedOwnerProductImg) {
        previewImg.src = selectedOwnerProductImg;
        previewWrap.style.display = "flex";
      }
    } catch (e) {
      showOwnerToast("⚠️ تعذر ضغط الصورة، جرّب صورة أخرى");
    }
  });

  clearBtn.addEventListener("click", () => {
    selectedOwnerProductImg = "";
    fileInput.value = "";
    previewWrap.style.display = "none";
  });
}

function ownerAddNewProduct() {
  const nameInput = document.getElementById("ownerProdName");
  const priceInput = document.getElementById("ownerProdPrice");
  const qtyInput = document.getElementById("ownerProdQty");
  const catSelect = document.getElementById("ownerProdCat");
  const descInput = document.getElementById("ownerProdDesc");
  const timerSelect = document.getElementById("ownerProdTimer");
  const customHoursInput = document.getElementById("ownerProdCustomHours");

  const name = (nameInput?.value || "").trim();
  const price = parseUnlimitedNum(priceInput?.value);
  const quantity = Math.max(1, parseInt(document.getElementById("ownerProdQty")?.value, 10) || 1);
  const category = catSelect?.value || "الهواتف";
  const desc = (descInput?.value || "").trim();

  if (!name || price <= 0) {
    alert("يرجى إدخال اسم المنتج وسعر صحيح.");
    return;
  }

  const expiresAt = computeProductExpiresAt();
  if (timerSelect?.value === "custom" && !expiresAt) {
    alert("يرجى إدخال عدد ساعات صحيح للمؤقت المخصص.");
    return;
  }

  const imgHtml = selectedOwnerProductImg
    ? `<img class="prod-photo" src="${selectedOwnerProductImg}" alt="${name}" />`
    : (category === "الهواتف" ? ownerDefaultImgs.phone : ownerDefaultImgs.headset);

  const newProduct = {
    id: Date.now() + Math.floor(Math.random() * 1000),
    rank: expiresAt ? "عرض مؤقت" : "جديد",
    name: desc ? `${name} — ${desc}` : name,
    category,
    price,
    img: imgHtml,
    expiresAt,
    quantity
  };

  const extra = readOwnerData(OWNER_KEYS.extraProducts, []);
  extra.unshift(newProduct);
  writeOwnerData(OWNER_KEYS.extraProducts, extra);
  sbOwnerInsert("products", {
    name: newProduct.name,
    category: newProduct.category,
    price: newProduct.price,
    rank: newProduct.rank,
    img: newProduct.img,
    quantity: newProduct.quantity
  });

  if (nameInput) nameInput.value = "";
  if (priceInput) priceInput.value = "";
  if (descInput) descInput.value = "";
  if (qtyInput) qtyInput.value = "1";
  if (timerSelect) timerSelect.value = "none";
  if (customHoursInput) {
    customHoursInput.value = "";
    customHoursInput.style.display = "none";
  }
  selectedOwnerProductImg = "";
  const fileInput = document.getElementById("ownerProdImgFile");
  const previewWrap = document.getElementById("ownerProdImgPreviewWrap");
  if (fileInput) fileInput.value = "";
  if (previewWrap) previewWrap.style.display = "none";

  showOwnerToast(
    expiresAt
      ? `⏳ تم نشر "${name}" مع مؤقت زمني بنجاح`
      : `✨ تم نشر "${name}" مباشرة في واجهة الزبائن`
  );
}

function renderStaffContactsList() {
  const listEl = document.getElementById("ownerStaffContactsList");
  if (!listEl) return;
  const contacts = getStoreStaffContacts();
  if (!contacts.length) {
    listEl.innerHTML = `<div style="font-size:0.78rem; color:var(--text-muted);">لا توجد أرقام إضافية للعمال حالياً — يمكن إضافة رقم عامل ليتصل به الزبائن عند غيابك.</div>`;
    return;
  }

  listEl.innerHTML = contacts
    .map(
      (c, i) => `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:7px 10px; border-radius:10px; background:var(--bg-main); border:1px solid var(--border-color); font-size:0.8rem;">
        <div>
          <strong>${c.label}</strong> • <span style="direction:ltr; display:inline-block;">+${c.phone}</span>
        </div>
        <button type="button" class="owner-action-mini-btn" onclick="removeStaffContact(${i})">حذف</button>
      </div>
    `
    )
    .join("");
}

function removeStaffContact(index) {
  const current = getStoreStaffContacts();
  current.splice(index, 1);
  saveStoreStaffContacts(current);
  renderStaffContactsList();
  showOwnerToast("🗑️ تم حذف رقم العامل");
}

function setupOwnerSettingsCards() {
  const dash = document.getElementById("ownerDashboard");
  if (!dash || document.getElementById("ownerSettingsCardsWrap")) return;

  const isMobileView = window.innerWidth <= 768;
  const currentWa = getStoreWhatsappNumber();
  const wrap = document.createElement("div");
  wrap.id = "ownerSettingsCardsWrap";
  wrap.style.cssText = "display:grid; gap:12px; margin:14px 0;";
  wrap.innerHTML = `
    <div style="padding:14px; border-radius:14px; border:1px solid var(--border-color); background:var(--card-bg, rgba(255,255,255,0.04));">
      <div style="font-weight:800; font-size:0.9rem; margin-bottom:6px;">رقم واتساب والاتصال الرئيسي للمحل</div>
      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:12px;">
        <input type="tel" id="ownerStoreWhatsappInput" class="form-input" value="${currentWa}" placeholder="213774890097" style="flex:1; min-width:${isMobileView ? "100%" : "190px"}; width:${isMobileView ? "100%" : "auto"}; margin-bottom:0;" />
        <button type="button" class="owner-action-mini-btn" id="ownerSaveWhatsappBtn" style="${isMobileView ? "width:100%; padding:8px 10px;" : ""}">حفظ الرقم الرئيسي</button>
      </div>

      <div style="font-weight:800; font-size:0.86rem; margin-bottom:6px; border-top:1px solid var(--border-color); padding-top:10px;">أرقام عمال المحل (عند غياب المالك يتصل الزبون بالعمال)</div>
      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:8px;">
        <input type="text" id="ownerStaffLabelInput" class="form-input" placeholder="اسم العامل (مثال: عامل الورشة)" style="flex:1; min-width:${isMobileView ? "100%" : "150px"}; width:${isMobileView ? "100%" : "auto"}; margin-bottom:0;" />
        <input type="tel" id="ownerStaffPhoneInput" class="form-input" placeholder="رقم الهاتف أو الواتساب (مثال: 0661...)" style="flex:1; min-width:${isMobileView ? "100%" : "170px"}; width:${isMobileView ? "100%" : "auto"}; margin-bottom:0;" />
        <button type="button" class="owner-pos-btn" id="ownerAddStaffBtn" style="${isMobileView ? "width:100%; padding:8px 10px;" : ""}">+ إضافة رقم عامل</button>
      </div>
      <div id="ownerStaffContactsList" style="display:grid; gap:6px;"></div>
    </div>

    <div style="padding:14px; border-radius:14px; border:1px solid var(--border-color); background:var(--card-bg, rgba(255,255,255,0.04));">
      <div style="font-weight:800; font-size:0.9rem; margin-bottom:6px;">تغيير كلمة سر الدخول للمالك</div>
      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
        <input type="password" id="ownerNewPassInput" class="form-input" placeholder="أدخل كلمة السر الجديدة" style="flex:1; min-width:${isMobileView ? "100%" : "190px"}; width:${isMobileView ? "100%" : "auto"}; margin-bottom:0;" />
        <button type="button" class="owner-action-mini-btn" id="ownerSaveNewPassBtn" style="${isMobileView ? "width:100%; padding:8px 10px;" : ""}">حفظ كلمة السر</button>
      </div>
    </div>
  `;
  dash.prepend(wrap);

  renderStaffContactsList();

  document.getElementById("ownerSaveWhatsappBtn")?.addEventListener("click", () => {
    const rawVal = document.getElementById("ownerStoreWhatsappInput")?.value || "";
    const saved = setStoreWhatsappNumber(rawVal);
    if (!saved) {
      alert("يرجى إدخال رقم واتساب صحيح.");
      return;
    }
    showOwnerToast(`✅ تم حفظ رقم الواتساب الرئيسي: ${saved}`);
  });

  document.getElementById("ownerAddStaffBtn")?.addEventListener("click", () => {
    const labelInp = document.getElementById("ownerStaffLabelInput");
    const phoneInp = document.getElementById("ownerStaffPhoneInput");
    const label = (labelInp?.value || "").trim() || "عامل المحل";
    const cleanPhone = normalizePhoneDigits(phoneInp?.value || "");
    if (!cleanPhone || cleanPhone.length < 8) {
      alert("يرجى إدخال رقم هاتف صحيح للعامل.");
      return;
    }
    const updated = [...getStoreStaffContacts(), { label, phone: cleanPhone }];
    saveStoreStaffContacts(updated);
    if (labelInp) labelInp.value = "";
    if (phoneInp) phoneInp.value = "";
    renderStaffContactsList();
    showOwnerToast(`✅ تمت إضافة رقم ${label} (${cleanPhone})`);
  });

  document.getElementById("ownerSaveNewPassBtn")?.addEventListener("click", () => {
    const inp = document.getElementById("ownerNewPassInput");
    const nextPass = (inp?.value || "").trim();
    if (!nextPass) {
      alert("يرجى إدخال كلمة السر الجديدة أولاً.");
      return;
    }
    if (setActiveOwnerPassword(nextPass)) {
      if (inp) inp.value = "";
      showOwnerToast("✅ تم تحديث كلمة السر وحفظها بنجاح");
    }
  });
}

function filterOwnerTables() {
  const q = document.getElementById("ownerSearchInput")?.value || "";
  renderOwnerOrders(q);
  renderOwnerRepairs(q);
}

(function initIsolatedOwnerAuth() {
  const dash = document.getElementById("ownerDashboard");
  if (!dash) return;

  function hasSession() {
    try {
      return sessionStorage.getItem(OWNER_KEYS.session) === "ok";
    } catch (e) {
      return false;
    }
  }

  function setSession(active) {
    try {
      if (active) sessionStorage.setItem(OWNER_KEYS.session, "ok");
      else sessionStorage.removeItem(OWNER_KEYS.session);
    } catch (e) {}
  }

  const authStyles = document.createElement("style");
  authStyles.textContent = `
    .owner-gate-wrap {
      position: fixed !important;
      inset: 0 !important;
      width: 100vw !important;
      height: 100vh !important;
      min-height: 100vh !important;
      margin: 0 !important;
      padding: 22px;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow-y: auto;
      overflow-x: hidden;
      background:
        radial-gradient(circle at 20% 20%, rgba(37, 99, 235, 0.22), transparent 42%),
        radial-gradient(circle at 82% 78%, rgba(56, 189, 248, 0.16), transparent 45%),
        linear-gradient(145deg, #040811 0%, #091326 55%, #050b16 100%) !important;
      color: #f8fafc;
      z-index: 9999;
    }

    .owner-logo-orb {
      position: absolute;
      border-radius: 50%;
      object-fit: cover;
      pointer-events: none;
      border: 2px solid rgba(148, 197, 255, 0.35);
      box-shadow:
        0 18px 45px rgba(2, 132, 199, 0.28),
        inset 0 0 18px rgba(255, 255, 255, 0.14);
      z-index: 1;
    }
    .owner-orb-1 { width: 150px; height: 150px; top: 7%; left: 14%; opacity: 0.72; filter: blur(1.5px); }
    .owner-orb-2 { width: 110px; height: 110px; top: 14%; right: 18%; opacity: 0.45; filter: blur(5px); }
    .owner-orb-3 { width: 132px; height: 132px; bottom: 8%; left: 24%; opacity: 0.55; filter: blur(3px); }
    .owner-orb-4 { width: 165px; height: 165px; bottom: 6%; right: 15%; opacity: 0.78; filter: blur(1px); }

    .owner-gate-card {
      position: relative;
      z-index: 2;
      width: 100%;
      max-width: 430px;
      background: linear-gradient(145deg, rgba(15, 27, 51, 0.66), rgba(8, 15, 30, 0.78));
      backdrop-filter: blur(20px);
      -webkit-backdrop-filter: blur(20px);
      border: 1px solid rgba(148, 197, 255, 0.26);
      border-top: 1px solid rgba(226, 232, 240, 0.42);
      border-radius: 24px;
      padding: 26px 24px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(30, 64, 175, 0.22);
    }

    .owner-gate-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      margin-bottom: 14px;
    }

    .owner-gate-brand { display: flex; align-items: center; gap: 12px; }

    .owner-gate-main-logo {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      object-fit: cover;
      border: 2px solid rgba(125, 211, 252, 0.65);
      box-shadow: 0 8px 24px rgba(14, 165, 233, 0.35);
      flex-shrink: 0;
      display: block;
    }

    .owner-gate-store-link {
      text-decoration: none;
      background: rgba(148, 163, 184, 0.14);
      color: #e2e8f0;
      border: 1px solid rgba(148, 197, 255, 0.25);
      padding: 6px 12px;
      border-radius: 10px;
      font-size: 0.78rem;
      font-weight: 700;
    }

    .owner-gate-title { font-weight: 900; font-size: 1.15rem; color: #f8fafc; }
    .owner-gate-sub { font-size: 0.76rem; color: #94a3b8; margin-top: 2px; }

    .owner-gate-field { margin-bottom: 14px; }
    .owner-gate-field label {
      display: block;
      font-size: 0.82rem;
      font-weight: 700;
      margin-bottom: 6px;
      color: #cbd5e1;
    }

    .owner-glass-input {
      width: 100%;
      background: rgba(15, 23, 42, 0.72) !important;
      color: #f8fafc !important;
      border: 1px solid rgba(148, 197, 255, 0.25) !important;
      border-radius: 12px !important;
      padding: 11px 12px !important;
      font-size: 0.92rem !important;
      outline: none;
    }

    .owner-glass-input:focus {
      border-color: #38bdf8 !important;
      box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.18);
    }

    .owner-gate-btn {
      width: 100%;
      background: linear-gradient(135deg, #2563eb 0%, #0284c7 55%, #38bdf8 100%);
      color: #ffffff;
      border: none;
      padding: 12px 14px;
      border-radius: 12px;
      font-weight: 800;
      font-size: 0.92rem;
      cursor: pointer;
      box-shadow: 0 10px 24px rgba(2, 132, 199, 0.35);
    }

    .owner-gate-err {
      margin-top: 10px;
      color: #fca5a5;
      font-size: 0.8rem;
      font-weight: 700;
      min-height: 18px;
    }

    @media (max-width: 768px) {
      .owner-gate-wrap { padding: 14px; align-items: flex-start; padding-top: 28px; }
      .owner-logo-orb { display: none; }
      .owner-gate-card { max-width: 100%; border-radius: 18px; padding: 18px 16px; }
      .owner-gate-main-logo { width: 46px; height: 46px; }
      .owner-gate-title { font-size: 1.02rem; }
    }
  `;
  document.head.appendChild(authStyles);

  const gateEl = document.createElement("div");
  gateEl.id = "ownerIsolatedGate";
  gateEl.className = "owner-gate-wrap";
  gateEl.innerHTML = `
    <img src="lawzi-logo.jpg" alt="" class="owner-logo-orb owner-orb-1" />
    <img src="lawzi-logo.jpg" alt="" class="owner-logo-orb owner-orb-2" />
    <img src="lawzi-logo.jpg" alt="" class="owner-logo-orb owner-orb-3" />
    <img src="lawzi-logo.jpg" alt="" class="owner-logo-orb owner-orb-4" />

    <div class="owner-gate-card">
      <div class="owner-gate-head">
        <div class="owner-gate-brand">
          <img src="lawzi-logo.jpg" alt="Lawzi Phone" class="owner-gate-main-logo" />
          <div>
            <div class="owner-gate-title">LAWZI PHONE</div>
            <div class="owner-gate-sub">دخول المالك برقم الهاتف وكلمة السر</div>
          </div>
        </div>
        <a href="index.html" class="owner-gate-store-link">المتجر</a>
      </div>

      <form id="ownerDirectPhoneForm">
        <div class="owner-gate-field">
          <label for="ownerPhoneGateInput">رقم هاتف المالك</label>
          <input type="tel" id="ownerPhoneGateInput" class="form-input owner-glass-input" placeholder="213652481017" required />
        </div>
        <div class="owner-gate-field">
          <label for="ownerPassGateInput">كلمة السر</label>
          <input type="password" id="ownerPassGateInput" class="form-input owner-glass-input" placeholder="أدخل كلمة السر" required />
        </div>
        <button type="submit" class="owner-gate-btn">دخول لوحة المالك</button>
        <div id="ownerGateErrorMsg" class="owner-gate-err"></div>
      </form>
    </div>
  `;

  dash.insertAdjacentElement("beforebegin", gateEl);

  function openDashboard() {
    gateEl.style.display = "none";
    dash.style.display = "block";
    renderOwnerStats();
    renderOwnerOrders();
    renderOwnerRepairs();
    setupOwnerProductImageField();
    setupOwnerSettingsCards();
  }

  if (hasSession()) {
    openDashboard();
    return;
  }

  dash.style.display = "none";
  gateEl.style.display = "flex";

  document.getElementById("ownerDirectPhoneForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const phoneEl = document.getElementById("ownerPhoneGateInput");
    const passEl = document.getElementById("ownerPassGateInput");
    const errEl = document.getElementById("ownerGateErrorMsg");

    const cleanPhone = normalizePhoneDigits(phoneEl?.value || "");
    const enteredPass = String(passEl?.value || "").trim();
    const expectedPass = getActiveOwnerPassword();

    if (cleanPhone !== normalizePhoneDigits(ALLOWED_OWNER_PHONE) || enteredPass !== expectedPass) {
      if (errEl) errEl.textContent = "رقم الهاتف أو كلمة السر غير صحيحة.";
      return;
    }

    if (errEl) errEl.textContent = "";
    setSession(true);
    openDashboard();
  });
})();
