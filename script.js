/* =========================================================
   0) เริ่มที่บนสุดเสมอเมื่อเปิดหน้าหรือรีเฟรช
   - ปิดการคืนตำแหน่งเลื่อนของเบราว์เซอร์ (ตอนรีเฟรชผลงานยังโหลดไม่เสร็จ หน้าสั้น
     ตำแหน่งเดิมจึงถูกบีบลงไปสุดหน้า = ส่วน Contact)
   - ล้าง #hash ค้างใน URL (เช่น #contact จากการกดเมนูครั้งก่อน)
   ========================================================= */
(() => {
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  const hadHash = !!location.hash;
  if (hadHash) history.replaceState(null, "", location.pathname + location.search);
  window.scrollTo(0, 0);
  if (hadHash) window.addEventListener("load", () => window.scrollTo(0, 0), { once: true });
})();

/* =========================================================
   1) ข้อมูลติดต่อ — แก้ที่นี่ที่เดียว (หน้าเว็บจะอัปเดตเอง)
   ========================================================= */
const CONTACT = {
  email: "paultep.j@gmail.com",
  line: "taopaultep",
};

/* =========================================================
   2) แหล่งข้อมูล: Google Sheets
   ---------------------------------------------------------
   เว็บดึงข้อมูลจากชีตนี้ทุกครั้งที่เปิดหน้า → แก้ในชีต แล้วรีเฟรชเว็บก็เห็นผลเลย
   ชีตต้องแชร์เป็น "Anyone with the link → Viewer"

   ▸ ชีต "Settings"  (คอลัมน์ key, value)
       available       true / open / yes  = เปิดรับงาน (จุดเขียว)
                       false / closed / no = ไม่รับงาน (จุดส้ม)
       available_text  ข้อความที่แสดงบนป้ายสถานะ

   ▸ ชีต "Clients"  (ไม่บังคับ — แบรนด์ที่เคยร่วมงานด้วย แถวที่ 1 คือหัวคอลัมน์)
       name    ชื่อแบรนด์ (จำเป็น — ถ้าไม่มีชีตนี้ ส่วน "Worked with" จะซ่อนอยู่)
       logo    path โลโก้ เช่น images/clients/sc.svg (แนะนำ SVG/PNG พื้นโปร่งใส) เว้นว่าง = แสดงเป็นชื่อตัวอักษร
       url     ลิงก์เว็บแบรนด์ (ไม่บังคับ)
       status  published (หรือเว้นว่าง) = แสดง · draft = ซ่อน

   ▸ ชีต "Projects"  (แถวที่ 1 คือหัวคอลัมน์)
       id, title, category, role, year, orientation, duration,
       thumbnail, youtube_url, description, status
       category     ข้อความอะไรก็ได้ เช่น Real Estate, Automotive — ใช้เป็นชื่อปุ่ม Filter ตรงตัวตามที่พิมพ์
                    ใส่หลายหมวดคั่นด้วย "/" ได้ เช่น Real Estate / Interview (งานนี้จะอยู่ทั้งสองหมวด)
       role         Filming | Editing | Color Grading | Filming / Editing | Editing / Color Grading
       orientation  vertical (9:16) | horizontal (16:9)
       duration     เช่น 0:34  (แนะนำตั้งรูปแบบคอลัมน์เป็น Plain text)
       thumbnail    path รูปในโฟลเดอร์ images/ เช่น images/01-cover.jpg
                    เว้นว่าง = ใช้ภาพปกจาก YouTube ให้อัตโนมัติ
       youtube_url  ลิงก์ YouTube แบบไหนก็ได้ (shorts, watch?v=, youtu.be)
       status       published = แสดงบนเว็บ · อย่างอื่น (เช่น draft) = ซ่อน
   ========================================================= */
const SHEET_ID = "1a3LWkKPAznU3RTDoNCc5Y-W-0Mv6PN7WBc3yjHyze44";
// headers=1 สำคัญ: บังคับให้ Google ถือแถวแรกเป็นหัวคอลัมน์แถวเดียว
// (ถ้าไม่ใส่ Google อาจรวมแถวข้อมูลแรกเข้าไปในหัวคอลัมน์ ทำให้โปรเจกต์ 01 หายไป)
const sheetUrl = (name) =>
  `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(name)}`;
const SHEET_TIMEOUT_MS = 8000;

/* ข้อมูลสำรอง — ใช้เมื่อยังไม่ได้แชร์ชีต หรือโหลดไม่สำเร็จ */
const DEFAULT_AVAILABLE_TEXT = "Available";
const FALLBACK_SETTINGS = { available: true, text: DEFAULT_AVAILABLE_TEXT };
const FALLBACK_PROJECTS = [
  {
    id: "01",
    title: "The Grace within — Project Showcase",
    category: "Real Estate",
    categories: ["Real Estate"],
    roles: ["Filming / Editing"],
    orientation: "vertical",
    year: "2026",
    duration: "0:34",
    thumbnail: "images/01-cover.jpg",
    embed: "https://www.youtube.com/shorts/95UJGuEqv5U",
    description: "วิดีโอโชว์เคสโครงการบ้านหรู ตั้งแต่ภายนอก สระว่ายน้ำ ไปจนถึงภายในบ้าน",
  },
];

/* รายการที่ใช้แสดงจริง (เริ่มจากข้อมูลสำรอง แล้วถูกแทนที่ด้วยข้อมูลจากชีตเมื่อโหลดสำเร็จ) */
let PROJECTS = [...FALLBACK_PROJECTS];

/* =========================================================
   ด้านล่างนี้เป็นโค้ดการทำงาน — ปกติไม่ต้องแก้
   ========================================================= */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const escapeHTML = (str = "") =>
  String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** รับลิงก์ Box ได้หลายรูปแบบ แล้วแปลงเป็นลิงก์ embed */
function toBoxEmbed(input) {
  const value = String(input || "").trim();
  if (!value) return "";
  if (/\/embed\/s\//.test(value)) return value;                       // เป็นลิงก์ embed อยู่แล้ว
  const shared = value.match(/^(https:\/\/[\w.-]*box\.com)\/s\/([\w-]+)/i); // ลิงก์แชร์ปกติ
  if (shared) return `${shared[1]}/embed/s/${shared[2]}`;
  if (/^[\w-]+$/.test(value)) return `https://app.box.com/embed/s/${value}`; // ใส่มาแค่ ID
  return value;
}

/** ดึง Video ID จากลิงก์ YouTube ทุกแบบ
 *  รองรับ: youtube.com/shorts/ID · youtube.com/watch?v=ID · youtu.be/ID · /embed/ID · /live/ID
 *  (รวมถึง m.youtube.com และ youtube-nocookie.com) ถ้าไม่ใช่ลิงก์ YouTube จะคืนค่าว่าง */
function getYouTubeId(input) {
  let url;
  try { url = new URL(String(input || "").trim()); } catch { return ""; }
  const host = url.hostname.replace(/^(www|m|music)\./i, "").toLowerCase();
  let id = "";

  if (host === "youtu.be") {
    id = url.pathname.split("/")[1] || "";
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") id = url.searchParams.get("v") || "";
    else id = (url.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/) || [])[1] || "";
  }
  return /^[\w-]{11}$/.test(id) ? id : "";
}

