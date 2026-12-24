/* Copyright (C) 2026 shizukaprotect
 * SPDX-License-Identifier: GPL-3.0-only */
"use strict";

const $ = (id) => document.getElementById(id);
const AUDIO = [["mp3-320", "MP3", "320 kbps"], ["mp3-192", "MP3", "192 kbps"], ["m4a", "M4A", "küçük"]];
const AUDIO_NAMES = { "mp3-320": "MP3 320", "mp3-192": "MP3 192", m4a: "M4A" };
const ACTIVE = ["queued", "running", "processing"];
let state = { jobs: [], settings: {} };
let timer = 0;

// ---------- görünüm ve sayfalar ----------
function storage(value) {
  try {
    if (value === undefined) return localStorage.getItem("mediashizu-theme");
    localStorage.setItem("mediashizu-theme", value);
  } catch { /* gizli pencerede saklanamayabilir */ }
  return null;
}
const systemDark = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const choice = storage() || "dark";
  document.documentElement.dataset.theme = choice === "auto" ? (systemDark.matches ? "dark" : "light") : choice;
  document.querySelector(`[name=theme][value="${choice}"]`).checked = true;
}
systemDark.addEventListener("change", applyTheme);
$("theme").addEventListener("change", (event) => { storage(event.target.value); applyTheme(); });
applyTheme();