function toYouTubeEmbed(input, minimal = false) {
  const id = getYouTubeId(input);
  if (!id) return "";
  let url = `https://www.youtube.com/embed/${id}?autoplay=1&rel=0&modestbranding=1`;
  if (minimal) {
    // controls=0 ซ่อนแถบควบคุม/ปุ่มแชร์ของ YouTube — ใช้ปุ่มควบคุมของเว็บเองผ่าน IFrame API แทน
    url += "&controls=0&playsinline=1&iv_load_policy=3&fs=0&disablekb=1&enablejsapi=1";
    if (/^https?:$/.test(location.protocol)) url += `&origin=${encodeURIComponent(location.origin)}`;
  }
  return url;
}

const youTubeThumb = (input) => {
  const id = getYouTubeId(input);
  return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : "";
};

/** เลือกแหล่งวิดีโออัตโนมัติ: YouTube ก่อน แล้วค่อย Box */
const resolveVideoSrc = (input) => toYouTubeEmbed(input) || toBoxEmbed(input);

const isPlaceholder = (url) => !url || /REPLACE_WITH/i.test(url);

/* ---------------------------------------------------------
   Google Sheets loader
   --------------------------------------------------------- */
/** แปลงข้อความ CSV → array ของแถว (รองรับ "…" ที่มีคอมมา/ขึ้นบรรทัดใหม่/"" ข้างใน) */
function parseCSV(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  text = text.replace(/^﻿/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      rows.push(row); row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

/** แถวแรก = หัวคอลัมน์ → array ของ object เช่น { id:"01", title:"…" } */
function csvToObjects(text) {
  const [head, ...body] = parseCSV(text);
  if (!head) return [];
  const keys = head.map((h) => h.trim().toLowerCase());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] || "").trim()])));
}

async function fetchSheet(name) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), SHEET_TIMEOUT_MS);
  try {
    const res = await fetch(sheetUrl(name), { signal: ctrl.signal, cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    // ถ้าชีตยังไม่แชร์ Google จะส่งหน้า HTML (ขอล็อกอิน) กลับมาแทน CSV
    if (/^\s*</.test(text)) throw new Error("ชีตไม่ได้เปิดแชร์ (ได้ HTML แทน CSV)");
    return csvToObjects(text);
  } finally {
    clearTimeout(timer);
  }
}

const TRUE_WORDS = ["true", "open", "yes", "1", "on", "available"];
const FALSE_WORDS = ["false", "closed", "no", "0", "off", "unavailable"];

function parseSettings(rows) {
  const map = Object.fromEntries(rows.map((r) => [(r.key || "").toLowerCase(), r.value || ""]));
  const flag = (map.available || "").trim().toLowerCase();
  const available = FALSE_WORDS.includes(flag) ? false : TRUE_WORDS.includes(flag) ? true : FALLBACK_SETTINGS.available;
  const text = (map.available_text || "").trim() || (available ? DEFAULT_AVAILABLE_TEXT : "Currently unavailable");
  return { available, text };
}

/** แยกหมวดหลายค่าที่คั่นด้วย "/" → ["Real Estate", "Interview"] (trim, ตัดค่าว่าง, ตัดซ้ำในงานเดียวกัน) */
const splitCategories = (value) => [...new Set(String(value || "").split("/").map((c) => c.trim()).filter(Boolean))];
/** หมวดทั้งหมดของผลงานหนึ่งชิ้น */
const catsOf = (p) => p.categories || splitCategories(p.category);

const normalizeOrientation = (value) =>
  /vert|portrait|9\s*[:x/]\s*16/i.test(String(value || "")) ? "vertical" : "landscape";

/** Google Sheets มักแปลง "0:34" เป็นเวลา 0:34:00 → แปลงกลับเป็น 0:34 */
function normalizeDuration(value) {
  const v = String(value || "").trim();
  const m = v.match(/^(\d+):(\d{2}):00$/);
  return m ? `${m[1]}:${m[2]}` : v;
}

const safeImagePath = (value) => {
  const v = String(value || "").trim();
  return /^(javascript|data|vbscript):/i.test(v) ? "" : v;
};

/** แปลง 1 แถวในชีต → object ผลงาน (คืน null ถ้าไม่ใช่ status "published") */
function rowToProject(row) {
  if ((row.status || "").trim().toLowerCase() !== "published") return null;
  if (!row.title) return null;
  return {
    id: row.id,
    title: row.title,
    category: (row.category || "").trim(),                  // ข้อความต้นฉบับ ใช้แสดงบนการ์ด/Modal
    categories: splitCategories(row.category),               // แยกด้วย "/" ใช้กรองและนับจำนวน
    roles: row.role ? [row.role] : [],
    orientation: normalizeOrientation(row.orientation),
    year: row.year,
    duration: normalizeDuration(row.duration),
    // ว่าง = ดึงภาพปกจาก YouTube / ระบุ path = ใช้รูปนั้น
    thumbnail: safeImagePath(row.thumbnail) || youTubeThumb(row.youtube_url),
    embed: row.youtube_url,
    description: row.description,
  };
}

/* ---------------------------------------------------------
   Availability badge (สถานะรับงาน)
   --------------------------------------------------------- */
const availabilityEl = $("#availability");   // ป้ายบน Hero (ใช้ซ่อนชั่วคราวระหว่างรอโหลด)

/** อัปเดตป้ายสถานะรับงานทุกจุดในหน้า (Hero + Contact) */
function applyAvailability({ available, text }) {
  $$("[data-avail]").forEach((el) => {
    el.dataset.state = available ? "open" : "closed";
    const label = $("[data-avail-text]", el);
    if (label) label.textContent = text;
  });
  availabilityEl.classList.remove("is-pending");
}


/* ---------------------------------------------------------
   Works grid + filter
   --------------------------------------------------------- */
const grid = $("#worksGrid");
const emptyMsg = $("#worksEmpty");
let activeFilter = null;                 // null = All, ไม่งั้นคือข้อความหมวดแบบตรงตัว
const filtersWrap = $(".filters");
const filtersBar = $("#filters");

const EMPTY_TEXT = "ยังไม่มีผลงานในหมวดนี้";
// เลขลำดับบนการ์ด = ลำดับที่แสดงจริงในแต่ละกลุ่ม (กำหนดใน renderWorks) — ลำดับถูกสุ่ม จึงไม่ใช้เลข id ในชีต
const projectNo = (project) => project.no || String(PROJECTS.indexOf(project) + 1).padStart(2, "0");

function cardTemplate(project, index, tease = null) {
  const vertical = project.orientation === "vertical";
  const w = vertical ? 720 : 1280;
  const h = vertical ? 1280 : 720;
  const badgeLeft = vertical ? "9:16" : "16:9";
  const roles = (project.roles || []).join(" / ");
  const no = projectNo(project);

  return `
    <article class="work ${vertical ? "work--vertical" : "work--landscape"}${tease ? " work--tease" : ""}" style="--i:${index}">
      ${tease ? '<div class="work__tease" inert>' : ""}
      <div class="work__media">
        <div class="work__ph" aria-hidden="true">
          <span class="work__ph-no">${no}</span>
          <span class="work__ph-hint">Cover image<br /><code>${escapeHTML(project.thumbnail || `images/${no}-cover.jpg`)}</code></span>
        </div>
        ${project.thumbnail
          ? `<img src="${escapeHTML(project.thumbnail)}" alt="" width="${w}" height="${h}" loading="lazy" decoding="async" draggable="false" />`
          : ""}
        <span class="work__play" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg>
        </span>
        <div class="work__badges" aria-hidden="true">
          <span class="work__badge">${badgeLeft}</span>
          ${project.duration ? `<span class="work__badge">${escapeHTML(project.duration)}</span>` : ""}
        </div>
      </div>
      <div class="work__body">
        <p class="work__meta">
          <span class="work__no">${no}</span>
          ${project.category ? `<span class="work__cat">${escapeHTML(project.category)}</span>` : ""}
          ${project.year ? `<span>${escapeHTML(project.year)}</span>` : ""}
        </p>
        <h3 class="work__title">
          <button type="button" class="work__link" data-index="${PROJECTS.indexOf(project)}"
            aria-label="เล่นวิดีโอ ${escapeHTML(project.title)}">${escapeHTML(project.title)}</button>
        </h3>
        ${roles ? `<p class="work__roles">${escapeHTML(roles)}</p>` : ""}
        ${project.description ? `<p class="work__desc" title="${escapeHTML(project.description)}">${escapeHTML(project.description)}</p>` : ""}
      </div>
      ${tease ? `</div>
      <button type="button" class="work__more" data-more="${tease.key}" aria-label="ดูผลงานเพิ่มอีก ${tease.more} งาน">More <span>+${tease.more}</span></button>` : ""}
    </article>`;
}

const ARROW_L = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
const ARROW_R = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';

/** หัวกลุ่มผลงาน (ป้ายบอกประเภท + ปุ่มลูกศรสำหรับสไลด์แนวตั้ง) */
function groupHead(label, count, withNav = false) {
  return `<div class="wg__head">
    <p class="wg__label"><b>${label}</b></p>
    ${withNav ? `<div class="vnav" hidden>
      <button type="button" data-dir="-1" aria-label="เลื่อนไปทางซ้าย">${ARROW_L}</button>
      <button type="button" data-dir="1" aria-label="เลื่อนไปทางขวา">${ARROW_R}</button>
    </div>` : ""}
  </div>`;
}

/** สไลด์งานแนวตั้ง: ปัดนิ้ว / ลากเมาส์ / ปุ่มลูกศร / คีย์บอร์ด (โฟกัสที่แถบแล้วกดลูกศร) */
function initVerticalSliders() {
  $$(".wg--vertical", grid).forEach((section) => {
    const slider = $(".vslider", section);
    const track = $(".vslider__track", section);
    const nav = $(".vnav", section);
    const [prev, next] = $$("button", nav);
    let suppressClick = false;

    const update = () => {
      const max = track.scrollWidth - track.clientWidth;
      const overflow = max > 2;
      nav.hidden = !overflow;
      slider.classList.toggle("vslider--l", overflow && track.scrollLeft > 4);
      slider.classList.toggle("vslider--r", overflow && track.scrollLeft < max - 4);
      prev.disabled = track.scrollLeft <= 4;
      next.disabled = track.scrollLeft >= max - 4;
    };

    let ticking = false;
    track.addEventListener("scroll", () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => { ticking = false; update(); });
    }, { passive: true });
    new ResizeObserver(update).observe(track);

    // ปุ่มลูกศร: เลื่อนทีละ "หน้า" (จำนวนการ์ดที่เห็นพอดี)
    const step = () => {
      const first = track.firstElementChild;
      const w = first ? first.getBoundingClientRect().width + 20 : 240;
      return Math.max(w, Math.floor(track.clientWidth / w) * w);
    };
    nav.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (btn) track.scrollBy({ left: Number(btn.dataset.dir) * step(), behavior: "smooth" });
    });

    // ลากด้วยเมาส์ (ทัชสกรีนใช้การปัดของเบราว์เซอร์อยู่แล้ว)
    track.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      const startX = e.clientX;
      const startLeft = track.scrollLeft;
      let moved = false;
      const move = (ev) => {
        const dx = ev.clientX - startX;
        if (!moved && Math.abs(dx) > 5) { moved = true; track.classList.add("is-dragging"); }
        if (moved) track.scrollLeft = startLeft - dx;
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
        track.classList.remove("is-dragging");
        if (moved) { suppressClick = true; setTimeout(() => { suppressClick = false; }, 0); }
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    });
    // ลากเสร็จแล้วอย่าให้นับเป็นการคลิกเปิดวิดีโอ
    track.addEventListener("click", (e) => {
      if (suppressClick) { e.stopPropagation(); e.preventDefault(); }
    }, true);

    update();
  });
}