function showPage() {
  const local = ["takip", "telefon", "ayarlar"];
  let name = location.hash.slice(1);
  if (!["indir", "liste", "shizu", ...local].includes(name) || (state.remote && local.includes(name))) name = "indir";
  document.querySelectorAll(".page").forEach((page) => { page.hidden = page.id !== name; });
  document.querySelectorAll(".bar nav a").forEach((link) => {
    if (link.hash === "#" + name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  document.body.dataset.page = name;
  closeMenu();
  if (name === "takip" || name === "telefon") document.querySelector('.bar nav a[href="#ayarlar"]').setAttribute("aria-current", "page");
  if (name === "ayarlar" && $("save-bar").hidden) fillSettings(); // kaydedilmemiş değişiklik kaybolmasın
  if (name === "liste") render();
  if (name === "indir" && matchMedia("(pointer: fine)").matches) $("url").focus({ preventScroll: true });
  scrollTo(0, 0);
}
addEventListener("hashchange", () => {
  // Geri tuşu sayfayı değiştirdiyse üstte açık pencere kalmaz.
  document.querySelectorAll("dialog[open]:not(#login)").forEach((dialog) => dialog.close());
  showPage();
});
/** Android'in geri tuşu: önce menüyü veya en üstteki pencereyi kapatır. Kapattıysa true döner. */
function closeTop() {
  if (menuButton) { closeMenu(true); return true; }
  const top = [...document.querySelectorAll("dialog[open]:not(#login)")].sort((a, b) => (a.id === "ask") - (b.id === "ask")).pop();
  if (!top) return false;
  if (top.id === "player") leavePlayer();
  else top.close();
  return true;
}

/** Metinler her zaman textContent ile yazılır; dış sitelerden gelen başlıklar HTML olarak çalışmaz. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((child) => child !== null && child !== ""));
  return node;
}

async function api(path, body) {
  let response;
  try {
    response = await fetch("/api/" + path, body === undefined ? {} : {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-MediaShizu": "1" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("MediaShizu'ya ulaşılamıyor. Programın açık olduğundan emin ol.");
  }
  const data = await response.json();
  if (response.status === 401 && data.local) showMessage(data.error);
  else if (response.status === 401 && !$("login").open) {
    $("login-form").reset();
    $("login-error").hidden = !state.remote; // daha önce bağlıysa bağlantı kapatılmıştır
    $("login-error").textContent = state.remote ? "Bağlantı kapatıldı. Yeni kodu gir." : "";
    $("login").showModal();
  }
  if (!response.ok) throw new Error(data.error || "Bir hata oluştu.");
  return data;
}

function showMessage(text = "") {
  $("message").textContent = text;
  $("message").hidden = !text;
}

const attempt = (task) => async (...args) => {
  try {
    await task(...args);
  } catch (error) {
    if ($("indir").hidden) { if (task !== refreshState) toast("Olmadı", error.message); }
    else showMessage(error.message);
  }
};

function bytes(value) {
  if (!value) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const power = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  const number = value / 1024 ** power;
  return number.toLocaleString("tr", { maximumFractionDigits: number < 10 && power > 1 ? 1 : 0 }) + " " + units[power];
}

function clock(seconds) {
  if (!seconds) return "";
  const total = Math.round(seconds);
  const parts = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  if (!parts[0]) parts.shift();
  return parts.map((part, index) => (index ? String(part).padStart(2, "0") : part)).join(":");
}

/** "1:05", "65" veya "1:02:03" yazımını saniyeye çevirir. */
function seconds(text) {
  const value = text.trim();
  if (!value) return null;
  if (!/^\d+(:[0-5]?\d){0,2}$/.test(value)) throw new Error("Süreyi 1:05 gibi yaz.");
  return value.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

function toast(title, text) {
  const node = el("div", { className: "toast" }, el("b", { textContent: title }), text);
  $("toasts").append(node);
  while ($("toasts").children.length > 2) $("toasts").firstChild.remove();
  setTimeout(() => node.remove(), 5000);
}

/** Seçenekli pencere; seçilen değeri, vazgeçilirse null döndürür. */
function ask(title, text, options, detail = "") {
  return new Promise((resolve) => {
    let answer = null;
    $("ask-title").textContent = title;
    $("ask-text").textContent = text;
    $("ask-detail").textContent = detail;
    $("ask-detail").hidden = !detail;
    $("ask-actions").replaceChildren(...[...options, ["", options.length && !detail ? "Vazgeç" : "Kapat", "ghost"]].map(([value, label, look]) =>
      el("button", { className: look, textContent: label, onclick: () => { answer = value || null; $("ask").close(); } })));
    $("ask").onclose = () => resolve(answer);
    $("ask").showModal();
  });
}

$("licences").onclick = async ({ target }) => {
  if (!target.value) return;
  const text = await (await fetch("/lisans/" + target.value)).text();
  $("ask-detail").classList.add("long");
  await ask(target.textContent, "MediaShizu'nun kaynak kodu GPL-3.0 ile açıktır.", [], text);
  $("ask-detail").classList.remove("long");
};

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Kopyalandı", "Yapıştırarak paylaşabilirsin.");
  } catch {
    toast("Kopyalanamadı", "Yazıyı elle seçip kopyala.");
  }
}

function remember(name, value) {
  try {
    if (value === undefined) return localStorage.getItem("mediashizu-" + name);
    localStorage.setItem("mediashizu-" + name, value);
  } catch { /* saklama kapalı */ }
  return null;
}

function cover(url) {
  const image = el("img", { className: "cover", alt: "", loading: "lazy", referrerPolicy: "no-referrer" });
  image.src = /^https:/.test(url || "") ? url : "/icon.png";
  if (image.src.endsWith("/icon.png")) image.style.objectFit = "contain";
  image.onerror = () => { image.onerror = null; image.src = "/icon.png"; image.style.objectFit = "contain"; };
  return image;
}

// ---------- bulunan içerik ----------
function choiceGroup(title, options, checked) {
  return el("fieldset", {}, el("legend", { textContent: title }),
    el("div", { className: "choices" }, ...options.map(([value, name, note]) =>
      el("label", {},
        el("input", { type: "radio", name: "choice", value: String(value), checked: String(value) === String(checked) }),
        name, note ? el("small", { textContent: note }) : ""))));
}

function showResult(data) {
  const box = $("result");
  const isList = data.kind === "list";
  const hasVideo = isList || data.has_video;
  const levels = data.video.map((level) => [level, level + "p", isList ? "en fazla" : bytes(data.sizes[level])]);
  const video = [["best", "En iyi", ""], ...levels];
  // Son seçilen kalite; bu videoda yoksa ona en yakın alt kalite seçilir.
  const last = remember("choice");
  let preferred = !hasVideo ? "mp3-320" : data.video.includes(1080) ? 1080 : "best";
  if (AUDIO_NAMES[last] || (last === "best" && hasVideo)) preferred = last;
  else if (Number(last) && hasVideo) preferred = data.video.find((level) => level <= Number(last)) ?? "best";
  const checks = [];

  const facts = isList
    ? [data.author, data.items.length + " öğe", data.limited ? "ilk bölümü gösteriliyor" : ""]
    : [data.author, clock(data.duration)];
  const about = el("div", {},
    el("h3", { textContent: data.title }),
    el("p", { className: "meta", textContent: facts.filter(Boolean).join(", ") }));
  if (data.has_list) {
    about.append(el("button", { className: "link", textContent: "Listenin tamamını getir", onclick: () => analyze(true) }));
  }
  box.replaceChildren(el("div", { className: "media" }, isList ? "" : cover(data.thumb), about));

  const start = el("button", { className: "primary", textContent: "İndir" });
  if (isList) {
    const refresh = () => {
      const count = checks.filter((check) => check.checked).length;
      start.textContent = count + " öğeyi indir";
      start.disabled = !count;
      all.checked = count === checks.length;
    };
    const all = el("input", { type: "checkbox", checked: true, onchange: () => {
      checks.forEach((check) => { check.checked = all.checked; });
      refresh();
    } });
    const rows = data.items.map((item) => {
      const check = el("input", { type: "checkbox", checked: true, onchange: refresh });
      checks.push(check);
      return el("li", {}, el("label", {}, check, el("span", { textContent: item.title }), el("small", { textContent: clock(item.duration) })));
    });
    box.append(el("ul", { className: "items" }, el("li", {}, el("label", {}, all, el("span", { textContent: "Tümünü seç" }))), ...rows));
    refresh();
  }
  if (hasVideo) box.append(choiceGroup("Video", video, preferred));
  box.append(choiceGroup("Yalnızca ses", AUDIO, preferred));

  const extra = {};
  if (!isList && (data.duration || data.subtitles.length)) {
    const field = (label, input) => el("label", {}, el("span", { className: "tag", textContent: label }), input);
    const fields = [];
    if (data.duration) {
      extra.start = el("input", { type: "text", placeholder: "0:00" });
      extra.end = el("input", { type: "text", placeholder: clock(data.duration) });
      fields.push(field("Kesit başlangıcı", extra.start), field("Kesit bitişi", extra.end));
    }
    if (hasVideo && data.subtitles.length) {
      const names = new Intl.DisplayNames(["tr"], { type: "language", fallback: "code" });
      const label = (code) => { try { return names.of(code); } catch { return code; } };
      extra.subtitle = el("select", {}, el("option", { value: "", textContent: "Ekleme" }),
        ...data.subtitles.map((code) => el("option", { value: code, textContent: label(code) })));
      fields.push(field("Altyazı", extra.subtitle));
    }
    box.append(el("details", { className: "extras" }, el("summary", { textContent: "Kesit ve altyazı" }), el("div", {}, ...fields)));
  }

  start.onclick = attempt(async () => {
    const items = isList ? data.items.filter((_, index) => checks[index].checked) : [data];
    start.disabled = true;
    try {
      const choice = box.querySelector("[name=choice]:checked").value;
      const request = {
        choice,
        group: isList && data.named !== false ? data.title : null,
        start: extra.start ? seconds(extra.start.value) : null,
        end: extra.end ? seconds(extra.end.value) : null,
        subtitle: extra.subtitle && !AUDIO_NAMES[choice] ? extra.subtitle.value || null : null,
        items: items.map(({ url, item, title, thumb }) => ({ url, item, title, thumb })),
      };
      remember("choice", choice);
      renderQuick();
      const { added, repeated } = await api("add", request);
      if (repeated && !added) {
        const again = await ask("Bu zaten listende", "Aynı içerik aynı kaliteyle indirilmiş veya sırada.", [["yes", "Yeniden indir", "primary"]]);
        if (!again) return;
        const second = await api("add", { ...request, force: true });
        if (!second.added) toast("Zaten sırada", "Süren indirme bitmeden yeniden eklenemez.");
      } else if (repeated) {
        toast(`${repeated} öğe atlandı`, "Daha önce indirilmiş veya sırada.");
      }
      box.hidden = true;
      $("url").value = "";
      showMessage();
      await refreshState();
      location.hash = "liste";
    } finally {
      start.disabled = false;
    }
  });
  box.append(start);
  if (isList && data.named !== false && !state.remote) {
    const follow = el("button", { className: "outline follow-row", textContent: "Yenileri takip et" });
    follow.onclick = attempt(async () => {
      follow.disabled = true;
      try {
        await api("follow", { url: data.url, choice: box.querySelector("[name=choice]:checked").value });
        toast("Takibe alındı", "Bundan sonra eklenenler kendiliğinden inecek.");
        await refreshState();
        location.hash = "takip";
      } finally {
        follow.disabled = false;
      }
    });
    box.append(follow);
  }
  box.hidden = false;
}

/** Liste veya kanal adresleri tek dokunuşla inmez; önce içindekiler gösterilir. */
function looksLikeList(link) {
  try {
    const { searchParams, pathname } = new URL(link);
    if (searchParams.has("v")) return false;
    return searchParams.has("list") || /\/(playlists?|sets|channel|album)\/?|^\/(c|user)\/|^\/@[^/]+(\/(videos|shorts|streams|playlists))?\/?$/.test(pathname);
  } catch {
    return true;
  }
}

/** Birden çok bağlantı varsa tek tek çözümlemeden toplu seçim gösterir. */
function takeLinks(text) {
  const links = [...new Set(text.match(/https?:\/\/\S+/g) || [])].slice(0, 300);
  if (!links.length) return false;
  showMessage();
  if (links.length === 1 && $("quick").checked && !looksLikeList(links[0])) {
    $("url").value = "";
    $("result").hidden = true;
    quickAdd(links[0]);
  } else if (links.length === 1) {
    $("url").value = links[0];
    analyze();
  } else {
    $("url").value = "";
    showResult({
      kind: "list", named: false, title: "Toplu indirme", author: "", video: [1080, 720, 480, 360],
      items: links.map((url) => ({ url, title: url, thumb: "" })),
    });
  }
  return true;
}

// ---------- tek dokunuşla indirme ----------
const quickChoice = () => remember("choice") || "1080";
const choiceName = (choice) => AUDIO_NAMES[choice] || (choice === "best" ? "en iyi kalite" : choice + "p");
function renderQuick() {
  $("hint").textContent = $("quick").checked
    ? `Bağlantıyı yapıştırman yeter, ${choiceName(quickChoice())} iner.`
    : "Açarsan kalite sormadan, son seçtiğin kaliteyle iner.";
}
$("quick").checked = remember("quick") === "1";
$("quick").onchange = () => { remember("quick", $("quick").checked ? "1" : "0"); renderQuick(); };
renderQuick();
async function quickAdd(url) {
  try {
    const { added } = await api("add", { items: [{ url, title: url, thumb: "" }], choice: quickChoice() });
    toast(added ? "İndirme başladı" : "Bu zaten listende", choiceName(quickChoice()));
    await refreshState();
  } catch (error) {
    showMessage(error.message);
  }
}

async function analyze(wholeList = false) {
  const button = $("analyze");
  if (button.disabled) return;
  showMessage();
  $("result").hidden = true;
  button.disabled = true;
  button.textContent = "Aranıyor…";
  const started = Date.now();
  const tell = () => {
    const past = Math.round((Date.now() - started) / 1000);
    $("waiting-text").textContent = past < 4 ? "Shizu bağlantıya bakıyor…" : `Site yanıtı bekleniyor… ${past} sn`;
  };
  tell();
  $("waiting").hidden = false;
  const counter = setInterval(tell, 1000);
  try {
    showResult(await api("analyze", { url: $("url").value, whole_list: wholeList }));
  } catch (error) {
    showMessage(error.message);
  } finally {
    clearInterval(counter);
    $("waiting").hidden = true;
    button.disabled = false;
    button.textContent = "Getir";
    if (document.activeElement === document.body) button.focus({ preventScroll: true });
    if (!$("result").hidden && matchMedia("(pointer: coarse)").matches) $("result").scrollIntoView({ block: "start", behavior: "smooth" });
  }
}

// ---------- kuyruk ----------
function describe(job) {
  const quality = job.label || AUDIO_NAMES[job.choice] || (job.choice === "best" ? "En iyi" : job.choice + "p");
  const text = {
    queued: { wifi: "Wi-Fi bekleniyor", hours: job.now ? "Sırada" : "Saati bekleniyor" }[state.waiting] || "Sırada",
    running: job.tool ? "%" + Math.floor(job.percent) + " Hazırlanıyor" : job.note ? job.note : job.percent ? "%" + Math.floor(job.percent) : "Hazırlanıyor",
    processing: "Dosya hazırlanıyor",
    done: job.missing ? "Dosya silinmiş veya taşınmış" : "Tamamlandı",
    paused: job.percent ? "%" + Math.floor(job.percent) + " Duraklatıldı" : "Duraklatıldı",
    error: job.error,
  }[job.status];
  if (job.stopping) return "Duraklatılıyor";
  const clip = job.clip ? `${clock(job.clip[0]) || "0:00"}-${clock(job.clip[1]) || "son"}` : "";
  const details = job.status === "running" && !job.note && !job.tool
    ? [job.speed ? bytes(job.speed) + "/sn" : "", job.eta ? clock(job.eta) + " kaldı" : ""]
    : [job.status === "done" ? bytes(job.size) : "", job.files?.length > 1 ? job.files.length + " parça" : ""];
  return [text, quality, clip, ...details].filter(Boolean).join(" · ");
}

function symbol(name) {
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.append(document.createElementNS("http://www.w3.org/2000/svg", "use"));
  icon.firstChild.setAttribute("href", "#" + name);
  return icon;
}

function jobRow(job) {
  const row = el("li", { className: "job" });
  row.dataset.id = job.id;
  const icon = symbol("i-play");
  row.append(el("button", { className: "play", onclick: () => play(job), "aria-label": "Oynat: " + job.title }, cover(job.thumb), icon),
    el("div", { className: "job-main" },
      el("p", { className: "job-title", textContent: job.title, title: job.title }),
      el("progress", { max: 100, "aria-label": job.title }),
      el("p", { className: "job-info" })),
    el("div", { className: "job-actions" }));
  return row;
}

function saveLink(job) {
  if (job.files?.length > 1) {
    return el("button", { className: "ghost", textContent: "Kaydet", onclick: async () => {
      const number = await ask("Hangi parça?", job.title, job.files.map((_, index) => [String(index + 1), `${index + 1}. parça`, "outline"]));
      if (number) location.href = `/api/file?id=${job.id}&n=${number - 1}`;
    } });
  }
  return el("a", { className: "save", href: "/api/file?id=" + job.id, download: "", textContent: "Kaydet" });
}

// ---------- satır menüsü ----------
let menuButton = null;
function closeMenu(focus = false) {
  if (!menuButton) return;
  const button = menuButton;
  menuButton = null;
  $("menu").hidden = true;
  button.setAttribute("aria-expanded", "false");
  if (focus) button.focus({ preventScroll: true });
}
/** Menü sayfanın üstünde durur; satır kendi taşan kısmını kestiği için içine konamaz. */
function openMenu(button, title, items) {
  const menu = $("menu"), place = button.getBoundingClientRect();
  menuButton = button;
  menu.setAttribute("aria-label", "Diğer işlemler: " + title);
  menu.replaceChildren(...items);
  menu.hidden = false;
  button.setAttribute("aria-expanded", "true");
  const nav = document.querySelector(".bar nav"), floor = getComputedStyle(nav).position === "fixed" ? nav.getBoundingClientRect().top : innerHeight;
  const below = place.bottom + 4, fits = below + menu.offsetHeight < floor - 8;
  menu.style.top = Math.max(8, fits ? below : place.top - menu.offsetHeight - 4) + "px";
  menu.style.left = Math.max(8, place.right - menu.offsetWidth) + "px";
  items[0].focus({ preventScroll: true });
}
function moreButton(job, items) {
  const button = el("button", { className: "ghost more", "aria-label": "Diğer işlemler: " + job.title, "aria-haspopup": "menu", "aria-expanded": "false", onclick: () => {
    if (menuButton === button) closeMenu(true);
    else { closeMenu(); openMenu(button, job.title, items); }
  } }, symbol("i-more"));
  for (const item of items) {
    item.setAttribute("role", "menuitem");
    item.tabIndex = -1;
    item.addEventListener("click", () => closeMenu(true), true); // açılan pencere kapanınca odak düğmeye döner
  }
  return button;
}
$("menu").onkeydown = (event) => {
  const items = [...$("menu").children], at = items.indexOf(document.activeElement);
  const next = { ArrowDown: at + 1, ArrowUp: at - 1 + items.length, Home: 0, End: items.length - 1 }[event.key];
  if (next !== undefined) { event.preventDefault(); items[next % items.length].focus(); }
  else if (event.key === "Escape" || event.key === "Tab") { event.preventDefault(); closeMenu(true); }
};
addEventListener("pointerdown", (event) => { if (!$("menu").contains(event.target) && !menuButton?.contains(event.target)) closeMenu(); });
addEventListener("scroll", () => closeMenu(), { passive: true });
addEventListener("resize", () => closeMenu());

// ---------- paylaşma ----------
const canShare = Boolean(window.MediaShizuApp?.shareFiles || (navigator.canShare && isSecureContext && navigator.canShare({ files: [new File(["x"], "x.mp4", { type: "video/mp4" })] })));
async function share(job) {
  const count = job.files?.length || 1;
  if (window.MediaShizuApp) return MediaShizuApp.shareFiles(JSON.stringify(job.files || [job.path]));
  if (job.size > 200e6) return toast("Dosya çok büyük", "Buradan paylaşılamaz. Göster ile klasörünü aç.");
  const files = [];
  for (let number = 0; number < count; number++) {
    const response = await fetch(`/api/media?id=${job.id}&n=${number}`);
    if (!response.ok) throw new Error("Dosya okunamadı.");
    const blob = await response.blob();
    files.push(new File([blob], (job.files?.[number] || job.path).split(/[\\/]/).pop(), { type: blob.type }));
  }
  try {
    await navigator.share({ files });
  } catch (error) {
    if (error.name !== "AbortError") toast("Paylaşılamadı", "Göster ile klasörünü açıp elle paylaş.");
  }
}

// ---------- atölye ----------
const TOOLS = [
  ["status", "Durum videosu", "Uzun videoyu parçalara böler", [30, 60, 90], (n) => n + " sn", 60, "video"],
  ["ringtone", "Zil sesi", "Sevdiğin yerden keser", [15, 30, 40], (n) => n + " sn", 30, "audio"],
  ["gif", "GIF", "Hareketli resim yapar", [3, 5, 8], (n) => n + " sn", 5, "video"],
  ["small", "Küçült", "Gönderilecek boyuta indirir", [8, 16, 25, 50], (n) => n + " MB", 16, "video"],
  ["audio", "MP3 yap", "Yalnızca sesini alır", [0], () => "", 0, "video"],
  ["effect", "Efektli ses", "Yavaş, hızlı, 8D veya baslı MP3", [1, 2, 3, 4], (n) => ["", "Yavaş", "Hızlı", "8D", "Bas"][n], 1, "audio"],
];
let studioJob = null;
function openStudio(job) {
  studioJob = job;
  const sound = Boolean(AUDIO_NAMES[job.choice]);
  const tools = TOOLS.filter((tool) => !sound || tool[6] === "audio");
  $("studio-title").textContent = job.title;
  $("studio-error").hidden = true;
  $("studio-video").poster = sound && /^https:/.test(job.thumb) ? job.thumb : "";
  $("studio-video").src = "/api/media?id=" + job.id;
  $("tiles").replaceChildren(...tools.map(([value, name, note], index) =>
    el("label", {}, el("input", { type: "radio", name: "tool", value, checked: !index }), name, el("small", { textContent: note }))));
  renderStudio();
  $("studio").showModal();
}
function renderStudio() {
  const [tool, name, , values, label, preset] = TOOLS.find(([value]) => value === document.querySelector("[name=tool]:checked").value);
  const options = [];
  if (values.length > 1) {
    options.push(el("div", { className: "segment", role: "radiogroup", "aria-label": name }, ...values.map((value) =>
      el("label", {}, el("input", { type: "radio", name: "tool-value", value: String(value), checked: value === preset }), label(value)))));
  }
  if (tool === "status") options.push(el("p", { className: "note", textContent: "Her parça en çok bu kadar sürer." }));
  if (tool === "small") options.push(el("p", { className: "note", textContent: "Dosya en çok bu boyutta olur." }));
  if (tool === "ringtone" || tool === "gif") options.push(el("p", { className: "note", textContent: "Kaydı istediğin yere getir, oradan başlar." }));
  $("studio-options").replaceChildren(...options);
  $("studio-go").textContent = tool === "small" ? "Küçült" : tool === "audio" ? "MP3 yap" : name + " yap";
}
$("tiles").addEventListener("change", renderStudio);
$("studio-close").onclick = () => $("studio").close();
$("studio").addEventListener("close", () => { $("studio-video").removeAttribute("src"); $("studio-video").load(); });
$("studio-go").onclick = async () => {
  const tool = document.querySelector("[name=tool]:checked").value;
  const start = tool === "ringtone" || tool === "gif" ? $("studio-video").currentTime : 0;
  $("studio-error").hidden = true;
  try {
    await api("make", { id: studioJob.id, tool, start, value: Number(document.querySelector("[name=tool-value]:checked")?.value || 0) });
    $("studio").close();
    location.hash = "liste";
    await refreshState();
  } catch (error) {
    $("studio-error").textContent = error.message;
    $("studio-error").hidden = false;
  }
};

// ---------- oynatıcı ----------
const player = { job: null, effect: 0, part: 0, favorites: false, played: [], heard: 0, at: 0 };
const playable = () => state.jobs.filter((job) => job.status === "done" && !job.missing && (!player.favorites || job.fav || job.id === player.job?.id));
function places() {
  try { return JSON.parse(remember("places")) || {}; } catch { return {}; }
}
/** Uzun kayıtlarda kalınan yeri saklar; sona yaklaşınca unutur. */
function savePlace() {
  const video = $("video");
  if (!player.job || player.part || !(video.duration > 300)) return;
  const saved = places();
  delete saved[player.job.id];
  if (video.currentTime > 20 && video.currentTime < video.duration - 20) saved[player.job.id] = Math.floor(video.currentTime);
  remember("places", JSON.stringify(Object.fromEntries(Object.entries(saved).slice(-100))));
}
function neighbour(step) {
  if (player.job?.guest) return null;
  const jobs = playable();
  if ($("order").value === "mix" && jobs.length > 1) {
    if (step < 0) return jobs.find((job) => job.id === player.played.at(-2)) || null;
    const fresh = jobs.filter((job) => !player.played.includes(job.id)), rest = fresh.length ? fresh : jobs.filter((job) => job.id !== player.job?.id);
    return rest[Math.floor(Math.random() * rest.length)];
  }
  const index = jobs.findIndex((job) => job.id === player.job?.id);
  return index < 0 ? null : jobs[index + step] || null;
}
/** Uygulamayla gelen, tamamen bilgisayarda üretilmiş ritim; indirme kaydı değildir. */
const RHYTHM = { id: "ritim", title: "Shizu'nun ritmi", choice: "mp3-192", status: "done", thumb: "", guest: true, rhythm: true, file: "/shizu-ritmi.mp3" };
function play(job, dancing = false, part = 0) {
  job = state.jobs.find((fresh) => fresh.id === job.id) || job; // satır eski kaydı tutuyor olabilir
  savePlace();
  reportListening();
  dance.cancel();
  if (!$("player").open) {
    player.favorites = Boolean(job.fav) && document.querySelector("[name=filter]:checked").value === "fav" && location.hash === "#liste";
    player.played = [];
  }
  if (player.played.at(-2) === job.id) player.played.pop(); // geri gidildi
  else if (player.played.at(-1) !== job.id) player.played.push(job.id);
  if (player.played.length > playable().length) player.played.splice(0, player.played.length - 1);
  player.job = job;
  const video = $("video");
  player.part = part;
  const parts = job.files?.length || 1;
  $("player-title").textContent = job.title + (parts > 1 ? ` (${part + 1}/${parts})` : "");
  $("player-error").hidden = true;
  video.hidden = false;
  video.poster = AUDIO_NAMES[job.choice] && /^https:/.test(job.thumb) ? job.thumb : "";
  player.dancing = dancing || Boolean(job.guest);
  video.src = job.file || "/api/media?id=" + job.id + (part ? "&n=" + part : "");
  video.loop = Boolean(job.guest);
  $("previous").disabled = part === 0 && !neighbour(-1);
  $("next").disabled = part === parts - 1 && !neighbour(1);
  if (!$("player").open) $("player").showModal();
  if ("mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: job.title, artist: "MediaShizu", artwork: [{ src: "/icon-512.png", sizes: "512x512" }] });
  const music = (player.dancing || Boolean(AUDIO_NAMES[job.choice])) && stage.open();
  if (!music) $("stage").hidden = true;
  $("player").classList.toggle("music", music);
  $("player").classList.toggle("sound", !music && Boolean(AUDIO_NAMES[job.choice]) && !video.poster);
  $("moves-label").hidden = !music;
  $("dance-row").hidden = !music;
  $("song-row").hidden = !music;
  $("dance").hidden = $("dance-note").hidden = $("film-label").hidden = !dance.possible();
  $("best-part").hidden = Boolean(job.rhythm);
  $("effect-row").hidden = !player.effect || Boolean(job.guest);
  $("effect-note").textContent = "";
  showOptions();
  if (music || player.effect) sound.wire();
  video.play().catch(() => { /* otomatik oynatma kapalı olabilir */ });
}
/** Kapalıyken de hangi seçeneklerin açık olduğu düğmede görünür. */
function showOptions() {
  const chosen = (id) => $(id).selectedOptions[0].textContent;
  const active = [
    player.effect ? document.querySelector("[name=effect]:checked").parentNode.textContent : "",
    $("moves-label").hidden || $("moves").value === "crazy" ? "" : chosen("moves"),
    $("rate").value === "1" ? "" : chosen("rate"),
    { mix: "Karışık", one: "Tekrar" }[$("order").value],
    $("sleep").value === "0" ? "" : "Uyku",
  ].filter(Boolean);
  $("options-hint").textContent = active.length ? " · " + active.join(", ") : "";
}
$("player-options").addEventListener("change", showOptions);
function step(direction) {
  const part = player.part + direction;
  if (part >= 0 && part < (player.job?.files?.length || 1)) return play(player.job, false, part);
  const job = neighbour(direction);
  if (job) play(job);
}
$("previous").onclick = () => step(-1);
$("next").onclick = () => step(1);
if ("mediaSession" in navigator) {
  navigator.mediaSession.setActionHandler("previoustrack", () => step(-1));
  navigator.mediaSession.setActionHandler("nexttrack", () => step(1));
}
function applyRate() {
  const video = $("video"), pitch = { 1: .85, 2: 1.25 }[player.effect] || 1;
  video.preservesPitch = video.webkitPreservesPitch = pitch === 1; // yavaş ve hızlı efektte ses tonu da değişir
  video.playbackRate = video.defaultPlaybackRate = Number($("rate").value) * pitch;
}
$("rate").onchange = applyRate;
$("order").onchange = () => {
  player.played = player.job ? [player.job.id] : [];
  $("previous").disabled = !neighbour(-1);
  $("next").disabled = !neighbour(1);
};
/** Dinlenen süreyi yıl özeti için bu cihazdaki motora bildirir. */
function reportListening() {
  const seconds = Math.min(60, player.heard);
  if (player.job && !player.job.guest && seconds >= 3) api("listened", { id: player.job.id, seconds }).catch(() => { /* kayıt listeden silinmiş olabilir */ });
  player.heard = 0;
}
$("video").addEventListener("timeupdate", () => {
  const now = performance.now(), gap = (now - player.at) / 1000;
  player.at = now;
  if (!$("video").paused && gap < 5) player.heard += gap;
  if (player.heard > 30) reportListening();
});
$("video").onloadedmetadata = () => {
  applyRate();
  const place = player.part ? 0 : places()[player.job?.id];
  if (place && place < $("video").duration - 20) $("video").currentTime = place;
};
$("video").onpause = savePlace;
$("video").onended = () => {
  if ($("sleep").value === "end") return goodNight();
  if ($("order").value === "one") { $("video").currentTime = 0; return $("video").play(); }
  step(1);
};
$("video").onerror = () => {
  if (!$("video").getAttribute("src")) return;
  $("video").hidden = true;
  $("player-error").hidden = false;
};

/** Oynatıcı sesini efektlerden ve Shizu'nun dinlediği ölçerden geçirir. */
const sound = {
  nodes: null, level: 0, usual: 0,
  async wire() {
    audio ||= new AudioContext();
    if (audio.state !== "running") await audio.resume();
    if (this.nodes) return this.apply();
    // Ses motoru çalışmıyorken bağlanırsa kayıt sessiz kalır.
    if (audio.state !== "running") return;
    const make = (kind, values = {}) => {
      const node = audio["create" + kind]();
      for (const [name, value] of Object.entries(values)) node[name].value = value;
      return node;
    };
    const source = audio.createMediaElementSource($("video"));
    const bass = make("BiquadFilter", { frequency: 95, gain: 0 }), pan = make("StereoPanner"), wet = make("Gain", { gain: 0 });
    const turn = make("Oscillator", { frequency: .1 }), width = make("Gain", { gain: 0 }), out = make("Gain"), tap = make("Gain"), meter = make("Analyser");
    const limit = make("DynamicsCompressor", { threshold: -3, ratio: 12, knee: 3, attack: .003, release: .2 });
    const room = audio.createConvolver(), echo = audio.createBuffer(2, audio.sampleRate * 2.2, audio.sampleRate);
    for (const channel of [0, 1]) {
      const data = echo.getChannelData(channel);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3.2;
    }
    room.buffer = echo;
    bass.type = "lowshelf";
    meter.fftSize = 1024;
    meter.smoothingTimeConstant = .4;
    source.connect(bass).connect(pan).connect(out);
    pan.connect(room).connect(wet).connect(out);
    turn.connect(width).connect(pan.pan);
    turn.start();
    tap.connect(audio.destination);
    out.connect(tap);
    source.connect(meter);
    this.nodes = { bass, width, wet, out, tap, limit, meter, bins: new Uint8Array(meter.frequencyBinCount) };
    this.apply();
  },
  apply() {
    if (!this.nodes) return;
    const { bass, width, wet, out, tap, limit } = this.nodes, now = audio.currentTime, effect = player.effect;
    bass.gain.setTargetAtTime(effect === 4 ? 9 : 0, now, .05);
    width.gain.setTargetAtTime(effect === 3 ? .9 : 0, now, .05);
    wet.gain.setTargetAtTime({ 1: .3, 3: .1 }[effect] || 0, now, .05);
    out.gain.setTargetAtTime(effect ? .8 : 1, now, .05);
    out.disconnect();
    // Normal dinlemede sese dokunulmaz, sınırlayıcı yalnızca efektle devreye girer.
    if (effect) out.connect(limit).connect(tap);
    else out.connect(tap);
  },
  /** Vuruş yakalanınca true döner. */
  beat() {
    if (!this.nodes) return false;
    const { meter, bins } = this.nodes;
    meter.getByteFrequencyData(bins);
    const level = (bins[1] + bins[2] + bins[3]) / 3, rising = level > this.level;
    this.usual += (level - this.usual) * .06;
    this.level = level;
    return rising && level > 70 && level > this.usual * 1.08;
  },
};
$("moves").value = ["calm", "seal"].includes(remember("moves")) ? remember("moves") : "crazy";
$("moves").onchange = () => remember("moves", $("moves").value);
$("effects").onchange = async () => {
  player.effect = Number(document.querySelector("[name=effect]:checked").value);
  $("effect-row").hidden = !player.effect || Boolean(player.job?.guest);
  $("effect-note").textContent = "";
  applyRate();
  await sound.wire();
};
$("save-effect").onclick = async () => {
  try {
    await api("make", { id: player.job.id, tool: "effect", start: 0, value: player.effect });
    $("effect-note").textContent = "Hazırlanıyor, listede görünecek.";
    await refreshState();
  } catch (error) {
    $("effect-note").textContent = error.message;
  }
};

/** Uyku zamanlayıcısı: süre dolmadan sesi yavaşça kısar, sonra durdurur. */
const sleep = { until: 0 };
function goodNight() {
  sleep.until = 0;
  $("sleep").value = "0";
  showOptions();
  stage.asleep = true;
  $("video").pause();
  $("video").volume = sleep.volume ?? $("video").volume;
  sleep.volume = null;
}
function checkSleep() {
  if (!sleep.until) return;
  const left = sleep.until - Date.now();
  if (left <= 0) return goodNight();
  if (left < 20000) {
    sleep.volume ??= $("video").volume;
    $("video").volume = sleep.volume * left / 20000;
  }
}
$("sleep").onchange = () => {
  const minutes = Number($("sleep").value);
  if (sleep.volume != null) $("video").volume = sleep.volume;
  sleep.volume = null;
  sleep.until = minutes > 0 ? Date.now() + minutes * 60000 : 0;
};
$("video").addEventListener("timeupdate", checkSleep); // arka planda da çalışır
setInterval(checkSleep, 1000);
$("video").onplay = () => {
  stage.asleep = false;
  if (sound.nodes && audio.state !== "running") audio.resume();
};

/** Müzik çalarken Shizu'nun dans ettiği sahne. */
const stage = {
  frame: 0, last: 0, time: 0, bounce: 0, dance: 0, failed: false, asleep: false, busy: false, drawing: false,
  groove: 0, wild: false, phase: 0, tempo: .5, heard: 0, gaps: [],
  open() {
    const ready = !this.failed && painter.status !== "failed" && remember("three") !== "0";
    if (ready) painter.begin();
    $("stage").hidden = !ready;
    if (ready && !this.frame) { this.last = 0; this.frame = requestAnimationFrame((now) => this.tick(now)); }
    return ready;
  },
  close() {
    this.failed = true;
    $("stage").hidden = true;
    $("player").classList.remove("music");
    $("moves-label").hidden = true;
  },
  tick(now) {
    this.frame = 0;
    if (this.failed || $("stage").hidden || !$("player").open) return;
    this.frame = requestAnimationFrame((next) => this.tick(next));
    const gap = this.last ? now - this.last : 33;
    if (gap < 8) return;
    this.last = now;
    const playing = !$("video").paused, still = ocean.still.matches, step = Math.min(gap, 100) / 1000;
    const beat = playing && !still && sound.beat();
    if (beat) this.follow(now);
    // Dans, bulunan tempoda kesintisiz sürer; vuruş kaçsa da durmaz.
    if (playing && !still) this.phase += step / this.tempo;
    const seal = playing && !still && !this.asleep && $("moves").value === "seal";
    if (player.job?.rhythm) this.phase = $("video").currentTime / .5; // kendi ritminde her hareket sesle aynı anda
    const wild = playing && !still && !this.asleep && $("moves").value === "crazy";
    if (wild && !this.wild && !player.job?.rhythm) this.phase = 0; // dans baştan başlar
    this.wild = wild;
    this.groove += ((seal ? 1 : 0) - this.groove) * Math.min(1, step * 3);
    if (beat) this.bounce = 1;
    else this.bounce *= Math.exp(-step / .16);
    this.dance += ((playing && !still ? 1 : 0) - this.dance) * Math.min(1, step * 4);
    if (!still) this.time += step * (1 + this.dance * .5);
    // Dans videosu çekilirken iki sahne birden çizilmez; kayıttaki kare gösterilir.
    if (this.busy || this.drawing || !pace.free(now)) return;
    this.drawing = true;
    painter.paint($("stage"), ...pace.size($("stage")), this.look(.5)).then((drawn) => {
      this.drawing = false;
      if (drawn) pace.note(now, drawn.spent);
    });
  },
  /**
   * Çılgın fok dansı, 24 vuruşluk döngü: 4 vuruş bağırır, 12 vuruş yüzgeçleri yerde kuyruğunu savurur,
   * 8 vuruşta kendi çevresinde 5 tur atar.
   */
  crazy(phase = this.phase) {
    const beat = ((phase % 24) + 24) % 24, ease = (from, to) => { const x = Math.min(1, Math.max(0, (beat - from) / (to - from))); return x * x * (3 - 2 * x); };
    const shout = 1 - ease(3.6, 4.1) + ease(23.7, 24), swing = ease(4, 4.8) * (1 - ease(15.4, 16)), turn = ease(15.7, 16.3) * (1 - ease(23.3, 23.9));
    const shake = Math.sin(beat * Math.PI * 8) * .03;
    return {
      ice: true, mouth: Math.min(1, shout) * (.86 + .14 * Math.cos(beat * Math.PI * 4)), low: .75 * Math.min(1, shout) + .1 * swing * Math.abs(Math.sin(beat * Math.PI)),
      nose: .08 + shake * shout + .50 * swing + .38 * turn, wiggle: swing * .85 * Math.sin((beat - 4) * Math.PI * 2) + .34 * turn,
      tail: turn + .25 * swing * Math.abs(Math.cos(beat * Math.PI * 2)), spin: 10 * Math.PI * ease(15.8, 23.8) * .35 + 10 * Math.PI * Math.min(1, Math.max(0, (beat - 16) / 7.6)) * .65,
      zoom: 1.12 - .22 * Math.min(1, shout) * Math.min(1, beat / 3.6 + (beat > 20 ? 1 : 0)), closed: 0, smile: 0, beat: 0, dance: 0, groove: 0,
    };
  },
  /** Vuruşların arasından tempoyu bulur ve zıplamayı vuruşa yaklaştırır. */
  follow(now) {
    const gap = (now - this.heard) / 1000;
    if (gap < .24) return;
    this.heard = now;
    if (gap < 1.6) {
      this.gaps = [...this.gaps, gap].slice(-9);
      let tempo = [...this.gaps].sort((a, b) => a - b)[this.gaps.length >> 1];
      while (tempo > .8) tempo /= 2;
      while (tempo < .4) tempo *= 2;
      this.tempo += (tempo - this.tempo) * .35;
    }
    const off = this.phase - Math.round(this.phase); // vuruşta suya değer
    this.phase -= off * .3;
  },
  /** Dikey dans videosu için daha geriden bakar. */
  portrait(phase, time, tempo) {
    const move = $("moves").value, frac = phase - Math.floor(phase);
    if (move === "crazy") { const look = this.crazy(phase); return { ...world(), time, ...look, zoom: look.zoom * 1.24 }; }
    const seal = move === "seal";
    return { ...world(), time, progress: .4, zoom: 1.55, groove: +seal, dance: +!seal, beat: seal ? 0 : Math.exp(-frac * tempo / .16), phase, closed: +(time % 4.3 > 4.15), smile: +!seal };
  },
  look(progress) {
    if (this.wild) return { ...world(), time: this.time, ...this.crazy() };
    return { ...world(), time: this.time, progress, beat: this.bounce * (1 - this.groove), dance: this.dance * (1 - this.groove), groove: this.groove, phase: this.phase % 2000, closed: +(this.asleep || this.time % 4.3 > 4.15), smile: +(this.dance > .5 && this.groove < .5) };
  },
};

/**
 * Dans videosu canlı kaydedilmez: 450 kare tek tek tam çözünürlükte çizilir, sesle birlikte bu cihazda MP4'e çevrilir.
 * Böylece görüntü, telefonun o anki hızından etkilenmez.
 */
const dance = {
  film: null,
  possible() { return Boolean(state.ffmpeg && !state.remote); },
  say(text) { $("dance-note").textContent = text; },
  cancel() { if (this.film) this.film.cancelled = true; },
  /** Şarkıyı düşük kalitede belleğe açar. Çok uzun kayıt belleğe sığmayabileceği için boş döner. */
  async decode(job, rate) {
    if (job.size > 60e6 || $("video").duration > 1200) return null;
    if (this.opened?.id === job.id + job.title) return this.opened.whole;
    const response = await fetch("/api/media?id=" + job.id);
    if (!response.ok) return null;
    const whole = await new OfflineAudioContext(1, 1, rate).decodeAudioData(await response.arrayBuffer());
    this.opened = { id: job.id + job.title, whole };
    return whole;
  },
  /** En yüksek enerjili 15 saniyeyi bulur; bu çoğu şarkıda nakarattır. */
  async bestPart(job) {
    const rate = 11025, whole = await this.decode(job, rate);
    if (!whole || whole.duration < 20) return null;
    const data = whole.getChannelData(0), levels = [];
    for (let i = 0; i + rate <= data.length; i += rate) {
      let sum = 0;
      for (let k = i; k < i + rate; k += 4) sum += data[k] * data[k];
      levels.push(Math.sqrt(sum * 4 / rate));
    }
    let best = { level: 0, at: 0 };
    for (let at = 0; at + 15 <= levels.length; at++) {
      const level = levels.slice(at, at + 15).reduce((sum, value) => sum + value, 0) + 2 * Math.max(0, levels[at] - (levels[at - 1] ?? levels[at])); // girişi belirgin olan bölüm öne geçer
      if (level > best.level * 1.002) best = { level, at };
    }
    return (await this.listen(job, best.at, 15)).first;
  },
  /** Şarkının seçilen bölümündeki vuruşları bulur: tempo saniye, first ilk vuruşun şarkıdaki yeri. */
  async listen(job, start, length) {
    if (job.rhythm) return { tempo: .5, first: Math.ceil(start / 12) * 12 - (start % 12 ? 12 : 0) };
    const live = { tempo: stage.tempo, first: start };
    try {
      const rate = 11025, whole = await this.decode(job, rate);
      if (!whole) return live;
      const from = Math.max(0, start - 4), data = whole.getChannelData(0).subarray(Math.floor(from * rate), Math.floor((start + length + 4) * rate));
      const hop = 110, energy = [];
      let low = 0;
      for (let i = 0; i + hop <= data.length; i += hop) {
        let sum = 0;
        for (let k = i; k < i + hop; k++) { low += (data[k] - low) * .085; sum += low * low; } // yaklaşık 150 Hz altı
        energy.push(Math.log(1e-5 + sum / hop));
      }
      const rises = energy.map((value, i) => Math.max(0, value - (energy[i - 2] ?? value))), step = hop / rate;
      let best = { score: 0 };
      for (let tempo = .4; tempo < .8; tempo += .001) {
        for (let first = 0; first < tempo; first += .012) {
          let sum = 0, count = 0;
          for (let at = first; at < rises.length * step - .03; at += tempo) { const i = Math.round(at / step); sum += Math.max(rises[i] || 0, rises[i + 1] || 0); count++; }
          if (sum / count > best.score) best = { score: sum / count, tempo, first };
        }
      }
      if (!best.score) return live;
      return { tempo: best.tempo, first: from + best.first + Math.ceil((start - from - best.first) / best.tempo - .05) * best.tempo };
    } catch {
      return live;
    }
  },
  async start() {
    if (this.film) return this.cancel();
    const job = player.job, video = $("video"), film = this.film = { cancelled: false }, effect = player.effect;
    const FRAMES = 450, FPS = 30, speed = { 1: .85, 2: 1.25 }[effect] || 1, wanted = Number($("film-size").value);
    const name = [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const wasPlaying = !video.paused, wait = (seconds) => (seconds < 90 ? `${Math.max(1, Math.round(seconds))} sn` : `${Math.round(seconds / 60)} dk`);
    video.pause();
    stage.busy = true;
    $("film-size").disabled = true;
    $("dance").textContent = "Vazgeç";
    this.say("Şarkının ritmi bulunuyor…");
    try {
      if (!await painter.begin()) throw new Error("Shizu çizilemedi.");
      const start = job.rhythm ? Math.floor(video.currentTime / 12) * 12 % 36 : Math.max(0, Math.min(video.currentTime, (video.duration || 0) - 15 * speed));
      const { tempo, first } = await this.listen(job, start, 15 * speed);
      const look = (index) => stage.portrait(Math.max(0, (start + index / FPS * speed - first) / tempo), 2 + index / FPS, tempo);
      // Seçilen boyut bu cihaza büyük gelirse bir küçüğü denenir.
      let width = 0, shoot = null, trial = null;
      for (width of [2160, 1440, 1080, 720].filter((size) => size <= wanted)) {
        if (film.cancelled) return this.say("Vazgeçildi.");
        this.say(`${width === 2160 ? "4K" : width + "p"} hazırlanıyor…`);
        shoot = { strips: width > 1440 ? 12 : 5, extra: 4, quality: { 720: .95, 1080: .93, 1440: .9, 2160: .84 }[width], view: true };
        trial = await painter.openFilm(this.plate(job, width), Math.round(width * .236), Math.round(width * 7 / 6))
          && await painter.shoot(look(0), { ...shoot, check: true }) && await painter.shoot(look(1), shoot);
        if (trial) break;
        await painter.closeFilm();
      }
      if (!trial) throw new Error("Video bu cihazda çizilemedi.");
      const smaller = width < wanted ? `Seçtiğin kalite bu cihaza büyük geldi, ${width}p yapılıyor. ` : "";
      if (trial.spent < 45) shoot.extra = 8; // hızlı cihazda kenarlar daha da pürüzsüz
      this.say(`${smaller}Yaklaşık ${wait(trial.spent * FRAMES / 1000)} sürecek.`);
      const began = performance.now(), waiting = [];
      let batch = [], size = 0, part = 0, sent = 0, uploading = Promise.resolve();
      for (let index = 0; index < FRAMES; index++) {
        // Bir kare sıkıştırılırken sıradaki çizilir.
        while (sent < FRAMES && waiting.length < 3) { waiting.push(painter.shoot(look(sent), { ...shoot, view: sent % 4 === 0 })); sent++; }
        const shot = await waiting.shift();
        if (film.cancelled) return this.say("Vazgeçildi.");
        if (!shot) throw new Error("Çizim yarıda kaldı. Daha düşük bir kalite dene.");
        if (shot.image) { this.preview(shot.image); shot.image.close?.(); }
        batch.push(shot.blob);
        size += shot.blob.size;
        const past = (performance.now() - began) / 1000, left = past / (index + 1) * (FRAMES - index - 1);
        this.say(`${smaller}Çiziliyor: %${Math.floor((index + 1) / FRAMES * 100)}` + (index > 8 && left > 2 ? `, yaklaşık ${wait(left)} kaldı.` : ".") + " Ekranı açık tut.");
        const end = index === FRAMES - 1;
        if (end || size > 10e6) {
          await uploading;
          uploading = this.upload(new Blob(batch), { id: job.id, film: name, part: part++, end: +end, start: start.toFixed(3), effect });
          uploading.catch(() => { /* hata bir sonraki beklemede yakalanır */ });
          batch = [];
          size = 0;
        }
      }
      await uploading;
      this.say("Çizim bitti, video listede hazırlanıyor.");
      await refreshState();
    } catch (error) {
      this.say(error.message || "Video yapılamadı.");
    } finally {
      await painter.closeFilm();
      this.film = null;
      stage.busy = false;
      $("film-size").disabled = false;
      $("dance").textContent = "Dans videosu yap";
      if (wasPlaying && player.job === job) video.play().catch(() => { /* kullanıcı kapatmış olabilir */ });
    }
  },
  async upload(body, query) {
    const response = await fetch("/api/dance?" + new URLSearchParams(query), { method: "POST", headers: { "X-MediaShizu": "1" }, body });
    if (!response.ok) throw new Error((await response.json()).error);
  },
  /** Videonun değişmeyen zemini: renk geçişi, şarkının adı ve uygulamanın adı. */
  plate(job, width) {
    const height = width * 16 / 9, unit = width / 1080, canvas = el("canvas", { width, height }), pen = canvas.getContext("2d"), font = getComputedStyle(document.body).fontFamily;
    const sky = pen.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, "#1b1a3f");
    sky.addColorStop(1, "#4a43b8");
    pen.fillStyle = sky;
    pen.fillRect(0, 0, width, height);
    pen.textAlign = "center";
    pen.fillStyle = "#fff";
    pen.font = `750 ${66 * unit}px ${font}`;
    pen.fillText(shorten(pen, job.title, 960 * unit), width / 2, 1650 * unit);
    pen.fillStyle = "#b9b3ff";
    pen.font = `700 ${42 * unit}px ${font}`;
    pen.fillText("MediaShizu", width / 2, 1785 * unit);
    return canvas;
  },
  /** Çizilen kareyi oynatıcıda gösterir. */
  preview(scene) {
    const view = $("stage"), wide = view.height * .857, front = view.getContext("2d");
    front.fillStyle = "#1b1a3f";
    front.fillRect(0, 0, view.width, view.height);
    front.drawImage(scene, (view.width - wide) / 2, 0, wide, view.height);
  },
};
function shorten(pen, text, width) {
  if (pen.measureText(text).width <= width) return text;
  while (text && pen.measureText(text + "…").width > width) text = text.slice(0, -1);
  return text + "…";
}
$("best-part").onclick = async () => {
  const job = player.job, button = $("best-part");
  button.disabled = true;
  dance.say("Şarkı dinleniyor…");
  $("dance-note").scrollIntoView({ block: "nearest" });
  try {
    const at = await dance.bestPart(job);
    if (player.job !== job) return;
    if (at === null) return dance.say("Bulunamadı, istediğin yere elle getir.");
    $("video").currentTime = at;
    stage.wild = false; // dans buradan baştan başlar
    $("video").play().catch(() => { /* kullanıcı durdurmuş olabilir */ });
    dance.say(`${clock(at) || "0:00"} seçildi. Video buradan başlayacak.`);
  } catch {
    dance.say("Şarkı okunamadı, istediğin yere elle getir.");
  } finally {
    button.disabled = false;
  }
};

// ---------- şarkı seçme ----------
function openSongs() {
  $("song-error").hidden = true;
  $("song-words").value = "";
  $("song-file").hidden = state.remote || !state.ffmpeg;
  listSongs();
  $("songs").showModal();
}
function listSongs() {
  const words = $("song-words").value.trim().toLocaleLowerCase("tr");
  const all = state.jobs.filter((job) => job.status === "done" && !job.missing && !["gif", "dance", "status", "ringtone"].includes(job.tool));
  const found = all.filter((job) => job.title.toLocaleLowerCase("tr").includes(words)).slice(0, 100);
  $("song-search").hidden = all.length < 8;
  $("song-empty").hidden = found.length > 0;
  $("song-empty").textContent = all.length ? "Bu adla bir şey yok." : "Henüz indirdiğin bir şey yok. Bir şarkı indirirsen burada görünür.";
  $("song-list").replaceChildren(...found.map((job) => el("li", {}, el("button", { type: "button", onclick: () => pickSong(job) }, cover(job.thumb), el("span", { textContent: job.title })))));
}
function pickSong(job) {
  $("songs").close();
  $("moves").value = "crazy";
  play(job, true);
}
$("song-words").oninput = listSongs;
$("songs-close").onclick = () => $("songs").close();
$("song-own").onclick = () => pickSong(RHYTHM);
$("song-file").onclick = () => $("song-input").click();
$("song-change").onclick = openSongs;
$("song-input").onchange = async (event) => {
  const file = event.target.files[0], button = $("song-file");
  event.target.value = ""; // aynı dosya yeniden seçilebilsin
  if (!file) return;
  $("song-error").hidden = true;
  button.disabled = true;
  button.textContent = "Hazırlanıyor…";
  try {
    const response = await fetch("/api/song?" + new URLSearchParams({ name: file.name }), { method: "POST", headers: { "X-MediaShizu": "1" }, body: file });
    const answer = await response.json();
    if (!response.ok) throw new Error(answer.error);
    pickSong({ id: "secilen", title: answer.title, size: answer.size, choice: "mp3-192", status: "done", thumb: "", guest: true, file: "/api/media?id=secilen&v=" + Date.now() });
  } catch (error) {
    $("song-error").textContent = error.message || "Dosya açılamadı.";
    $("song-error").hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = "Cihazdan seç";
  }
};
if ([...$("film-size").options].some((option) => option.value === remember("film-size"))) $("film-size").value = remember("film-size");
$("film-size").onchange = () => remember("film-size", $("film-size").value);
$("dance").onclick = () => dance.start().catch((error) => dance.say(error.message));
/** Çizim sürerken oynatıcı yanlışlıkla kapanmaz. */
async function leavePlayer() {
  if (dance.film && !await ask("Çizim sürüyor", "Oynatıcıyı kapatırsan dans videosu yarıda kalır.", [["stop", "Çizimi durdur ve kapat", "outline danger"]])) return;
  $("player").close();
}
$("close-player").onclick = leavePlayer;
$("player").addEventListener("cancel", (event) => { if (dance.film) { event.preventDefault(); leavePlayer(); } });
$("player").addEventListener("close", () => { savePlace(); reportListening(); dance.cancel(); $("player-options").open = false; player.job = null; stage.asleep = false; $("video").removeAttribute("src"); $("video").load(); });

async function removeDone(job) {
  const answer = await ask("Kaldır", job.title, [["remove", "Yalnızca listeden kaldır", "outline"], ...(state.remote ? [] : [["delete-file", "Dosyayı da kalıcı olarak sil", "outline danger"]])]);
  if (!answer) return;
  await api(answer, { id: job.id });
  await refreshState();
}

async function downloadAgain({ url, item, title, thumb, choice, clip, subtitle, group }) {
  await api("add", { items: [{ url, item, title, thumb }], choice, start: clip?.[0], end: clip?.[1], subtitle, group, force: true });
  await refreshState();
}

async function showDetail(job) {
  const answer = await ask("Hata ayrıntısı", job.error, [["copy", "Kopyala", "primary"]], job.detail);
  if (answer) await copy(`${job.error}\n${job.detail}`);
}

function updateRow(row, job) {
  row.querySelector(".play").disabled = job.status !== "done" || job.missing;
  if (row.querySelector(".job-title").textContent !== job.title) row.querySelector(".job-title").textContent = job.title;
  const bar = row.querySelector("progress");
  bar.hidden = !ACTIVE.includes(job.status) && job.status !== "paused";
  bar.value = job.status === "processing" ? 100 : job.percent;
  row.querySelector(".job-info").textContent = describe(job);
  const look = job.missing ? "missing" : job.status + (job.status === "queued" ? state.waiting || "" : "") + (job.fav ? " fav" : "");
  if (row.dataset.look === look) return; // düğmeler odak kaybetmesin
  row.dataset.look = look;
  row.dataset.status = job.missing ? "missing" : job.status;
  const action = (label, path) => el("button", {
    className: "ghost", textContent: label, "aria-label": `${label}: ${job.title}`,
    onclick: attempt(async () => {
      if (path === "reveal" && window.MediaShizuApp) return MediaShizuApp.openFile(job.path);
      await api(path, { id: job.id }); await refreshState();
    }),
  });
  const button = (label, onclick) => el("button", {
    className: "ghost", textContent: label, "aria-label": `${label}: ${job.title}`, onclick: attempt(onclick),
  });
  let actions, heart = null;
  if (job.status === "queued") actions = [action(state.waiting === "hours" ? "Şimdi başlat" : "Öne al", "first"), action("Duraklat", "pause")];
  else if (ACTIVE.includes(job.status)) actions = [action("Duraklat", "pause")];
  else if (job.missing) actions = [...(job.tool ? [] : [button("Yeniden indir", () => downloadAgain(job))]), action("Kaldır", "remove")];
  else if (job.status === "done") {
    actions = [state.remote ? saveLink(job) : canShare ? button("Paylaş", () => share(job)) : action("Göster", "reveal")];
    if (!job.tool) actions.push(button("Dönüştür", () => openStudio(job)));
    if (canShare && !state.remote && !window.MediaShizuApp) actions.push(action("Göster", "reveal"));
    actions.push(button("Kaldır", () => removeDone(job)));
    heart = button("", async () => {
      await api("favorite", { id: job.id, on: !job.fav });
      await refreshState();
      row.querySelector(".heart")?.focus();
    });
    heart.classList.add("heart");
    heart.setAttribute("aria-label", "Favori: " + job.title);
    heart.setAttribute("aria-pressed", String(Boolean(job.fav)));
    heart.append(symbol("i-heart"));
  }
  else {
    actions = [action(job.status === "paused" ? "Devam et" : "Yeniden dene", "retry"), action("Kaldır", "remove")];
    if (job.detail) actions.splice(1, 0, button("Ayrıntı", () => showDetail(job)));
  }
  if (heart || actions.length > 2) actions = [actions[0], moreButton(job, actions.slice(1))];
  if (heart) actions.unshift(heart);
  const box = row.querySelector(".job-actions"), focused = box.contains(document.activeElement);
  box.replaceChildren(...actions);
  if (focused) (actions.find((node) => node !== heart) || box).focus({ preventScroll: true });
}

function fillList(list, jobs) {
  const rows = new Map([...list.children].map((row) => [row.dataset.id, row]));
  jobs.forEach((job, index) => {
    const row = rows.get(job.id) || jobRow(job);
    rows.delete(job.id);
    const key = state.waiting + JSON.stringify(job);
    if (row.seen !== key) { // değişmeyen satıra dokunulmaz
      row.seen = key;
      updateRow(row, job);
    }
    if (list.children[index] !== row) list.insertBefore(row, list.children[index] || null);
  });
  rows.forEach((row) => row.remove());
  if (menuButton && !menuButton.isConnected) closeMenu();
}

const FILTERS = {
  all: () => true,
  active: (job) => job.status === "paused" || ACTIVE.includes(job.status),
  done: (job) => job.status === "done" && !job.missing,
  failed: (job) => job.status === "error" || job.missing,
  fav: (job) => job.fav,
};

let listed = 30;
function render() {
  const { jobs } = state;
  const filter = document.querySelector("[name=filter]:checked").value;
  const words = $("search").value.trim().toLocaleLowerCase("tr");
  const shown = jobs.filter((job) => FILTERS[filter](job) && job.title.toLocaleLowerCase("tr").includes(words));
  if (document.body.dataset.page === "liste") {
    fillList($("jobs"), shown.slice(0, listed));
    // Uzun liste parça parça eklenir; ilk ekran hemen görünür.
    if (shown.length > listed) requestAnimationFrame(() => { listed += 30; render(); });
  }
  fillList($("recent-jobs"), jobs.slice(0, 3));

  const active = jobs.filter((job) => ACTIVE.includes(job.status)).length;
  const done = jobs.filter((job) => job.status === "done");
  $("recent").hidden = !jobs.length;
  $("empty").hidden = shown.length > 0;
  $("empty-text").textContent = jobs.length ? filter === "fav" && !words ? "Henüz favorin yok. Biten bir indirmenin kalbine dokun." : "Bu aramaya uyan indirme yok." : "Henüz indirme yok, Shizu uyuyor. İndir sekmesinden bir bağlantı ekle.";
  $("count").textContent = `${shown.length} / ${jobs.length} indirme` + (jobs.length > 180 ? ", en son 200 kayıt tutulur" : "");
  const whole = filter === "all" && !words; // toplu düğmeler yalnızca listenin tamamı görünürken çıkar
  $("clear").hidden = !whole || !done.some((job) => !job.fav);
  $("pause-all").hidden = !whole || active < 2;
  $("resume-all").hidden = !whole || active > 0 || jobs.filter((job) => job.status === "paused" || job.status === "error").length < 2;
  $("badge").hidden = !active;
  $("badge").textContent = active;
  document.title = active ? `(${active}) MediaShizu` : "MediaShizu";
  return active;
}
$("filter").addEventListener("change", render);
$("search").addEventListener("input", render);

const canNotify = "Notification" in window && isSecureContext;
function announce(jobs) {
  const finished = jobs.filter((job) => job.status === "done");
  if (finished.length > 1) {
    toast(`${finished.length} iş tamamlandı`, finished.map((job) => job.title).join(", ").slice(0, 120));
    jobs = jobs.filter((job) => job.status !== "done");
  }
  for (const job of jobs) {
    if (job.status === "paused") continue;
    const title = job.status === "done" ? (job.tool ? job.label + " hazır" : "İndirme tamamlandı") : (job.tool ? job.label + " yapılamadı" : "İndirme başarısız");
    toast(title, job.title);
    if (canNotify && document.hidden && $("notify").checked) new Notification(title, { body: job.title, icon: "/icon-192.png" });
  }
}

// ---------- Shizu ----------
/** Suya dalış sesini kayıt kullanmadan üretir: gürültüden şapırtı, alçalan "plop" ve kabarcıklar. */
function splashSound(audio, at) {
  const out = audio.createGain();
  out.gain.value = .5;
  out.connect(audio.destination);
  const envelope = (start, peak, attack, length) => {
    const gain = audio.createGain();
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + attack);
    gain.gain.exponentialRampToValueAtTime(.0001, start + length);
    gain.connect(out);
    return gain;
  };
  const noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  for (const [delay, from, to, peak, length] of [[0, 2600, 420, .5, .75], [.07, 5200, 1500, .16, 1.3]]) {
    const source = audio.createBufferSource(), filter = audio.createBiquadFilter();
    source.buffer = noise;
    filter.type = "bandpass";
    filter.Q.value = .7;
    filter.frequency.setValueAtTime(from, at + delay);
    filter.frequency.exponentialRampToValueAtTime(to, at + delay + length);
    source.connect(filter).connect(envelope(at + delay, peak, .02, length));
    source.start(at + delay);
    source.stop(at + delay + length);
  }
  const tones = [[0, 210, 62, .55, .3]];
  for (let i = 0; i < 7; i++) {
    const pitch = 380 + Math.random() * 520;
    tones.push([.32 + i * .11 + Math.random() * .06, pitch, pitch * 1.7, .09, .09]);
  }
  for (const [delay, from, to, peak, length] of tones) {
    const tone = audio.createOscillator();
    tone.frequency.setValueAtTime(from, at + delay);
    tone.frequency.exponentialRampToValueAtTime(to, at + delay + length * .8);
    tone.connect(envelope(at + delay, peak, .012, length));
    tone.start(at + delay);
    tone.stop(at + delay + length);
  }
}
let audio = null;
// Tarayıcılar sese ancak sayfaya dokunulduktan sonra izin verir.
for (const kind of ["pointerdown", "keydown"]) {
  addEventListener(kind, () => {
    if (!$("sound").checked) return;
    audio ||= new AudioContext();
    if (audio.state === "suspended") audio.resume();
  });
}
function splash(delay) {
  if ($("sound").checked && audio && audio.state === "running" && !document.hidden) splashSound(audio, audio.currentTime + delay);
}
try { $("sound").checked = localStorage.getItem("mediashizu-sound") !== "0"; } catch { $("sound").checked = true; }
$("sound").onchange = async () => {
  try { localStorage.setItem("mediashizu-sound", $("sound").checked ? "1" : "0"); } catch { /* saklama kapalı */ }
  if (!$("sound").checked) return;
  audio ||= new AudioContext();
  await audio.resume();
  splash(.05); // örnek çalar
};

/** Shizu'nun dünyası: saat, mevsim ve özel günler. */
function world(moment = new Date()) {
  const month = moment.getMonth(), date = moment.getDate(), hour = moment.getHours() + moment.getMinutes() / 60;
  if (remember("sky") === "theme") return { day: +(document.documentElement.dataset.theme === "light"), warm: 0, snow: 0, fire: 0 };
  const summer = -Math.cos((month + date / 31 + .3) / 12 * 2 * Math.PI); // -1 kış ortası, 1 yaz ortası
  const rise = 6.9 - 1.3 * summer, set = 19.1 + 1.4 * summer;
  const ease = (from, to) => { const x = Math.min(1, Math.max(0, (hour - from) / (to - from))); return x * x * (3 - 2 * x); };
  const day = ease(rise - .7, rise + .7) * (1 - ease(set - .7, set + .7));
  return {
    day, warm: 4 * day * (1 - day), snow: +(month === 11 || month < 2),
    fire: +((month === 11 && date === 31 && hour >= 18) || (month === 0 && date === 1 && (hour < 4 || hour >= 18))),
  };
}
const isLate = (hour = new Date().getHours()) => hour < 6 && remember("sky") !== "theme";
$("three").checked = remember("three") !== "0";
$("three").onchange = () => { remember("three", $("three").checked ? "1" : "0"); location.reload(); };
$("sky").value = remember("sky") === "theme" ? "theme" : "real";
$("sky").onchange = () => { remember("sky", $("sky").value); mirror.show(); };

/** [gereken indirme, ad, düğme rengi, 3B renk] */
const CUPS = [
  [0, "Mor", "#8a7cff", [.36, .29, .9]], [5, "Turkuaz", "#2ec4b6", [.03, .55, .5]], [15, "Mercan", "#ff6b6b", [.95, .14, .13]],
  [40, "Altın", "#f2b632", [.9, .5, .05]], [100, "Gece", "#3a4256", [.03, .035, .06]],
];
/** [gereken indirme, ad, takıldığı yer, 3B sahnedeki numarası] */
const GEAR = [[0, "Bere", "hat", 1], [3, "Güneş gözlüğü", "glasses", 1], [10, "Atkı", "wear", 1], [15, "Lastik ördek", "rider", 1], [25, "Can simidi", "wear", 2], [40, "Penguen", "rider", 2], [60, "Taç", "hat", 2]];
const PLACES = [["hat", "Başında"], ["glasses", "Gözünde"], ["wear", "Üstünde"], ["rider", "Sırtında"]];
const GIFTS = [...CUPS.map(([need, name]) => [need, name.toLocaleLowerCase("tr") + " kulaklık"]), ...GEAR.map(([need, name]) => [need, name.toLocaleLowerCase("tr")])]
  .sort((a, b) => a[0] - b[0]);
let cup = 0;
let outfit = {};
function wearGear(index) {
  const [, , place, number] = GEAR[index];
  outfit[place] = outfit[place] === number ? 0 : number;
  remember("outfit", JSON.stringify(outfit));
  $("cups").dataset.key = "";
  renderShizu();
}
function loadOutfit(count) {
  let saved = {};
  try { saved = JSON.parse(remember("outfit")) || {}; } catch { /* bozuk kayıt */ }
  outfit = {};
  for (const [need, , place, number] of GEAR) if (count >= need && saved[place] === number) outfit[place] = number;
}

/** 3B çizimleri arka plandaki iş parçacığına yaptırır; arayüz sonucu beklerken donmaz. */
const painter = {
  status: "new", worker: null, scene: null, jobs: new Map(), last: 0, reason: "",
  /** Hazırsa veya hazırlanabiliyorsa true olur. */
  begin() {
    return this.starting ||= this.start().then((ok) => {
      this.status = ok ? "ready" : "failed";
      if (!ok) this.stop();
      return ok;
    });
  },
  async start() {
    if (remember("three") === "0") return false;
    this.status = "starting";
    try {
      if (window.Worker && window.OffscreenCanvas?.prototype.transferToImageBitmap) {
        this.worker = new Worker("/shizu-worker.js");
        this.worker.onmessage = ({ data }) => {
          if (data.lost) return this.stop();
          this.jobs.get(data.id)?.(data);
          this.jobs.delete(data.id);
        };
        this.worker.onerror = () => this.stop();
        const answer = await this.send({ start: true });
        this.reason = answer.error || "";
        return answer.ok;
      }
      // Eski tarayıcı: çizim burada yapılır ama derleme yine beklenmeden sürer.
      this.scene = new ShizuScene(document.createElement("canvas"));
      this.scene.canvas.addEventListener("webglcontextlost", () => this.stop());
      await this.scene.prepare(true);
      return true;
    } catch (error) {
      this.reason = String(error);
      return false;
    }
  },
  /** Dans videosunun değişmeyen zeminini çizime hazırlar. */
  async openFilm(plate, top, tall) {
    if (this.worker) {
      const image = await createImageBitmap(plate);
      return (await this.send({ plate: image, top, tall }, [image])).ok;
    }
    try { this.film = new ShizuFilm(this.scene, plate, top, tall); return true; } catch { return false; }
  },
  /** Bir kare çizer; olmazsa null döner ama 3B kapanmaz, daha küçük boyut denenebilir. */
  async shoot(options, shoot) {
    options = { cup: CUPS[cup][3], ...outfit, ...options };
    if (this.worker) { const shot = await this.send({ options, shoot }); return shot.ok ? shot : null; }
    try {
      const shot = await this.film.shoot(options, shoot);
      if (!shot || (shoot.check && this.film.blank)) return null;
      return { ...shot, blob: await shot.blob };
    } catch { return null; }
  },
  async closeFilm() {
    if (this.worker) await this.send({ close: true });
    this.film?.close();
    this.film = null;
  },
  send(message, transfer = []) {
    if (!this.worker) return Promise.resolve({ ok: false });
    return new Promise((done) => {
      const id = ++this.last;
      this.jobs.set(id, done);
      this.worker.postMessage({ id, ...message }, transfer);
    });
  },
  /** 3B bir daha denenmez; her yer düz görsele döner. */
  stop() {
    this.status = "failed";
    this.worker?.terminate();
    this.worker = this.scene = null;
    for (const done of this.jobs.values()) done({ ok: false });
    this.jobs.clear();
    ocean.fail();
    stage.close();
    mirror.fail();
  },
  /** Tuvale çizer; olmazsa null döner. */
  async paint(canvas, width, height, options, strips = 1) {
    if (!width || !height || !await this.begin() || this.status !== "ready") return null;
    options = { cup: CUPS[cup][3], ...outfit, ...options };
    let result;
    if (this.worker) result = await this.send({ width, height, options, strips });
    else {
      const started = performance.now();
      try {
        result = { ok: true, ...await this.scene.render(width, height, options, strips), image: this.scene.canvas };
        result.spent = strips > 1 ? 0 : performance.now() - started;
      } catch (error) {
        result = { ok: false, error: String(error) };
      }
    }
    if (!result.ok) {
      this.reason = result.error || this.reason;
      if (this.status === "ready") this.stop();
      return null;
    }
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const pen = canvas.getContext("2d");
    pen.clearRect(0, 0, width, height);
    pen.drawImage(result.image, 0, 0);
    result.image.close?.();
    return result;
  },
};

/** Çizim boyutunu telefonun gücüne göre ayarlar ve kareler arasında arayüze zaman bırakır. */
const pace = {
  scale: Math.min(1, Math.max(.3, Number(remember("pace")) || .8)), average: 0, bad: 0, next: 0,
  free(now) { return now >= this.next; },
  note(started, spent) {
    this.next = started + Math.max(15, spent * 1.8); // hızlı telefonda 60 kareye kadar
    this.average = this.average ? this.average * .75 + spent * .25 : spent;
    const before = this.scale;
    if (this.average > 26) this.scale = Math.max(.3, this.scale * .88);
    else if (this.average < 13) this.scale = Math.min(1, this.scale * 1.05);
    this.bad = this.scale === .3 && this.average > 90 ? this.bad + 1 : 0;
    if (Math.abs(before - this.scale) > .01) { this.average = 0; remember("pace", this.scale.toFixed(2)); }
    if (this.bad > 10) { this.bad = 0; painter.reason = "çok yavaş"; painter.stop(); }
  },
  size(canvas) {
    const ratio = Math.min(devicePixelRatio || 1, 2) * this.scale;
    return [Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio)];
  },
};

/** Shizu sayfasındaki büyük Shizu; ana sayfadaki şerit aynı çizimin küçüğünü gösterir. */
const mirror = {
  petted: -1e9, playing: false, busy: false, again: false, key: "",
  fail() {
    $("mirror").hidden = true;
    $("pet").firstElementChild.hidden = false;
    $("strip-mirror").hidden = true;
    $("strip-mirror").previousElementSibling.hidden = false;
    $("flat-note").hidden = false;
    $("gear").hidden = $("card").hidden = $("sticker").hidden = $("crazy").hidden = true; // 3B kapalıysa aksesuarlar görünmez
  },
  /** Son görünümü çizer. Çizim sürerken gelen istekler birikmez, yalnızca en sonuncusu yapılır. */
  async show() {
    if (this.playing) return;
    if (this.busy) { this.again = true; return; }
    this.busy = true;
    do {
      this.again = false;
      const look = { still: true, closed: +(isLate() && performance.now() - this.petted > 20000) }; // geç saatte uyur
      const key = JSON.stringify([look, cup, outfit]);
      if (key === this.key) continue;
      if (!await painter.paint($("mirror"), 750, 483, look, 14)) break;
      this.key = key;
      this.reveal();
    } while (this.again);
    this.busy = false;
  },
  reveal() {
    $("mirror").hidden = false;
    $("pet").firstElementChild.hidden = true;
    $("card").hidden = $("sticker").hidden = $("crazy").hidden = false;
    const strip = $("strip-mirror"), pen = strip.getContext("2d");
    pen.imageSmoothingQuality = "high";
    pen.clearRect(0, 0, strip.width, strip.height);
    pen.drawImage($("mirror"), 0, 0, strip.width, strip.height);
    strip.hidden = false;
    strip.previousElementSibling.hidden = true;
  },
  async pet() {
    if (painter.status !== "ready") return;
    this.petted = performance.now();
    chirp();
    if (this.playing || this.busy) return;
    this.playing = true;
    for (let past = 0; past < 1.5; past = (performance.now() - this.petted) / 1000) {
      const started = performance.now();
      const drawn = await painter.paint($("mirror"), 240, 155, { still: true, closed: 1, smile: 1, beat: ocean.still.matches ? 0 : Math.abs(Math.sin(past * 7)) * Math.exp(-past * 1.8) });
      if (!drawn) break;
      await new Promise((done) => setTimeout(done, Math.max(8, started + Math.max(16, drawn.spent * 1.8) - performance.now())));
    }
    this.playing = false;
    this.key = "";
    this.show();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.show(), 21000);
  },
};
$("pet").onclick = () => mirror.pet();
$("crazy").onclick = openSongs;
$("pool").onclick = () => ocean.poke();
/** Sevilince çıkan kısa, yumuşak ses. */
function chirp() {
  if (!$("sound").checked || !audio || audio.state !== "running") return;
  const tone = audio.createOscillator(), gain = audio.createGain(), at = audio.currentTime;
  tone.type = "triangle";
  tone.frequency.setValueAtTime(420, at);
  tone.frequency.exponentialRampToValueAtTime(760, at + .09);
  tone.frequency.exponentialRampToValueAtTime(520, at + .24);
  gain.gain.setValueAtTime(.0001, at);
  gain.gain.exponentialRampToValueAtTime(.14, at + .03);
  gain.gain.exponentialRampToValueAtTime(.0001, at + .27);
  tone.connect(gain).connect(audio.destination);
  tone.start(at);
  tone.stop(at + .3);
}
/** Paylaşılabilir kare görsel: Shizu, seviyesi ve indirme sayısı. İndirilenlerin adı yazılmaz. */
async function drawCard(title = $("level").textContent, lines = null) {
  const canvas = document.createElement("canvas"), shot = document.createElement("canvas"), pen = canvas.getContext("2d");
  canvas.width = canvas.height = 1080;
  const sky = pen.createLinearGradient(0, 0, 0, 1080);
  sky.addColorStop(0, "#1b1a3f");
  sky.addColorStop(1, "#4a43b8");
  pen.fillStyle = sky;
  pen.fillRect(0, 0, 1080, 1080);
  await painter.paint(shot, 1440, 930, { still: true, smile: 1 }, 40);
  pen.drawImage(shot, 40, 90, 1000, 646);
  const { count = 0, bytes: total = 0 } = state.stats || {};
  const write = (text, y, size, weight, color) => {
    pen.font = `${weight} ${size}px ${getComputedStyle(document.body).fontFamily}`;
    pen.fillStyle = color;
    pen.fillText(text, 540, y, 980);
  };
  pen.textAlign = "center";
  write(title, 800, 78, 750, "#fff");
  (lines || [count ? `${count.toLocaleString("tr")} indirme, ${bytes(total)}` : "Yolculuk yeni başlıyor"]).forEach((text, index) => write(text, 868 + index * 52, 42, 500, "#d9d6ff"));
  write("MediaShizu", 1000, 36, 700, "#b9b3ff");
  return canvas;
}
/** Yatayda ortalanmış Shizu, arka planı saydam; mesajlaşma uygulamalarında sticker yapılır. */
async function drawSticker() {
  const canvas = el("canvas", { width: 512, height: 512 }), shot = el("canvas");
  await painter.paint(shot, 1080, 698, { still: true, smile: 1 }, 28);
  canvas.getContext("2d").drawImage(shot, 0, 90, 512, 331);
  return canvas;
}
async function shareImage(canvas, name) {
  if (window.MediaShizuApp?.shareImage) return MediaShizuApp.shareImage(canvas.toDataURL("image/png").split(",")[1]);
  const blob = await new Promise((done) => canvas.toBlob(done, "image/png"));
  const file = new File([blob], name, { type: "image/png" });
  try {
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
  } catch (error) {
    if (error.name === "AbortError") return;
  }
  const link = el("a", { href: URL.createObjectURL(blob), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
/** Görsel hazırlanırken düğme bekler; ikinci dokunuş işi iki kez başlatmaz. */
async function makeImage(button, draw, name) {
  const text = button.textContent;
  button.disabled = true;
  button.textContent = "Hazırlanıyor…";
  try {
    await shareImage(await draw(), name);
  } finally {
    button.disabled = false;
    button.textContent = text;
  }
}
$("card").onclick = () => makeImage($("card"), () => drawCard(), "shizu-karti.png");
$("sticker").onclick = () => makeImage($("sticker"), drawSticker, "shizu-sticker.png");

// ---------- Shizu'nun Yılı ----------
const yearView = { data: null, page: 0 };
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
function duration(total) {
  const minutes = Math.round(total / 60);
  return minutes < 60 ? `${minutes} dakika` : `${Math.floor(minutes / 60).toLocaleString("tr")} saat` + (minutes % 60 ? ` ${minutes % 60} dakika` : "");
}
function dayName(text) {
  const [month, day] = text.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]}`;
}
async function openYear(year) {
  const data = yearView.data = await api("year", { year });
  $("year-title").textContent = `Shizu'nun ${data.year} yılı`;
  $("year-pick").hidden = data.years.length < 2;
  $("year-pick").replaceChildren(...data.years.map((name) => el("option", { value: name, textContent: name, selected: name === data.year })));
  const slide = (...parts) => el("div", { className: "slide" }, ...parts);
  const line = (textContent, className = "") => el("p", { textContent, className });
  const seal = el("canvas"), slides = [];
  if (painter.status === "ready") painter.paint(seal, 720, 465, { still: true, smile: 1 }, 10);
  slides.push(slide(...(painter.status === "ready" ? [seal] : []), line(data.year, "big"), line(data.count ? "Shizu ile geçen yılın özeti" : "Bu yıl için henüz kayıt yok. İndirip dinledikçe burası dolar.")));
  if (data.count) {
    slides.push(slide(line("Bu yıl"), line(data.count.toLocaleString("tr"), "big"), line(`indirme yaptın, toplam ${bytes(data.bytes)}.`)));
    const most = Math.max(...data.months);
    slides.push(slide(line(`En hareketli ayın ${MONTHS[data.months.indexOf(most)]}`, "name"), el("div", { className: "months" }, ...data.months.map((count, index) => {
      const bar = el("b", { title: `${MONTHS[index]}: ${count}` });
      bar.style.height = `${count / most * 82}%`;
      return el("i", {}, bar, MONTHS[index][0]);
    }))));
  }
  if (data.best) slides.push(slide(line("En yoğun günün"), line(dayName(data.best[0]), "big"), line(`Tek günde ${data.best[1]} indirme.`)));
  if (data.seconds >= 60) slides.push(slide(line("Dinleyip izlediğin süre"), line(duration(data.seconds), "big"), line("Shizu hepsinde yanındaydı.")));
  if (data.songs.length) {
    slides.push(slide(line("En çok açtığın"), line(data.songs[0].title, "name"), line(duration(data.songs[0].seconds)),
      data.songs.length > 1 ? el("ol", {}, ...data.songs.slice(1).map((song) => el("li", {}, el("span", { textContent: song.title }), el("span", { textContent: duration(song.seconds) })))) : null));
  }
  if (data.count && painter.status === "ready") {
    slides.push(slide(line("Hatıra kartın hazır", "name"), line("Kartta yalnızca sayılar yazar, dinlediklerinin adı yazmaz."),
      el("button", { className: "primary", textContent: "Yıl kartını paylaş", onclick: (event) => makeImage(event.currentTarget, () => drawYear(data), `shizu-${data.year}.png`) })));
  }
  $("year-slides").replaceChildren(...slides);
  showSlide(0);
  if (!$("year").open) $("year").showModal();
}
function showSlide(page) {
  const slides = [...$("year-slides").children];
  yearView.page = Math.max(0, Math.min(page, slides.length - 1));
  slides.forEach((slide, index) => { slide.hidden = index !== yearView.page; });
  $("year-dots").textContent = `${yearView.page + 1} / ${slides.length}`;
  $("year-back").disabled = yearView.page === 0;
  $("year-next").disabled = yearView.page === slides.length - 1;
}
function drawYear(data) {
  const lines = [`${data.count.toLocaleString("tr")} indirme, ${bytes(data.bytes)}`];
  if (data.seconds >= 60) lines.push(duration(data.seconds) + " dinleme");
  return drawCard(`Shizu'nun ${data.year} yılı`, lines);
}
$("open-year").onclick = attempt(() => openYear());
$("year-pick").onchange = attempt(() => openYear($("year-pick").value));
$("year-close").onclick = () => $("year").close();
$("year-back").onclick = () => showSlide(yearView.page - 1);
$("year-next").onclick = () => showSlide(yearView.page + 1);
$("year-slides").onkeydown = (event) => {
  if (event.key === "ArrowRight" || event.key === "ArrowLeft") showSlide(yearView.page + (event.key === "ArrowRight" ? 1 : -1));
};
let swipe = 0;
$("year-slides").addEventListener("touchstart", (event) => { swipe = event.touches[0].clientX; }, { passive: true });
$("year-slides").addEventListener("touchend", (event) => {
  const moved = event.changedTouches[0].clientX - swipe;
  if (Math.abs(moved) > 45) showSlide(yearView.page + (moved < 0 ? 1 : -1));
}, { passive: true });
function renderShizu() {
  const { count = 0, bytes: total = 0 } = state.stats || {};
  const open = CUPS.filter(([need]) => count >= need).length;
  cup = Math.min(Number(remember("cup")) || 0, open - 1);
  const key = [count, total, cup].join();
  if ($("cups").dataset.key === key) return;
  const known = Number(remember("level")) || 0;
  if (known && open > known) toast(`Shizu ${open}. seviyeye çıktı!`, `${CUPS[open - 1][1]} kulaklık açıldı.`);
  if (state.stats) remember("level", open);
  $("cups").dataset.key = key;
  loadOutfit(count);
  const gear = GEAR.filter(([need]) => count >= need).length, knownGear = Number(remember("gear")) || 0;
  if (knownGear && gear > knownGear) toast("Yeni aksesuar!", `${GEAR[gear - 1][1]} Shizu'nun gardırobuna eklendi.`);
  if (state.stats) remember("gear", gear);
  const next = GIFTS.find(([need]) => need > count), before = GIFTS.filter(([need]) => need <= count).pop();
  $("level").textContent = $("strip-level").textContent = `Shizu · ${open}. seviye`;
  $("totals").textContent = count ? `${count.toLocaleString("tr")} indirme, ${bytes(total)}` : "";
  $("xp").value = $("strip-xp").value = next ? (count - before[0]) / (next[0] - before[0]) : 1;
  $("next-gift").textContent = $("strip-gift").textContent = next ? `${next[0] - count} indirme sonra yeni hediye: ${next[1]}` : "Bütün hediyeler açıldı.";
  $("cups").replaceChildren(...CUPS.map(([need, name, color], index) => {
    const button = el("button", { type: "button", role: "radio", "aria-checked": String(index === cup), "aria-label": index < open ? name : `${name}, ${need} indirmede açılır`, title: name, disabled: index >= open,
      onclick: () => { remember("cup", index); $("cups").dataset.key = ""; renderShizu(); } });
    button.style.setProperty("--cup", color);
    return button;
  }));
  const piece = ([need, name, place, number], index) => {
    const button = el("button", { type: "button", disabled: count < need, "aria-pressed": String(outfit[place] === number), "aria-label": count < need ? `${name}, ${need} indirmede açılır` : name,
      onclick: () => { wearGear(index); $("gear").querySelector(`[data-index="${index}"]`).focus(); } }, name, count < need ? el("small", { textContent: `${need} indirmede` }) : "");
    button.dataset.index = index;
    return button;
  };
  $("gear").replaceChildren(...PLACES.map(([place, label]) => el("div", { className: "gear-row", role: "group", "aria-label": label },
    el("span", { textContent: label }), el("div", { className: "pieces" }, ...GEAR.map((gear, index) => (gear[2] === place ? piece(gear, index) : null)).filter(Boolean)))));
  setTimeout(() => mirror.show(), 60); // önce sayfa görünsün
}

const batch = new Set(); // havuz açıldığından beri görülen indirmeler
let partyTimer = 0;
function updatePool() {
  const pool = $("pool");
  const active = state.jobs.filter((job) => ACTIVE.includes(job.status));
  active.forEach((job) => batch.add(job.id));
  const counted = state.jobs.filter((job) => batch.has(job.id) && (job.status === "done" || ACTIVE.includes(job.status)));
  if (active.length) {
    clearTimeout(partyTimer);
    partyTimer = 0;
    const percent = counted.reduce((sum, job) => sum + (job.status === "done" ? 100 : job.percent), 0) / counted.length;
    pool.classList.remove("party");
    pool.style.setProperty("--done", percent / 100);
    const speed = active.reduce((sum, job) => sum + (job.speed || 0), 0);
    $("pool-text").textContent = `${active.length} indirme sürüyor` + (speed ? ` · ${bytes(speed)}/sn` : "");
    $("pool-percent").textContent = "%" + Math.floor(percent);
    pool.hidden = false;
    ocean.set(percent / 100, false);
  } else if (batch.size) {
    batch.clear();
    if (!counted.length) { pool.hidden = true; return; } // hepsi duraklatıldı veya başarısız oldu
    pool.classList.add("party");
    pool.style.setProperty("--done", 1);
    $("pool-text").textContent = counted.length > 1 ? `${counted.length} indirme tamamlandı!` : "İndirme tamamlandı!";
    $("pool-percent").textContent = "%100";
    pool.hidden = false;
    ocean.set(1, true);
    if (ocean.failed && !ocean.still.matches) splash(1.9);
    partyTimer = setTimeout(() => { pool.hidden = true; partyTimer = 0; }, 6700);
  }
}

/** 3B sahneyi yürütür; ekran kartı yoksa veya yetişemiyorsa çizim yerine düz görsele döner. */
const ocean = {
  failed: false, shown: 0, goal: 0, party: false, started: performance.now(), partyAt: 0, diveAt: 0, last: 0, drawing: false, frame: 0, pokedAt: -9999, pokes: 0,
  still: matchMedia("(prefers-reduced-motion: reduce)"),

  set(goal, party) {
    if (this.failed) return;
    if (party !== this.party) { this.partyAt = performance.now(); this.diveAt = 0; }
    if (goal < this.goal && !party) this.shown = Math.min(this.shown, goal); // yeni indirmeler başladı
    this.goal = goal;
    this.party = party;
    if (!this.frame) this.frame = requestAnimationFrame((now) => this.tick(now));
  },

  /** Yüzerken dokununca zıplar, her üçüncü dokunuşta suya saklanır. */
  poke() {
    if (!this.frame || this.party || this.still.matches || performance.now() - this.pokedAt < 1300) return;
    this.pokedAt = performance.now();
    this.pokes++;
    chirp();
  },

  fail() {
    this.failed = true;
    cancelAnimationFrame(this.frame);
    $("scene").hidden = true;
    $("pool").classList.remove("three");
  },

  tick(now) {
    this.frame = 0;
    const canvas = $("scene");
    if (this.failed || $("pool").hidden) { this.shown = 0; this.last = 0; return; }
    this.frame = requestAnimationFrame((next) => this.tick(next));
    if (!canvas.parentNode.clientWidth || this.drawing || !pace.free(now)) return;
    const gap = Math.min(now - this.last, 200);
    this.last = now;
    this.shown += (this.goal - this.shown) * Math.min(1, gap / (this.party ? 280 : 700));
    const still = this.still.matches;
    const time = still ? 1 : (now - this.started) / 1000;
    // Shizu önce karşıya varır, sonra bir kez suya dalar.
    if (this.party && !still && !this.diveAt && (this.shown > .985 || now - this.partyAt > 1500)) {
      this.diveAt = now;
      splash(1.4);
    }
    if (this.diveAt) this.shown = this.diveFrom ?? (this.diveFrom = this.shown);
    else this.diveFrom = null;
    const leap = this.diveAt ? (now - this.diveAt) / 1000 + .001 : 0;
    const blink = !leap && !still && time % 4.3 > 4.15;
    const poked = (now - this.pokedAt) / 1300, playing = poked < 1 && !this.party, hide = this.pokes % 3 === 0;
    const sky = world();
    $("pool").classList.toggle("bright", sky.day > .5);
    this.drawing = true;
    const [width, height] = pace.size(canvas.hidden ? $("pool") : canvas);
    painter.paint(canvas, width, height, {
      beat: playing && !hide ? Math.abs(Math.sin(poked * 9)) * (1 - poked) : 0, depth: playing && hide ? Math.sin(Math.PI * poked) * 1.1 : 0,
      ...sky, time, leap, progress: this.shown,
      closed: +(this.party || blink || playing), smile: +(this.party || playing),
    }).then((drawn) => {
      this.drawing = false;
      if (!drawn || this.failed) return;
      if (canvas.hidden) { // ilk kare hazır olana kadar düz görsel yüzer
        canvas.hidden = false;
        $("pool").classList.add("three");
      }
      $("pool").style.setProperty("--head", drawn.head);
      pace.note(now, drawn.spent);
    });
  },
};

function renderFollows() {
  const follows = state.follows || [];
  $("no-follows").hidden = follows.length > 0;
  const key = JSON.stringify(follows);
  if ($("follows").dataset.key === key) return;
  $("follows").dataset.key = key;
  $("follows").replaceChildren(...follows.map((item) => {
    const quality = AUDIO_NAMES[item.choice] || (item.choice === "best" ? "En iyi" : item.choice + "p");
    const when = new Date(item.checked * 1000).toLocaleString("tr", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const check = el("button", { className: "ghost", textContent: "Şimdi bak", "aria-label": "Şimdi bak: " + item.title });
    check.onclick = attempt(async () => {
      check.disabled = true;
      check.textContent = "Bakılıyor…";
      try {
        const { added } = await api("check-follow", { id: item.id });
        toast(added ? `${added} yeni öğe sıraya eklendi` : "Yeni bir şey yok", item.title);
      } catch (error) {
        toast("Denetlenemedi", error.message);
      }
      $("follows").dataset.key = "";
      await refreshState();
    });
    const stop = el("button", { className: "ghost", textContent: "Bırak", "aria-label": "Takibi bırak: " + item.title, onclick: attempt(async () => {
      if (!await ask("Takibi bırak", item.title, [["yes", "Takibi bırak", "outline danger"]])) return;
      await api("unfollow", { id: item.id });
      await refreshState();
    }) });
    return el("li", { className: "follow" + (item.error ? " bad" : "") },
      el("div", {}, el("p", { className: "job-title", textContent: item.title }),
        el("p", { className: "job-info", textContent: item.error || `${quality} · ${item.added} yeni indi · Son bakış ${when}` })), check, stop);
  }));
}

function setHealth(kind, text) {
  if ($("health").textContent !== text) $("health").textContent = text;
  $("health").className = "pill " + kind;
}

document.addEventListener("visibilitychange", () => { if (!document.hidden) attempt(refreshState)(); });
async function refreshState() {
  clearTimeout(timer);
  let active = 0;
  const before = new Map(state.jobs.map((job) => [job.id, job.status]));
  try {
    state = await api("state");
    announce(state.jobs.filter((job) => ACTIVE.includes(before.get(job.id)) && !ACTIVE.includes(job.status)));
    document.querySelectorAll("[data-local]").forEach((node) => { node.hidden = state.remote; });
    document.querySelectorAll("[data-desktop]").forEach((node) => { node.hidden = Boolean(state.android); });
    document.querySelectorAll("[data-android]").forEach((node) => { node.hidden = !state.android; });
    $("paste").hidden = !(window.MediaShizuApp || navigator.clipboard?.readText);
    if (state.remote) setHealth("ok", "Bağlı");
    else if (!state.ffmpeg) setHealth("bad", "FFmpeg yok");
    else if (!state.js) setHealth("bad", "JS motoru yok");
    else if (state.waiting === "wifi") setHealth("bad", "Wi-Fi yok");
    else setHealth("ok", "Hazır");
    $("cookie-state").textContent = state.cookies ? "Ekli siteler: " + state.cookies.join(", ") : "Çerez dosyası eklenmedi.";
    $("cookie-remove").hidden = !state.cookies;
    active = render();
    updatePool();
    renderShare();
    renderFollows();
    renderShizu();
  } catch (error) {
    setHealth("bad", "Bağlı değil");
    throw error;
  } finally {
    timer = setTimeout(attempt(refreshState), document.hidden ? 5000 : active ? 700 : 5000);
  }
}

// ---------- olaylar ----------
$("link-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!$("quick").checked || !takeLinks($("url").value)) analyze();
});
$("paste").onclick = async () => {
  let text = "";
  try {
    text = window.MediaShizuApp ? MediaShizuApp.clipboard() : await navigator.clipboard.readText();
  } catch { return showMessage("Pano okunamadı. Bağlantıyı kutuya elle yapıştır."); }
  if (!takeLinks(text)) showMessage("Panoda bağlantı yok.");
};
$("url").addEventListener("input", () => { $("result").hidden = true; }); // eski sonuç yeni adrese ait sanılmasın
$("url").addEventListener("paste", (event) => {
  if (takeLinks(event.clipboardData.getData("text"))) event.preventDefault();
});
addEventListener("dragover", (event) => { event.preventDefault(); document.body.classList.add("dropping"); });
addEventListener("dragleave", (event) => { if (!event.relatedTarget) document.body.classList.remove("dropping"); });
addEventListener("drop", (event) => {
  event.preventDefault();
  document.body.classList.remove("dropping");
  if ($("login").open) return;
  location.hash = "indir";
  if (!takeLinks(event.dataTransfer.getData("text/uri-list") || event.dataTransfer.getData("text"))) showMessage("Bırakılan şeyde bağlantı yok.");
});

$("notify-row").hidden = !canNotify;
try { $("notify").checked = canNotify && Notification.permission === "granted" && localStorage.getItem("mediashizu-notify") === "1"; } catch { /* saklama kapalı */ }
$("notify").onchange = async () => {
  if ($("notify").checked && await Notification.requestPermission() !== "granted") {
    $("notify").checked = false;
    toast("Bildirim izni yok", "Tarayıcı ayarlarından bu sayfaya izin ver.");
  }
  try { localStorage.setItem("mediashizu-notify", $("notify").checked ? "1" : "0"); } catch { /* saklama kapalı */ }
};
$("quit").onclick = attempt(async () => {
  if (state.jobs.some((job) => ACTIVE.includes(job.status)) && !confirm("Süren indirmeler duraklatılacak. MediaShizu kapansın mı?")) return;
  await api("quit", {});
  clearTimeout(timer);
  setHealth("bad", "Kapandı");
  toast("MediaShizu kapandı", "Bu pencereyi kapatabilirsin.");
  setTimeout(() => (window.MediaShizuApp ? MediaShizuApp.close() : window.close()), 800);
});
$("clear").onclick = attempt(async () => {
  const count = state.jobs.filter((job) => job.status === "done" && !job.fav).length;
  const answer = await ask("Bitenleri temizle", `${count} kayıt listeden kaldırılacak. İndirdiğin dosyalar silinmez, favorilerin listede kalır.`, [["yes", "Listeden kaldır", "outline"]]);
  if (!answer) return;
  await api("clear", {});
  await refreshState();
  $("search").focus({ preventScroll: true });
});
for (const path of ["pause-all", "resume-all"]) $(path).onclick = attempt(async () => { await api(path, {}); await refreshState(); });
async function saveCookies(text) {
  $("cookie-error").hidden = true;
  try {
    await api("cookies", { text });
    await refreshState();
  } catch (error) {
    $("cookie-error").textContent = error.message;
    $("cookie-error").hidden = false;
  }
}
$("cookie-add").onclick = () => $("cookie-file").click();
$("cookie-file").onchange = async (event) => {
  const [file] = event.target.files;
  event.target.value = "";
  if (!file) return;
  if (file.size > 900000) { $("cookie-error").textContent = "Dosya çok büyük. Yalnızca gereken sitenin çerezlerini dışa aktar."; $("cookie-error").hidden = false; return; }
  await saveCookies(await file.text());
};
$("cookie-remove").onclick = async () => {
  if (await ask("Çerezleri sil", "Giriş gerektiren içerikler indirilemez olur.", [["yes", "Sil", "outline danger"]])) await saveCookies("");
};
let report = "";
$("diagnose").onclick = attempt(async () => {
  $("diagnose").disabled = true;
  try {
    const { rows, errors } = await api("diagnostics", {});
    const lines = [...rows, ...errors.map((error) => ["Son hata", error, false])];
    $("diagnostics").replaceChildren(...lines.map(([name, value, ok]) => el("li", { className: ok ? "" : "bad" }, el("b", { textContent: name + ": " }), value)));
    report = lines.map(([name, value, ok]) => `${ok ? "✓" : "✗"} ${name}: ${value}`).join("\n") + `\n${navigator.userAgent}\n3B sahne: ${{ ready: painter.worker ? "arka planda" : "ön planda", failed: "kapalı", new: "denenmedi", starting: "hazırlanıyor" }[painter.status]}, boyut ${pace.scale.toFixed(2)}, kare ${Math.round(pace.average)} ms ${painter.reason}`;
    $("diagnostics").hidden = $("copy-diagnostics").hidden = false;
  } finally {
    $("diagnose").disabled = false;
  }
});
$("copy-diagnostics").onclick = () => copy(report);
$("open-folder").onclick = attempt(() => (window.MediaShizuApp ? MediaShizuApp.openDownloads() : api("reveal", {})));

function fillSettings() {
  const form = $("settings-form").elements;
  const { folder, parallel, browser, tags, limit, connections, lists, wifi_only, hours } = state.settings;
  form.folder.value = folder || "";
  form.parallel.value = parallel || 2;
  form.browser.value = browser || "";
  form.limit.value = limit || 0;
  form.connections.value = connections || 8;
  form.tags.checked = Boolean(tags);
  form.lists.checked = Boolean(lists);
  form.wifi_only.checked = Boolean(wifi_only);
  form.timed.checked = Boolean(hours);
  if (hours) [form.from.value, form.until.value] = hours.split("-");
  $("hours").hidden = !hours;
  $("version").textContent = state.engine ? `MediaShizu ${state.version}, yt-dlp ${state.engine}` : "";
  $("settings-error").hidden = $("save-bar").hidden = true;
}
$("settings-form").elements.timed.addEventListener("change", (event) => { $("hours").hidden = !event.target.checked; });
// Adı olmayan alanlar ve tema hemen uygulanır, kaydetmek gerekmez.
$("settings-form").addEventListener("input", ({ target }) => { if (target.name && target.name !== "theme") $("save-bar").hidden = false; });
$("settings-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target.elements;
  try {
    await api("settings", { folder: form.folder.value, parallel: form.parallel.value, browser: form.browser.value, limit: form.limit.value, connections: form.connections.value, lists: form.lists.checked, wifi_only: form.wifi_only.checked,
      hours: form.timed.checked ? `${form.from.value}-${form.until.value}` : "", tags: form.tags.checked });
    await refreshState();
    fillSettings();
    toast("Kaydedildi", "Ayarların güncellendi.");
    document.querySelector('.bar nav a[href="#ayarlar"]').focus({ preventScroll: true });
  } catch (error) {
    $("settings-error").textContent = error.message;
    if (/klasör/i.test(error.message)) form.folder.focus();
    $("settings-error").hidden = false;
  }
});
function renderShare() {
  const info = state.share;
  $("share-info").hidden = !info;
  $("share-url").textContent = info ? info.url : "";
  $("share-code").textContent = info ? info.code : "";
  $("toggle-share").textContent = info ? "Bağlantıyı kes" : "Bağlantıyı aç";
}
$("toggle-share").onclick = async () => {
  $("share-error").hidden = true;
  try {
    await api("share", { on: !state.share });
    await refreshState();
  } catch (error) {
    $("share-error").textContent = error.message;
    $("share-error").hidden = false;
  }
};

$("login").addEventListener("cancel", (event) => event.preventDefault());
$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("login", { code: event.target.elements.code.value });
    $("login").close();
    showMessage();
    await refreshState();
  } catch (error) {
    $("login-error").textContent = error.message;
    $("login-error").hidden = false;
  }
});
attempt(refreshState)().then(showPage);