/** เอฟเฟกต์ของเส้น rail: ลากเส้นเมื่อเลื่อนมาถึง + กลุ่ม Horizontal รออยู่แบบเบลอ แล้วโฟกัสชัดเมื่อเลื่อนเข้าใกล้ */
let railInObserver = null;
let railFocusObserver = null;
let railFocusObserverV = null;
function initRailFx() {
  railFocusObserver?.disconnect();
  railFocusObserverV?.disconnect();
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!grid.classList.contains("has-rail") || reduce || !("IntersectionObserver" in window)) {
    grid.classList.remove("fx");
    return;
  }
  grid.classList.add("fx");

  if (!railInObserver) {
    railInObserver = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) grid.classList.add("rail-in");
    }, { threshold: 0.12 });
    railInObserver.observe(grid);
  }

  const h = $(".wg--h", grid);
  if (!h) return;
  // เข้าโซนโฟกัสเมื่อกลุ่ม Horizontal โผล่เหนือ 30% ล่างของหน้าจอ → ก่อนหน้านั้นเห็นเป็นเงาเบลอ "ดักอยู่"
  railFocusObserver = new IntersectionObserver(([e]) => h.classList.toggle("is-focus", e.isIntersecting), {
    rootMargin: "0px 0px -30% 0px",
  });
  railFocusObserver.observe(h);

  // สะท้อนกัน: ตอนเลื่อนลงไปถึงแนวนอน กลุ่ม Vertical ด้านบนจะเบลอรออยู่ แล้วโฟกัสชัดเมื่อเลื่อนย้อนขึ้นมาใกล้
  const v = $(".wg--vertical", grid);
  if (v) {
    railFocusObserverV = new IntersectionObserver(([e]) => v.classList.toggle("is-focus", e.isIntersecting), {
      rootMargin: "-30% 0px 0px 0px",
    });
    railFocusObserverV.observe(v);
  }
}

/** สุ่มลำดับ (Fisher–Yates) — ได้ลำดับใหม่ทุกครั้งที่เปิด/รีเฟรชหน้า */
function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const k = Math.floor(Math.random() * (i + 1));
    [a[i], a[k]] = [a[k], a[i]];
  }
  return a;
}

const PREVIEW_COUNT = 4;                 // แสดงกี่งานก่อนกด More (งานที่ 5 เป็นตัวล่อเบลอๆ)
const expanded = { v: false, h: false }; // กลุ่มไหนกด More แล้ว (v = แนวตั้ง, h = แนวนอน)

// มือถือ (กว้างไม่เกิน 760px) แสดงทุกงานเลย ไม่มี More · คอมพิวเตอร์/แท็บเล็ตกว้างยังมี More
const mobileMQ = window.matchMedia("(max-width: 760px)");
let worksReady = false;
mobileMQ.addEventListener("change", () => { if (worksReady) renderWorks(activeFilter); });   // หมุนจอ/ย่อขยายหน้าต่างข้ามจุดตัด

/** การ์ดของกลุ่มหนึ่ง: ยังไม่กด More → 4 งาน + งานที่ 5 เบลอ · กดแล้ว → ทุกงาน */
function groupCards(group, key) {
  const collapsed = !mobileMQ.matches && !expanded[key] && group.length > PREVIEW_COUNT;
  const shown = collapsed ? group.slice(0, PREVIEW_COUNT + 1) : group;
  const more = group.length - PREVIEW_COUNT;
  const html = shown
    .map((p, i) => cardTemplate(p, i, collapsed && i === PREVIEW_COUNT ? { key, more } : null))
    .join("");
  return { html, collapsed };
}

function renderWorks(filter = null) {
  const list = filter === null ? PROJECTS : PROJECTS.filter((p) => catsOf(p).includes(filter));
  const landscape = list.filter((p) => p.orientation !== "vertical");
  const vertical = list.filter((p) => p.orientation === "vertical");
  const both = landscape.length > 0 && vertical.length > 0;
  [vertical, landscape].forEach((group) => group.forEach((p, i) => { p.no = String(i + 1).padStart(2, "0"); }));

  const vCards = groupCards(vertical, "v");
  const hCards = groupCards(landscape, "h");

  let html = ""; // แนวตั้ง (สไลด์) อยู่บน → แนวนอน (grid) อยู่ล่าง
  if (vertical.length) {
    html += `<section class="wg wg--vertical">
      ${groupHead("Vertical · 9:16", vertical.length, true)}
      <div class="vslider${vCards.collapsed ? " vslider--collapsed" : ""}">
        <div class="vslider__track" tabindex="0" role="region" aria-label="ผลงานแนวตั้ง เลื่อนซ้าย-ขวาเพื่อดูเพิ่ม">
          ${vCards.html}
        </div>
      </div>
    </section>`;
  }
  if (landscape.length) {
    html += `<section class="wg wg--h" id="works-horizontal">
      ${both ? groupHead("Horizontal · 16:9", landscape.length) : ""}
      <div class="works">${hCards.html}</div>
    </section>`;
  }
  grid.classList.toggle("has-rail", both);   // เส้นนำทางด้านซ้ายแสดงเมื่อมีทั้งแนวตั้งและแนวนอน
  grid.innerHTML = html;
  initVerticalSliders();
  initRailFx();
  emptyMsg.textContent = EMPTY_TEXT;
  emptyMsg.hidden = list.length > 0;

  // ภาพปก: เฟดเข้าเมื่อโหลดเสร็จ / ถ้าโหลดไม่ได้ให้ซ่อนแล้วโชว์พื้นหลังแทน
  $$(".work__media img", grid).forEach((img) => {
    const done = () => img.classList.add("is-loaded");
    if (img.complete && img.naturalWidth) done();
    else {
      img.addEventListener("load", done, { once: true });
      img.addEventListener("error", () => img.remove(), { once: true });
    }
  });
}

/* ---------------------------------------------------------
   Filter แบบ Dynamic — สร้างปุ่มจากคอลัมน์ "category" ของผลงานที่ published
   ข้อความบนปุ่มตรงตัวกับที่พิมพ์ในชีต (แยกหลายหมวดด้วย "/") · เรียงตามลำดับที่ปรากฏครั้งแรก · แสดงจำนวนงาน
   --------------------------------------------------------- */
function buildFilters() {
  const counts = new Map();
  PROJECTS.forEach((p) => {
    catsOf(p).forEach((c) => counts.set(c, (counts.get(c) || 0) + 1));   // งานหลายหมวดถูกนับในทุกหมวดของมัน
  });
  if (activeFilter !== null && !counts.has(activeFilter)) activeFilter = null; // หมวดที่เลือกไว้หายไปแล้ว → กลับไป All

  const makeBtn = (label, count, value) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "filter";
    btn.filterValue = value;
    const on = value === activeFilter;
    btn.classList.toggle("is-active", on);
    btn.setAttribute("aria-pressed", String(on));
    const num = document.createElement("span");
    num.className = "filter__count";
    num.textContent = count;
    btn.append(document.createTextNode(label + " "), num);   // textContent เท่านั้น ไม่ใส่ HTML จากชีต
    return btn;
  };

  filtersBar.replaceChildren(
    makeBtn("All", PROJECTS.length, null),
    ...[...counts].map(([name, n]) => makeBtn(name, n, name))
  );
  filtersWrap.hidden = PROJECTS.length === 0;
  const active = $(".filter.is-active", filtersBar);
  if (active) centerFilter(active, false);
  updateFiltersFade();
}

/** เลื่อนแถบ Filter ให้ปุ่มอยู่กลางๆ (เลื่อนเฉพาะในแถบ ไม่ทำให้หน้าเว็บกระโดด) */
function centerFilter(btn, smooth = true) {
  const left = btn.offsetLeft - (filtersBar.clientWidth - btn.offsetWidth) / 2;
  filtersBar.scrollTo({ left: Math.max(0, left), behavior: smooth ? "smooth" : "auto" });
}

/** ขอบจางซ้าย/ขวา เมื่อยังมีปุ่มล้นออกไปให้เลื่อนดู */
function updateFiltersFade() {
  const max = filtersBar.scrollWidth - filtersBar.clientWidth;
  filtersWrap.classList.toggle("has-l", max > 2 && filtersBar.scrollLeft > 4);
  filtersWrap.classList.toggle("has-r", max > 2 && filtersBar.scrollLeft < max - 4);
}

let fadeTick = false;
filtersBar.addEventListener("scroll", () => {
  if (fadeTick) return;
  fadeTick = true;
  requestAnimationFrame(() => { fadeTick = false; updateFiltersFade(); });
}, { passive: true });
new ResizeObserver(updateFiltersFade).observe(filtersBar);

// เมาส์ล้อ (แนวตั้ง) เลื่อนแถบไปซ้าย-ขวาได้ เฉพาะตอนที่แถบยังเลื่อนไปทางนั้นได้อีก
filtersBar.addEventListener("wheel", (e) => {
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
  const max = filtersBar.scrollWidth - filtersBar.clientWidth;
  const canMove = e.deltaY > 0 ? filtersBar.scrollLeft < max - 1 : filtersBar.scrollLeft > 1;
  if (max > 2 && canMove) {
    e.preventDefault();
    filtersBar.scrollLeft += e.deltaY;
  }
}, { passive: false });

filtersBar.addEventListener("click", (e) => {
  const btn = e.target.closest(".filter");
  if (!btn || btn.classList.contains("is-active")) return;
  activeFilter = btn.filterValue;
  $$(".filter", filtersBar).forEach((b) => {
    const on = b === btn;
    b.classList.toggle("is-active", on);
    b.setAttribute("aria-pressed", String(on));
  });
  centerFilter(btn);
  renderWorks(activeFilter);
});

grid.addEventListener("click", (e) => {
  const moreBtn = e.target.closest(".work__more");
  if (moreBtn) {
    expanded[moreBtn.dataset.more] = true;
    renderWorks(activeFilter);
    return;
  }
  const link = e.target.closest(".work__link");
  if (link) openModal(PROJECTS[Number(link.dataset.index)], link);
});

/* ---------------------------------------------------------
   Lightbox modal — สร้าง iframe ตอนเปิดเท่านั้น และลบทิ้งตอนปิด
   (หน้าเว็บจึงไม่โหลด iframe หลายอันพร้อมกัน และวิดีโอหยุดเล่นเมื่อปิด)
   --------------------------------------------------------- */
const modal = $("#modal");
const modalFrame = $("#modalFrame");
const modalTitle = $("#modalTitle");
const modalMeta = $("#modalMeta");
const modalClose = $(".modal__close", modal);
let lastFocus = null;
let closeTimer = null;

/* ---------------------------------------------------------
   YouTube mini player — ลดป้ายของ YouTube ให้เหลือน้อยที่สุด
   ปิดแถบควบคุมของ YouTube (controls=0) แล้วใช้ปุ่มควบคุมเล็กๆ ของเว็บเองผ่าน IFrame API
   * ชื่อคลิป/ชาแนล/โลโก้ Shorts เป็นส่วนของตัวเล่น YouTube ซ่อนทั้งหมดไม่ได้
     แต่ตอนเล่นปกติจะเหลือน้อยมาก (อาจโผล่ชั่วครู่ตอนเริ่มและตอนหยุดชั่วคราว)
   --------------------------------------------------------- */
const MINI_ICONS = {
  play:  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor" stroke="none"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5v14M17 5v14" stroke-width="3"/></svg>',
  vol:   '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h4l5 4v-13l-5 4z" fill="currentColor"/><path d="M16.5 9a4 4 0 0 1 0 6"/></svg>',
  mute:  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h4l5 4v-13l-5 4z" fill="currentColor"/><path d="M17 9.5l4 5M21 9.5l-4 5"/></svg>',
  fs:    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
};

let ytApiPromise = null;
let mini = null;       // { player, timer, toggle }
let miniToken = 0;

function loadYouTubeAPI() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (!ytApiPromise) {
    ytApiPromise = new Promise((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (typeof prev === "function") prev(); resolve(); };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.onerror = () => { ytApiPromise = null; reject(new Error("โหลด YouTube API ไม่ได้")); };
      document.head.appendChild(s);
    });
  }
  return ytApiPromise;
}

function destroyMiniPlayer() {
  miniToken++;
  if (!mini) return;
  clearInterval(mini.timer);
  try { mini.player.destroy(); } catch { /* ไม่เป็นไร */ }
  mini = null;
}

/** เปิดวิดีโอ YouTube แบบ mini player */
function openYouTubeMini(project) {
  const token = ++miniToken;
  modalFrame.innerHTML = `<div class="modal__loader" aria-hidden="true"></div>`;

  const iframe = document.createElement("iframe");
  iframe.src = toYouTubeEmbed(project.embed, true);
  iframe.title = project.title;
  iframe.allow = "autoplay; fullscreen; picture-in-picture; encrypted-media; clipboard-read *; clipboard-write *";
  iframe.referrerPolicy = "strict-origin-when-cross-origin";
  iframe.setAttribute("frameborder", "0");
  iframe.addEventListener("load", () => $(".modal__loader", modalFrame)?.remove(), { once: true });
  modalFrame.appendChild(iframe);

  // ตัวดักคลิปทับวิดีโอ: แตะ = เล่น/หยุด (ไม่ให้ UI ของ YouTube ถูกกดโดยตรง)
  const tap = document.createElement("button");
  tap.type = "button";
  tap.className = "vc__tap";
  tap.tabIndex = -1;
  tap.setAttribute("aria-label", "เล่น / หยุดวิดีโอ");
  modalFrame.appendChild(tap);

  const bar = document.createElement("div");
  bar.className = "vc";
  bar.hidden = true;
  const canFs = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  bar.innerHTML = `
    <button type="button" class="vc__btn" data-act="play" aria-label="เล่น / หยุด">${MINI_ICONS.pause}</button>
    <input class="vc__seek" type="range" min="0" max="1000" step="1" value="0" aria-label="เลื่อนตำแหน่งวิดีโอ" />
    <button type="button" class="vc__btn" data-act="mute" aria-label="เปิด / ปิดเสียง">${MINI_ICONS.vol}</button>
    ${canFs ? `<button type="button" class="vc__btn" data-act="fs" aria-label="เต็มจอ">${MINI_ICONS.fs}</button>` : ""}`;
  modalFrame.appendChild(bar);

  // ถ้าโหลด API ไม่ได้ / วิดีโอห้าม embed → กลับไปใช้ตัวเล่น YouTube ปกติ (มีแถบควบคุมครบ)
  const fallback = () => {
    if (token !== miniToken) return;
    tap.remove(); bar.remove();
    iframe.src = toYouTubeEmbed(project.embed);
  };

  loadYouTubeAPI().then(() => {
    if (token !== miniToken || modal.hidden) return;
    const seek = $(".vc__seek", bar);
    const playBtn = $('[data-act="play"]', bar);
    const muteBtn = $('[data-act="mute"]', bar);
    let dragging = false;

    const player = new YT.Player(iframe, {
      events: {
        onReady: () => {
          if (token !== miniToken) return;
          bar.hidden = false;
          try { player.playVideo(); } catch { /* autoplay ถูกบล็อก ผู้ใช้กดเล่นเองได้ */ }
          sync();
        },
        onStateChange: sync,
        onError: fallback,
      },
    });

    const state = () => { try { return player.getPlayerState(); } catch { return -1; } };

    function sync() {
      if (token !== miniToken) return;
      const playing = state() === 1;
      playBtn.innerHTML = playing ? MINI_ICONS.pause : MINI_ICONS.play;
      modalFrame.classList.toggle("is-paused", !playing);
      try { muteBtn.innerHTML = player.isMuted() ? MINI_ICONS.mute : MINI_ICONS.vol; } catch { /* ยังไม่พร้อม */ }
    }

    function toggle() {
      const s = state();
      if (s === 0) { player.seekTo(0, true); player.playVideo(); }
      else if (s === 1) player.pauseVideo();
      else player.playVideo();
    }

    const timer = setInterval(() => {
      if (dragging) return;
      try {
        const d = player.getDuration();
        if (d > 0) seek.value = String(Math.round((player.getCurrentTime() / d) * 1000));
      } catch { /* ยังไม่พร้อม */ }
    }, 250);

    tap.addEventListener("click", toggle);
    seek.addEventListener("pointerdown", () => { dragging = true; });
    seek.addEventListener("pointerup", () => { dragging = false; });
    seek.addEventListener("input", () => {
      try { player.seekTo((player.getDuration() * Number(seek.value)) / 1000, true); } catch { /* ไม่เป็นไร */ }
    });
    bar.addEventListener("click", (e) => {
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "play") toggle();
      if (act === "mute") { player.isMuted() ? player.unMute() : player.mute(); sync(); }
      if (act === "fs") {
        if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        else (modalFrame.requestFullscreen || modalFrame.webkitRequestFullscreen).call(modalFrame);
      }
    });

    mini = { player, timer, toggle };
  }).catch(fallback);
}

function openModal(project, trigger) {
  if (!project) return;
  clearTimeout(closeTimer);
  lastFocus = trigger || document.activeElement;

  const src = resolveVideoSrc(project.embed);
  modalFrame.classList.toggle("is-vertical", project.orientation === "vertical");
  modalTitle.textContent = `${projectNo(project)} — ${project.title}`;
  modalMeta.textContent = [project.category, (project.roles || []).join(" / ")]
    .filter(Boolean)
    .join("  ·  ");

  if (isPlaceholder(src)) {
    modalFrame.innerHTML = `
      <div class="modal__placeholder">
        <strong>ยังไม่ได้ใส่ลิงก์วิดีโอ</strong>
        <span>ใส่ลิงก์ YouTube หรือ Box Embed ของโปรเจกต์นี้ใน script.js</span>
        <code>${escapeHTML(project.embed || "embed: \"https://www.youtube.com/shorts/...\"")}</code>
      </div>`;
  } else if (getYouTubeId(project.embed)) {
    openYouTubeMini(project);
  } else {
    modalFrame.innerHTML = `<div class="modal__loader" aria-hidden="true"></div>`;
    const iframe = document.createElement("iframe");
    iframe.src = src;
    iframe.title = project.title;
    iframe.allow = "autoplay; fullscreen; picture-in-picture; encrypted-media; clipboard-read *; clipboard-write *; local-network-access *";
    iframe.referrerPolicy = "strict-origin-when-cross-origin"; // YouTube ต้องการ referrer
    iframe.setAttribute("frameborder", "0");
    iframe.setAttribute("allowfullscreen", "");
    iframe.setAttribute("webkitallowfullscreen", "");
    iframe.setAttribute("msallowfullscreen", "");
    iframe.addEventListener("load", () => $(".modal__loader", modalFrame)?.remove(), { once: true });
    modalFrame.appendChild(iframe);
  }

  modal.classList.remove("is-closing");
  modal.hidden = false;
  document.body.classList.add("is-locked");
  modalClose.focus({ preventScroll: true });
}

function closeModal() {
  if (modal.hidden || modal.classList.contains("is-closing")) return;
  modal.classList.add("is-closing");
  closeTimer = setTimeout(() => {
    modal.hidden = true;
    modal.classList.remove("is-closing");
    destroyMiniPlayer();
    modalFrame.classList.remove("is-paused");
    modalFrame.innerHTML = ""; // ลบ iframe → หยุดวิดีโอ
    document.body.classList.remove("is-locked");
    lastFocus?.focus({ preventScroll: true });
  }, 220);
}

modal.addEventListener("click", (e) => {
  if (e.target.closest("[data-close]")) closeModal();
});

document.addEventListener("keydown", (e) => {
  if (modal.hidden) return;
  if (e.key === "Escape") closeModal();
  if (mini && (e.key === " " || e.key.toLowerCase() === "k") && !/^(INPUT|BUTTON)$/.test(document.activeElement?.tagName)) {
    e.preventDefault();
    mini.toggle();
  }
  if (e.key === "Tab") {
    // เก็บโฟกัสไว้ใน modal
    const focusables = $$("button:not([tabindex='-1']), input, iframe", modal).filter((el) => !el.closest("[hidden]"));
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});

/* ---------------------------------------------------------
   Copy to clipboard + Toast
   --------------------------------------------------------- */
const toast = $("#toast");
let toastTimer = null;

function showToast(message, isError = false) {
  toast.textContent = message;
  toast.classList.toggle("is-error", isError);
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2400);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback สำหรับเบราว์เซอร์เก่า / เปิดไฟล์แบบ file://
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;opacity:0;pointer-events:none";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

$$("[data-contact]").forEach((el) => {
  el.textContent = CONTACT[el.dataset.contact] || "—";
});

$$("[data-copy]").forEach((btn) => {
  const key = btn.dataset.copy;
  const label = key === "email" ? "อีเมล" : "LINE ID";
  btn.setAttribute("aria-label", `คัดลอก${label} ${CONTACT[key] || ""}`);
  btn.addEventListener("click", async () => {
    const ok = await copyText(CONTACT[key]);
    showToast(ok ? `คัดลอก${label}แล้ว — ${CONTACT[key]}` : "คัดลอกไม่สำเร็จ ลองอีกครั้ง", !ok);
  });
});

/* ---------------------------------------------------------
   ลิงก์ในหน้า: เลื่อนอย่างนุ่มนวลโดยไม่เติม #hash ลง URL
   (กันไม่ให้รีเฟรชแล้วเด้งไปที่ส่วนนั้น)
   --------------------------------------------------------- */
document.addEventListener("click", (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  const id = a.getAttribute("href").slice(1);
  if (!id) return;
  const target = document.getElementById(id);
  if (!target) return;
  e.preventDefault();
  const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (id === "top") window.scrollTo({ top: 0, behavior: smooth ? "smooth" : "auto" });
  else target.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
});

/* ---------------------------------------------------------
   Nav: เส้นขอบเมื่อเลื่อน + ไฮไลต์เมนูตาม section
   --------------------------------------------------------- */
const nav = $("#nav");
const onScroll = () => nav.classList.toggle("is-scrolled", window.scrollY > 8);
window.addEventListener("scroll", onScroll, { passive: true });
onScroll();

if ("IntersectionObserver" in window) {
  const links = $$(".nav__links a");
  const spy = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        links.forEach((a) => a.classList.toggle("is-current", a.getAttribute("href") === `#${entry.target.id}`));
      });
    },
    { rootMargin: "-45% 0px -50% 0px" }
  );
  ["works", "contact"].forEach((id) => { const s = document.getElementById(id); if (s) spy.observe(s); });
}

/* ---------------------------------------------------------
   Hero gimmick: timecode เดินแบบกล้องวิดีโอ (25 fps)
   --------------------------------------------------------- */
(() => {
  const el = $("[data-timecode]");
  if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const pad = (n) => String(n).padStart(2, "0");
  const t0 = performance.now();
  let last = -1;
  const tick = (now) => {
    const frames = Math.floor((now - t0) / 40);          // 25 fps
    if (frames !== last) {
      last = frames;
      const f = frames % 25, s = Math.floor(frames / 25) % 60, m = Math.floor(frames / 1500) % 60, h = Math.floor(frames / 90000) % 24;
      el.textContent = `${pad(h)}:${pad(m)}:${pad(s)}:${pad(f)}`;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();

/* ---------------------------------------------------------
   Contact: "Let's make it move." — เฟรมนิ่ง → กด Play
   เลื่อนมาถึง = เล่น (คำพุ่งเข้าทีละคำ + timecode เดิน) · เลื่อนออก = หยุดเป็นเฟรมนิ่ง
   "move." ขยับตามเมาส์ พร้อมเงาตามหลัง
   --------------------------------------------------------- */
(() => {
  const title = $("#contactTitle");
  const hud = $("#contactHud");
  const move = title && $(".move", title);
  if (!title || !hud || !move || !("IntersectionObserver" in window)) return;

  document.documentElement.classList.add("has-io"); // เปิดสถานะ "เฟรมนิ่ง" ใน CSS เฉพาะเมื่อ JS ทำงานได้
  const state = $(".ch__state", hud);
  const tc = $("[data-timecode-contact]", hud);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pad = (n) => String(n).padStart(2, "0");

  let playing = false, t0 = 0, raf = 0, last = -1, target = 0, current = 0;

  const loop = (now) => {
    if (!playing) return;
    if (!reduce) {
      const frames = Math.floor((now - t0) / 40);              // 25 fps
      if (frames !== last) {
        last = frames;
        tc.textContent = `${pad(Math.floor(frames / 90000) % 24)}:${pad(Math.floor(frames / 1500) % 60)}:${pad(Math.floor(frames / 25) % 60)}:${pad(frames % 25)}`;
      }
      current += (target - current) * 0.1;                      // ไล่ตามเมาส์แบบนุ่มๆ
      move.style.setProperty("--mx", `${current.toFixed(1)}px`);
    }
    raf = requestAnimationFrame(loop);
  };

  const play = () => {
    if (playing) return;
    playing = true;
    title.classList.add("is-playing");
    hud.classList.add("is-on");
    state.textContent = "▶ PLAYING";
    t0 = performance.now();
    last = -1;
    raf = requestAnimationFrame(loop);
  };

  const stop = () => {
    if (!playing) return;
    playing = false;
    cancelAnimationFrame(raf);
    title.classList.remove("is-playing");
    hud.classList.remove("is-on");
    state.textContent = "❚❚ PAUSED";
    tc.textContent = "00:00:00:00";
    target = current = 0;
    move.style.setProperty("--mx", "0px");
  };

  new IntersectionObserver(
    (entries) => entries.forEach((e) => {
      if (e.intersectionRatio >= 0.5) play();
      else if (e.intersectionRatio === 0) stop();
    }),
    { threshold: [0, 0.5] }
  ).observe(title);

  window.addEventListener("pointermove", (e) => {
    if (!playing || e.pointerType === "touch") return;
    target = Math.max(-1, Math.min(1, (e.clientX / window.innerWidth - 0.5) * 2)) * 30;
  }, { passive: true });
})();

/* ---------------------------------------------------------
   Cursor shadow — เงาจางๆ ตามเมาส์
   เฉพาะอุปกรณ์ที่มีเมาส์ และไม่เปิดถ้าผู้ใช้ตั้งค่าลดการเคลื่อนไหว
   --------------------------------------------------------- */
(() => {
  const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!fine || reduce) return;

  const glow = document.createElement("div");
  glow.className = "cursor-fx cursor-fx--glow";
  glow.setAttribute("aria-hidden", "true");
  document.body.append(glow);

  let tx = 0, ty = 0;              // ตำแหน่งเมาส์จริง
  let gx = 0, gy = 0;              // ตำแหน่งเงา (ตามเมาส์แบบหน่วงนิดๆ)
  let raf = 0, shown = false;

  const tick = () => {
    gx += (tx - gx) * 0.1;  gy += (ty - gy) * 0.1;
    glow.style.transform = `translate3d(${gx}px, ${gy}px, 0)`;
    // หยุดวนเมื่อเงาตามทันเมาส์แล้ว (ประหยัดแบต)
    raf = (Math.abs(tx - gx) + Math.abs(ty - gy) > 0.4) ? requestAnimationFrame(tick) : 0;
  };

  window.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    tx = e.clientX; ty = e.clientY;
    if (!shown) {                  // ครั้งแรก: วางที่ตำแหน่งเมาส์ทันที ไม่ให้ไถมาจากมุมจอ
      gx = tx; gy = ty;
      shown = true;
      glow.classList.add("is-on");
    }
    if (!raf) raf = requestAnimationFrame(tick);
  }, { passive: true });

  document.documentElement.addEventListener("pointerleave", () => {
    shown = false;
    glow.classList.remove("is-on");
  });
})();

/* ---------------------------------------------------------
   Selected Works: เลื่อนมาถึง = เคอร์เซอร์ลากกรอบ selection คลุมคำ "Selected"
   เลื่อนออก = รีเซ็ต แล้วเล่นใหม่ตอนกลับมา
   --------------------------------------------------------- */
(() => {
  const title = $("#worksTitle");
  if (!title || !("IntersectionObserver" in window)) return;
  new IntersectionObserver(
    (entries) => entries.forEach((e) => {
      if (e.intersectionRatio >= 0.6) title.classList.add("is-in");
      else if (e.intersectionRatio === 0) title.classList.remove("is-in");
    }),
    { threshold: [0, 0.6] }
  ).observe(title);
})();

/* ---------------------------------------------------------
   Clients — "Worked with" (แบรนด์ที่เคยร่วมงานด้วย)
   --------------------------------------------------------- */
const FALLBACK_CLIENTS = [];   // ใส่ตรงนี้ได้ถ้าไม่ใช้ชีต เช่น { name: "Brand", logo: "images/clients/brand.svg", url: "https://..." }

const safeUrl = (value) => (/^https?:\/\//i.test(String(value || "").trim()) ? String(value).trim() : "");

/** แถวในชีต Clients → object แบรนด์ (ต้องมีคอลัมน์ name — แถวของชีตอื่นที่ Google ส่งมาแทนจะถูกข้ามเอง) */
function rowToClient(row) {
  const name = (row.name || "").trim();
  if (!name) return null;
  const status = (row.status || "").trim().toLowerCase();
  if (status && status !== "published") return null;
  return { name, logo: safeImagePath(row.logo), url: safeUrl(row.url) };
}

const clientsSection = $("#clients");
const clientsList = $("#clientsList");

function renderClients(list) {
  clientsList.replaceChildren();
  clientsSection.hidden = list.length === 0;
  list.forEach((c) => {
    const li = document.createElement("li");
    li.className = "clients__item";

    const inner = document.createElement(c.url ? "a" : "span");
    inner.className = "clients__brand";
    if (c.url) { inner.href = c.url; inner.target = "_blank"; inner.rel = "noopener noreferrer"; }
    inner.setAttribute("aria-label", c.name);

    const asText = () => {
      const t = document.createElement("span");
      t.className = "clients__name";
      t.textContent = c.name;
      inner.replaceChildren(t);
    };
    if (c.logo) {
      const img = document.createElement("img");
      img.src = c.logo; img.alt = ""; img.loading = "lazy"; img.decoding = "async"; img.draggable = false;
      img.addEventListener("error", asText, { once: true });   // โลโก้โหลดไม่ได้ → โชว์ชื่อแทน
      inner.append(img);
    } else {
      asText();
    }
    li.append(inner);
    clientsList.append(li);
  });
}

/* ---------------------------------------------------------
   Init
   --------------------------------------------------------- */
$("#year").textContent = new Date().getFullYear();
requestAnimationFrame(() => document.documentElement.classList.add("is-ready"));

// ระหว่างรอโหลดชีต: ซ่อนป้ายสถานะไว้ก่อน (ไม่ให้โชว์ "Available" ผิดๆ) แต่ไม่เกิน 1.5 วินาที
applyAvailability(FALLBACK_SETTINGS);
availabilityEl.classList.add("is-pending");
const pendingTimer = setTimeout(() => availabilityEl.classList.remove("is-pending"), 1500);

// ระหว่างรอโหลดผลงาน: แสดงข้อความโหลด
emptyMsg.textContent = "กำลังโหลดผลงาน…";
emptyMsg.hidden = false;
grid.setAttribute("aria-busy", "true");

// โหลดสองชีตพร้อมกัน — ชีตใดล้มเหลวจะใช้ข้อมูลสำรองของชีตนั้นเท่านั้น
fetchSheet("Settings")
  .then(parseSettings)
  .catch((err) => { console.warn("[Settings] ใช้ข้อมูลสำรอง:", err.message); return FALLBACK_SETTINGS; })
  .then((settings) => { clearTimeout(pendingTimer); applyAvailability(settings); });

fetchSheet("Clients")
  .then((rows) => rows.map(rowToClient).filter(Boolean))
  .catch(() => FALLBACK_CLIENTS)          // ไม่มีแท็บ/โหลดไม่ได้ → ใช้ค่าสำรอง (ว่าง = ซ่อนส่วนนี้)
  .then(renderClients);

fetchSheet("Projects")
  .then((rows) => rows.map(rowToProject).filter(Boolean))
  .catch((err) => { console.warn("[Projects] ใช้ข้อมูลสำรอง:", err.message); return FALLBACK_PROJECTS; })
  .then((list) => {
    PROJECTS = shuffle(list);   // สุ่มลำดับผลงานทุกครั้งที่โหลดหน้า
    worksReady = true;
    grid.removeAttribute("aria-busy");
    buildFilters();
    renderWorks(activeFilter);
  });
