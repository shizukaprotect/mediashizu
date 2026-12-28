/* Copyright (C) 2026 shizukaprotect
 * SPDX-License-Identifier: GPL-3.0-only */
"use strict";

const $ = (id) => document.getElementById(id);
const AUDIO = [["mp3-320", "MP3", "320 kbps"], ["mp3-192", "MP3", "192 kbps"], ["m4a", "M4A", () => t("result.small")]];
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
/** Motorun Türkçe yazısını seçili dilde gösterir; aslı "source" alanında kalır. */
function serverError(text) {
  const error = new Error(fromServer(text));
  error.source = text;
  return error;
}
const qualityName = (choice) => AUDIO_NAMES[choice] || (choice === "best" ? t("quality.best") : choice + "p");

/** Seçilen dili sayfayı yenilemeden uygular; kaydedilmemiş ayarlar ve yazılan bağlantı kaybolmaz. */
function changeLanguage() {
  applyLanguage();
  $("language").querySelector(`[value="${languageChoice()}"]`).checked = true;
  showRates();
  showNameExample();
  renderQuick();
  showMessage();
  for (const id of ["jobs", "recent-jobs"]) $(id).replaceChildren(); // satırlar yeni dilde baştan kurulur
  $("follows").dataset.key = $("presets").dataset.key = "";
  $("diagnostics").hidden = $("copy-diagnostics").hidden = true;
  if (!$("result").hidden) showResult(found);
  attempt(refreshState)();
}
$("language").addEventListener("change", (event) => { languageChoice(event.target.value); changeLanguage(); });
addEventListener("languagechange", () => { if (languageChoice() === "auto") changeLanguage(); });
$("language").querySelector(`[value="${languageChoice()}"]`).checked = true;

systemDark.addEventListener("change", applyTheme);
$("theme").addEventListener("change", (event) => { storage(event.target.value); applyTheme(); });
applyTheme();

function showPage() {
  const local = ["takip", "onayar", "telefon", "ayarlar"];
  let name = location.hash.slice(1);
  if (!["indir", "liste", ...local].includes(name) || (state.remote && local.includes(name))) name = "indir";
  document.querySelectorAll(".page").forEach((page) => { page.hidden = page.id !== name; });
  document.querySelectorAll(".bar nav a").forEach((link) => {
    if (link.hash === "#" + name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  document.body.dataset.page = name;
  closeMenu();
  if (["takip", "onayar", "telefon"].includes(name)) document.querySelector('.bar nav a[href="#ayarlar"]').setAttribute("aria-current", "page");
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
  top.close();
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
      headers: { "Content-Type": "application/json", "X-MediaShizu": "1", "X-MediaShizu-Language": language },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(t("error.unreachable"));
  }
  const data = await response.json();
  if (response.status === 401 && data.local) showMessage(fromServer(data.error));
  else if (response.status === 401 && !$("login").open) {
    $("login-form").reset();
    $("login-error").hidden = !state.remote; // daha önce bağlıysa bağlantı kapatılmıştır
    $("login-error").textContent = state.remote ? t("login.closed") : "";
    $("login").showModal();
  }
  if (!response.ok) throw data.error ? serverError(data.error) : new Error(t("error.unknown"));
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
    if ($("indir").hidden) { if (task !== refreshState) toast(t("news.failed"), error.message); }
    else showMessage(error.message);
  }
};

function bytes(value) {
  if (!value) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const power = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  const number = value / 1024 ** power;
  return formatNumber(number, { maximumFractionDigits: number < 10 && power > 1 ? 1 : 0 }) + " " + units[power];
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
  if (!/^\d+(:[0-5]?\d){0,2}$/.test(value)) throw new Error(t("result.bad-time"));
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
    $("ask-actions").replaceChildren(...[...options, ["", t(options.length && !detail ? "common.cancel" : "common.close"), "ghost"]].map(([value, label, look]) =>
      el("button", { className: look, textContent: label, onclick: () => { answer = value || null; $("ask").close(); } })));
    $("ask").onclose = () => resolve(answer);
    $("ask").showModal();
  });
}

$("licences").onclick = async ({ target }) => {
  if (!target.value) return;
  const text = await (await fetch("/lisans/" + target.value)).text();
  $("ask-detail").classList.add("long");
  await ask(target.textContent, t("about.licence"), [], text);
  $("ask-detail").classList.remove("long");
};

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast(t("copy.done"), t("copy.done-text"));
  } catch {
    toast(t("copy.failed"), t("copy.failed-text"));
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
        name, note ? el("small", { textContent: typeof note === "function" ? note() : note }) : ""))));
}

// ---------- ön ayarlar ----------
const HEIGHTS = ["2160", "1440", "1080", "720", "480", "360"];
const SUBTITLES = ["tr", "en", "de", "fr", "es", "it", "pt", "ru", "uk", "ar", "fa", "hi", "id", "ja", "ko", "zh", "az", "nl", "pl"];
const presets = () => state.presets || [];
const defaultPreset = () => presets().find((preset) => preset.default);
function languageName(code) {
  try { return new Intl.DisplayNames([locale()], { type: "language", fallback: "code" }).of(code); } catch { return code; }
}
/** Altyazı dili kutusu; bilinen dillerin dışında saklanmış bir seçim de listede görünür. */
function subtitleSelect(select, codes, chosen = "") {
  if (chosen && !codes.includes(chosen)) codes = [...codes, chosen];
  select.replaceChildren(el("option", { value: "", textContent: t("result.no-subtitles") }),
    ...codes.map((code) => el("option", { value: code, textContent: languageName(code) })));
  select.value = chosen;
  return select;
}
/** Seçimin isteğe yazılan bölümü; ses indirilirken altyazı eklenmez. */
const presetRequest = ({ choice, subtitle, tags, sponsors, extra }) => ({ choice, subtitle: AUDIO_NAMES[choice] ? null : subtitle || null, tags, sponsors, extra: extra || null });
let editedPreset = "";
function openPreset(preset, title = "preset.edit") {
  const form = $("preset-form").elements;
  editedPreset = preset.id || "";
  $("preset-title").textContent = t(title);
  const qualities = ["best", ...HEIGHTS];
  if (!AUDIO_NAMES[preset.choice] && !qualities.includes(preset.choice)) qualities.push(preset.choice);
  form.choice.replaceChildren(...[...qualities, ...Object.keys(AUDIO_NAMES)].map((value) => el("option", { value, textContent: qualityName(value) })));
  form.choice.value = preset.choice;
  subtitleSelect(form.subtitle, SUBTITLES, preset.subtitle || "");
  form.name.value = preset.name || "";
  form.tags.checked = Boolean(preset.tags);
  form.sponsors.checked = Boolean(preset.sponsors);
  form.extra.value = preset.extra || "";
  $("preset-extra").open = Boolean(preset.extra);
  form.default.checked = Boolean(preset.default);
  $("preset-subtitle").hidden = Boolean(AUDIO_NAMES[preset.choice]);
  $("preset-error").hidden = true;
  $("preset").showModal();
}
$("preset-form").elements.choice.onchange = ({ target }) => { $("preset-subtitle").hidden = Boolean(AUDIO_NAMES[target.value]); };
$("preset-cancel").onclick = () => $("preset").close();
$("preset-new").onclick = () => openPreset({ choice: remember("choice") || "1080", tags: state.settings.tags, sponsors: state.settings.sponsors }, "preset.new");
$("preset-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target.elements;
  try {
    await api("preset", { id: editedPreset, name: form.name.value, choice: form.choice.value, subtitle: form.subtitle.value, tags: form.tags.checked, sponsors: form.sponsors.checked, extra: form.extra.value, default: form.default.checked });
    $("preset").close();
    toast(t("preset.saved"), form.name.value.trim());
    await refreshState();
  } catch (error) {
    $("preset-error").textContent = error.message;
    $("preset-error").hidden = false;
  }
});
function renderPresets() {
  const key = JSON.stringify(presets());
  if ($("presets").dataset.key === key) return;
  $("presets").dataset.key = key;
  $("no-presets").hidden = presets().length > 0;
  renderQuick();
  drawChips();
  $("presets").replaceChildren(...presets().map((preset) => {
    const button = (label, onclick) => el("button", { className: "ghost", textContent: t(label), "aria-label": t("common.for", { label: t(label), title: preset.name }), onclick });
    const facts = [qualityName(preset.choice), preset.subtitle ? t("preset.subtitle-info", { language: languageName(preset.subtitle) }) : "",
      preset.tags ? t("preset.tags-info") : "", preset.sponsors ? t("preset.sponsors-info") : "", preset.extra ? t("preset.extra-info") : "", preset.default ? t("preset.default-info") : ""];
    return el("li", { className: "follow" },
      el("div", {}, el("p", { className: "job-title", textContent: preset.name }), el("p", { className: "job-info", textContent: facts.filter(Boolean).join(" · ") })),
      button("preset.change", () => openPreset(preset)),
      button("job.remove", attempt(async () => {
        if (!await ask(t("job.remove"), t("preset.remove-text", { name: preset.name }), [["yes", t("job.remove"), "outline danger"]])) return;
        await api("preset-remove", { id: preset.id });
        await refreshState();
      })));
  }));
}

let drawChips = () => {}; // sonuç açıkken eklenen ön ayar da düğme olur
let found = null; // gösterilen sonuç, dil değişince yeniden çizilir
function showResult(data) {
  found = data;
  const box = $("result");
  const isList = data.kind === "list";
  const hasVideo = isList || data.has_video;
  // Listedeki kaliteler üst sınırdır; ön ayarın daha yüksek sınırı da seçilebilmeli.
  const heights = isList ? [...new Set([...data.video, ...presets().map((preset) => Number(preset.choice)).filter(Boolean)])].sort((a, b) => b - a) : data.video;
  const levels = heights.map((level) => [level, level + "p", isList ? t("result.up-to") : bytes(data.sizes[level])]);
  const video = [["best", t("quality.best"), ""], ...levels];
  // İstenen kalite bu videoda yoksa ona en yakın alt kalite seçilir.
  const closest = (wanted) => {
    if (AUDIO_NAMES[wanted] || (wanted === "best" && hasVideo)) return wanted;
    if (Number(wanted) && hasVideo) return heights.find((level) => level <= Number(wanted)) ?? "best";
    return !hasVideo ? "mp3-320" : heights.includes(1080) ? 1080 : "best";
  };
  let picked = defaultPreset(); // seçili ön ayar
  const preferred = closest((picked || {}).choice ?? remember("choice"));
  const checks = [];

  const facts = isList
    ? [data.author, t("result.items", { n: data.items.length }), data.limited ? t("result.limited") : ""]
    : [data.author, clock(data.duration)];
  const about = el("div", {},
    el("h3", { textContent: data.named === false ? t("result.bulk") : data.title }),
    el("p", { className: "meta", textContent: facts.filter(Boolean).join(", ") }));
  if (data.has_list) {
    about.append(el("button", { className: "link", textContent: t("result.whole-list"), onclick: () => analyze(true) }));
  }
  box.replaceChildren(el("div", { className: "media" }, isList ? "" : cover(data.thumb), about));

  const start = el("button", { className: "primary", textContent: t("result.download") });
  const toggle = (label, checked, note) => {
    const input = el("input", { type: "checkbox", role: "switch", checked: Boolean(checked) });
    return [input, el("label", { className: "switch" }, input, el("span", {}, t(label), note ? el("small", { textContent: t(note) }) : ""))];
  };
  const [later, laterRow] = toggle("result.later", false);
  const at = el("input", { type: "time", value: remember("later") || "02:00", required: true });
  let nameStart = () => {
    start.textContent = later.checked && at.value ? t("result.download-at", { time: at.value }) : t("result.download");
    start.disabled = later.checked && !at.value;
  };
  if (isList) {
    const refresh = nameStart = () => {
      const count = checks.filter((check) => check.checked).length, timed = later.checked && at.value;
      start.textContent = timed ? t("result.download-items-at", { n: count, time: at.value }) : t("result.download-items", { n: count });
      start.disabled = !count || (later.checked && !at.value);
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
    box.append(el("ul", { className: "items" }, el("li", {}, el("label", {}, all, el("span", { textContent: t("result.select-all") }))), ...rows));
    refresh();
  }
  const chips = el("div", { className: "chips" }), chipRow = el("fieldset", {}, el("legend", { textContent: t("result.presets") }), chips);
  box.append(chipRow);
  if (hasVideo) box.append(choiceGroup(t("result.video"), video, preferred));
  box.append(choiceGroup(t("result.audio"), AUDIO, preferred));

  const extra = {};
  if (!isList && (data.duration || data.subtitles.length)) {
    const field = (label, input) => el("label", {}, el("span", { className: "tag", textContent: label }), input);
    const fields = [];
    if (data.duration) {
      extra.start = el("input", { type: "text", placeholder: "0:00" });
      extra.end = el("input", { type: "text", placeholder: clock(data.duration) });
      fields.push(field(t("result.clip-start"), extra.start), field(t("result.clip-end"), extra.end));
    }
    if (hasVideo && data.subtitles.length) {
      extra.subtitle = subtitleSelect(el("select"), data.subtitles);
      fields.push(field(t("result.subtitles"), extra.subtitle));
    }
    box.append(el("details", { className: "extras" }, el("summary", { textContent: t("result.extras") }), el("div", {}, ...fields)));
  }

  const formats = { video: null, audio: null };
  const { video: pictures = [], audio: sounds = [] } = data.formats || {};
  if (hasVideo && pictures.length + sounds.length > 1) {
    const choose = (rows, describeRow) => el("select", {}, el("option", { value: "", textContent: t("result.format-auto") }),
      ...rows.map((row) => el("option", { value: row.id, textContent: describeRow(row).filter(Boolean).join(" · ") })));
    formats.video = choose(pictures, (row) => [(row.side ? row.side + "p" : "") + (row.fps > 30 ? row.fps : ""), row.hdr ? "HDR" : "", row.codec, row.ext, bytes(row.size), row.sound ? t("result.format-sound") : ""]);
    formats.audio = choose(sounds, (row) => [row.codec, row.rate ? row.rate + " kbps" : "", row.language ? languageName(row.language) : "", row.ext, bytes(row.size)]);
    const field = (label, input) => el("label", {}, el("span", { className: "tag", textContent: t(label) }), input);
    box.append(el("details", { className: "extras formats" }, el("summary", { textContent: t("result.formats") }),
      el("div", {}, field("result.format-video", formats.video), field("result.format-audio", formats.audio), el("p", { className: "note", textContent: t("result.format-note") }))));
    formats.video.onchange = () => {
      // Kalite düğmesi seçilen görüntüyle aynı kalır.
      const { side } = pictures.find((row) => row.id === formats.video.value) || {};
      if (side) box.querySelector(`[name=choice][value="${side}"]`).checked = true;
      limitFormats();
    };
  }
  /** Yalnızca ses inerken görüntü, kendi sesi olan görüntüde de ses seçilemez. */
  function limitFormats() {
    if (!formats.video) return;
    formats.video.disabled = Boolean(AUDIO_NAMES[chosen()]);
    if (formats.video.disabled) formats.video.value = "";
    formats.audio.disabled = Boolean(pictures.find((row) => row.id === formats.video.value)?.sound);
    if (formats.audio.disabled) formats.audio.value = "";
  }
  function forgetPicture() {
    if (formats.video) formats.video.value = "";
    limitFormats();
  }

  const [tags, tagsRow] = toggle("set.tags", state.settings.tags);
  const [sponsors, sponsorsRow] = toggle("set.sponsors", state.settings.sponsors, "set.sponsors-note");
  sponsorsRow.hidden = !state.probe;
  if (isList) extra.subtitle = subtitleSelect(el("select"), SUBTITLES);
  const chosen = () => box.querySelector("[name=choice]:checked").value;
  // Ayarlar'dakiyle aynı olan seçim gönderilmez; bağlı telefon ayarları bilmez.
  const decide = (input, setting) => (picked ? input.checked : state.remote || input.checked === Boolean(setting) ? null : input.checked);
  const selection = () => ({ ...presetRequest({ choice: chosen(), subtitle: extra.subtitle?.value, extra: picked?.extra }), tags: decide(tags, state.settings.tags), sponsors: decide(sponsors, state.settings.sponsors) });
  const mark = (id) => { for (const chip of chips.children) chip.setAttribute("aria-pressed", String(chip.value === id)); };
  drawChips = () => {
    const pressed = chips.querySelector("[aria-pressed=true]")?.value;
    chips.replaceChildren(...presets().map((preset) => el("button", { type: "button", className: "outline", value: preset.id, textContent: preset.name, onclick: () => pick(preset) })));
    chipRow.hidden = !chips.children.length;
    mark(pressed);
  };
  box.onchange = ({ target }) => {
    if (target === later || target === at) return; // saat, ön ayarın parçası değildir
    mark(); // elle değiştirilen seçim artık ön ayarın aynısı değildir
    if (target.name === "choice") forgetPicture();
  };
  function pick(preset) {
    picked = preset;
    box.querySelector(`[name=choice][value="${closest(preset.choice)}"]`).checked = true;
    if (extra.subtitle) {
      const codes = isList ? [preset.subtitle] : data.subtitles; // "en" seçiliyken sitede yalnızca "en-GB" olabilir
      const code = preset.subtitle && (codes.find((one) => one === preset.subtitle) || codes.find((one) => one.startsWith(preset.subtitle + "-")));
      if (code && isList) subtitleSelect(extra.subtitle, SUBTITLES, code);
      else extra.subtitle.value = code || "";
    }
    tags.checked = preset.tags;
    sponsors.checked = preset.sponsors;
    forgetPicture();
    mark(preset.id);
  }
  if (!state.remote) {
    const save = el("button", { type: "button", className: "outline", textContent: t("result.save-preset"),
      onclick: () => openPreset({ choice: chosen(), subtitle: extra.subtitle?.value, tags: tags.checked, sponsors: sponsors.checked, extra: picked?.extra }, "preset.new") });
    const subtitles = isList ? el("label", {}, el("span", { className: "tag", textContent: t("preset.subtitle") }), extra.subtitle) : "";
    box.append(el("details", { className: "extras more-options" }, el("summary", { textContent: t("result.more") }), el("div", {}, subtitles, tagsRow, sponsorsRow, save)));
  }

  const laterBox = el("div", { className: "later", hidden: true },
    el("label", {}, el("span", { className: "tag", textContent: t("result.later-time") }), at), el("p", { className: "note", textContent: t("result.later-note") }));
  later.onchange = at.oninput = () => { laterBox.hidden = !later.checked; nameStart(); };
  box.append(laterRow, laterBox);

  start.onclick = attempt(async () => {
    const items = isList ? data.items.filter((_, index) => checks[index].checked) : [data];
    start.disabled = true;
    try {
      const choice = chosen();
      const request = {
        ...selection(),
        private: isPrivate(),
        video: formats.video?.value || null,
        audio: formats.audio?.value || null,
        group: isList && data.named !== false ? data.title : null,
        start: extra.start ? seconds(extra.start.value) : null,
        end: extra.end ? seconds(extra.end.value) : null,
        at: later.checked ? at.value : null,
        items: items.map(({ url, item, title, thumb }) => ({ url, item, title, thumb })),
      };
      remember("choice", choice);
      if (later.checked) remember("later", at.value);
      renderQuick();
      const { added, repeated } = await api("add", request);
      if (repeated && !added) {
        const again = await ask(t("add.repeated"), t("add.repeated-text"), [["yes", t("job.again"), "primary"]]);
        if (!again) return;
        const second = await api("add", { ...request, force: true });
        if (!second.added) toast(t("add.queued"), t("add.queued-text"));
      } else if (repeated) {
        toast(t("add.skipped", { n: repeated }), t("add.skipped-text"));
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
    const follow = el("button", { className: "outline follow-row", textContent: t("result.follow") });
    follow.onclick = attempt(async () => {
      follow.disabled = true;
      try {
        await api("follow", { url: data.url, ...selection() });
        toast(t("follow.started"), t("follow.started-text"));
        await refreshState();
        location.hash = "takip";
      } finally {
        follow.disabled = false;
      }
    });
    box.append(follow);
  }
  drawChips();
  if (picked) pick(picked);
  limitFormats();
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
      kind: "list", named: false, title: "", author: "", video: [1080, 720, 480, 360],
      items: links.map((url) => ({ url, title: url, thumb: "" })),
    });
  }
  return true;
}

// ---------- tek dokunuşla indirme ----------
const quickRequest = () => presetRequest(defaultPreset() || { choice: remember("choice") || "1080" });
/** Özel indirme anahtarı saklanmaz, sayfa yenilenince kapanır. */
const isPrivate = () => $("private").checked && !state.remote;
const quickName = () => defaultPreset()?.name || choiceName(quickRequest().choice);
const choiceName = (choice) => AUDIO_NAMES[choice] || (choice === "best" ? t("quick.best") : choice + "p");
function renderQuick() {
  $("hint").textContent = $("quick").checked
    ? t("quick.on", { quality: quickName() })
    : defaultPreset() ? t("quick.off-preset", { name: defaultPreset().name }) : t("quick.off");
}
$("quick").checked = remember("quick") === "1";
$("quick").onchange = () => { remember("quick", $("quick").checked ? "1" : "0"); renderQuick(); };
renderQuick();
async function quickAdd(url) {
  try {
    const { added } = await api("add", { items: [{ url, title: url, thumb: "" }], ...quickRequest(), private: isPrivate() });
    toast(t(added ? "quick.started" : "add.repeated"), quickName());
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
  button.textContent = t("link.getting");
  const started = Date.now();
  const tell = () => {
    const past = Math.round((Date.now() - started) / 1000);
    $("waiting-text").textContent = past < 4 ? t("link.looking") : t("link.waiting", { n: past });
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
    button.textContent = t("link.get");
    if (document.activeElement === document.body) button.focus({ preventScroll: true });
    if (!$("result").hidden && matchMedia("(pointer: coarse)").matches) $("result").scrollIntoView({ block: "start", behavior: "smooth" });
  }
}

// ---------- kuyruk ----------
/** Bugünse yalnızca saat, değilse günüyle birlikte. */
function moment(at) {
  const day = new Date(at * 1000), today = day.toDateString() === new Date().toDateString();
  return day.toLocaleString(locale(), { ...(today ? {} : { weekday: "long" }), hour: "2-digit", minute: "2-digit" });
}

function describe(job) {
  const quality = job.label ? fromServer(job.label) : qualityName(job.choice);
  const n = Math.floor(job.percent);
  const text = {
    queued: () => job.at ? t("job.wait-until", { time: moment(job.at) }) : t({ wifi: "job.wait-wifi", hours: job.now ? "job.queued" : "job.wait-hours" }[state.waiting] || "job.queued"),
    running: () => job.tool ? t("job.preparing-at", { n }) : job.note ? fromServer(job.note) : job.percent ? t("common.percent", { n }) : t("job.preparing"),
    processing: () => t("job.processing"),
    done: () => t(job.missing ? "job.missing" : "job.done"),
    paused: () => job.percent ? t("job.paused-at", { n }) : t("job.paused"),
    error: () => fromServer(job.error),
  }[job.status]?.();
  if (job.stopping) return t("job.pausing");
  const clip = job.clip ? t("job.clip", { start: clock(job.clip[0]) || "0:00", end: clock(job.clip[1]) || t("job.clip-end") }) : "";
  const details = job.status === "running" && !job.note && !job.tool
    ? [job.speed ? t("common.speed", { size: bytes(job.speed) }) : "", job.eta ? t("job.left", { time: clock(job.eta) }) : ""]
    : [job.status === "done" ? bytes(job.size) : "", job.files?.length > 1 ? t("job.parts", { n: job.files.length }) : ""];
  if (job.private) details.push(t("private.mark"));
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
  row.append(el("button", { className: "play", onclick: () => play(job), "aria-label": t("job.play", { title: job.title }) }, cover(job.thumb), icon),
    el("div", { className: "job-main" },
      el("p", { className: "job-title", textContent: job.title, title: job.title }),
      el("progress", { max: 100, "aria-label": job.title }),
      el("p", { className: "job-info" })),
    el("div", { className: "job-actions" }));
  return row;
}

function saveLink(job) {
  if (job.files?.length > 1) {
    return el("button", { className: "ghost", textContent: t("job.save"), onclick: async () => {
      const number = await ask(t("job.which-part"), job.title, job.files.map((_, index) => [String(index + 1), t("job.part", { n: index + 1 }), "outline"]));
      if (number) location.href = `/api/file?id=${job.id}&n=${number - 1}`;
    } });
  }
  return el("a", { className: "save", href: "/api/file?id=" + job.id, download: "", textContent: t("job.save") });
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
  menu.setAttribute("aria-label", t("job.more", { title }));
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
  const button = el("button", { className: "ghost more", "aria-label": t("job.more", { title: job.title }), "aria-haspopup": "menu", "aria-expanded": "false", onclick: () => {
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
  if (job.size > 200e6) return toast(t("share.too-big"), t("share.too-big-text"));
  const files = [];
  for (let number = 0; number < count; number++) {
    const response = await fetch(`/api/media?id=${job.id}&n=${number}`);
    if (!response.ok) throw new Error(t("share.unreadable"));
    const blob = await response.blob();
    files.push(new File([blob], (job.files?.[number] || job.path).split(/[\\/]/).pop(), { type: blob.type }));
  }
  try {
    await navigator.share({ files });
  } catch (error) {
    if (error.name !== "AbortError") toast(t("share.failed"), t("share.failed-text"));
  }
}

// ---------- atölye ----------
const TOOLS = [
  ["status", "studio.status", "studio.status-note", [30, 60, 90], "studio.seconds", 60],
  ["small", "studio.small", "studio.small-note", [8, 16, 25, 50], "studio.megabytes", 16],
  ["audio", "studio.audio", "studio.audio-note", [0], "", 0],
];
let studioJob = null;
function openStudio(job) {
  studioJob = job;
  $("studio-title").textContent = job.title;
  $("studio-error").hidden = true;
  $("studio-video").src = "/api/media?id=" + job.id;
  $("tiles").replaceChildren(...TOOLS.map(([value, name, note], index) =>
    el("label", {}, el("input", { type: "radio", name: "tool", value, checked: !index }), t(name), el("small", { textContent: t(note) }))));
  renderStudio();
  $("studio").showModal();
}
function renderStudio() {
  const [tool, name, , values, label, preset] = TOOLS.find(([value]) => value === document.querySelector("[name=tool]:checked").value);
  const options = [];
  if (values.length > 1) {
    options.push(el("div", { className: "segment", role: "radiogroup", "aria-label": t(name) }, ...values.map((value) =>
      el("label", {}, el("input", { type: "radio", name: "tool-value", value: String(value), checked: value === preset }), t(label, { n: value })))));
  }
  if (tool === "status") options.push(el("p", { className: "note", textContent: t("studio.status-hint") }));
  if (tool === "small") options.push(el("p", { className: "note", textContent: t("studio.small-hint") }));
  $("studio-options").replaceChildren(...options);
  $("studio-go").textContent = t(tool === "status" ? "studio.status-go" : name);
}
$("tiles").addEventListener("change", renderStudio);
$("studio-close").onclick = () => $("studio").close();
$("studio").addEventListener("close", () => { $("studio-video").removeAttribute("src"); $("studio-video").load(); });
$("studio-go").onclick = async () => {
  const tool = document.querySelector("[name=tool]:checked").value;
  $("studio-error").hidden = true;
  try {
    await api("make", { id: studioJob.id, tool, start: 0, value: Number(document.querySelector("[name=tool-value]:checked")?.value || 0) });
    $("studio").close();
    location.hash = "liste";
    await refreshState();
  } catch (error) {
    $("studio-error").textContent = error.message;
    $("studio-error").hidden = false;
  }
};

// ---------- oynatıcı ----------
const player = { job: null, part: 0, favorites: false, played: [] };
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
  const jobs = playable();
  if ($("order").value === "mix" && jobs.length > 1) {
    if (step < 0) return jobs.find((job) => job.id === player.played.at(-2)) || null;
    const fresh = jobs.filter((job) => !player.played.includes(job.id)), rest = fresh.length ? fresh : jobs.filter((job) => job.id !== player.job?.id);
    return rest[Math.floor(Math.random() * rest.length)];
  }
  const index = jobs.findIndex((job) => job.id === player.job?.id);
  return index < 0 ? null : jobs[index + step] || null;
}
function play(job, part = 0) {
  job = state.jobs.find((fresh) => fresh.id === job.id) || job; // satır eski kaydı tutuyor olabilir
  savePlace();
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
  video.src = "/api/media?id=" + job.id + (part ? "&n=" + part : "");
  $("previous").disabled = part === 0 && !neighbour(-1);
  $("next").disabled = part === parts - 1 && !neighbour(1);
  if (!$("player").open) $("player").showModal();
  if ("mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: job.title, artist: "MediaShizu", artwork: [{ src: "/icon-512.png", sizes: "512x512" }] });
  const music = Boolean(AUDIO_NAMES[job.choice]) && stage.open();
  if (!music) $("stage").hidden = true;
  $("player").classList.toggle("music", music);
  $("player").classList.toggle("sound", !music && Boolean(AUDIO_NAMES[job.choice]) && !video.poster);
  showOptions();
  video.play().catch(() => { /* otomatik oynatma kapalı olabilir */ });
}
/** Kapalıyken de hangi seçeneklerin açık olduğu düğmede görünür. */
function showOptions() {
  const chosen = (id) => $(id).selectedOptions[0].textContent;
  const active = [
    $("rate").value === "1" ? "" : chosen("rate"),
    { mix: t("player.shuffle"), one: t("player.repeat-short") }[$("order").value],
  ].filter(Boolean);
  $("options-hint").textContent = active.length ? " · " + active.join(", ") : "";
}
$("player-options").addEventListener("change", showOptions);
function step(direction) {
  const part = player.part + direction;
  if (part >= 0 && part < (player.job?.files?.length || 1)) return play(player.job, part);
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
  $("video").playbackRate = $("video").defaultPlaybackRate = Number($("rate").value);
}
/** "0,75x" yazılışı dile göre değişir. */
function showRates() {
  for (const option of $("rate").options) option.textContent = formatNumber(Number(option.value)) + "x";
}
showRates();
$("rate").onchange = applyRate;
$("order").onchange = () => {
  player.played = player.job ? [player.job.id] : [];
  $("previous").disabled = !neighbour(-1);
  $("next").disabled = !neighbour(1);
};
$("video").onloadedmetadata = () => {
  applyRate();
  const place = player.part ? 0 : places()[player.job?.id];
  if (place && place < $("video").duration - 20) $("video").currentTime = place;
};
$("video").onpause = savePlace;
$("video").onended = () => {
  if ($("order").value === "one") { $("video").currentTime = 0; return $("video").play(); }
  step(1);
};
$("video").onerror = () => {
  if (!$("video").getAttribute("src")) return;
  $("video").hidden = true;
  $("player-error").hidden = false;
};

/** Müzik çalarken Shizu'nun yüzdüğü sahne. */
const stage = {
  frame: 0, last: 0, time: 0, failed: false, drawing: false,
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
  },
  tick(now) {
    this.frame = 0;
    if (this.failed || $("stage").hidden || !$("player").open) return;
    this.frame = requestAnimationFrame((next) => this.tick(next));
    const gap = this.last ? now - this.last : 33;
    if (gap < 8) return;
    this.last = now;
    if (!ocean.still.matches) this.time += Math.min(gap, 100) / 1000;
    if (this.drawing || !pace.free(now)) return;
    this.drawing = true;
    const look = { ...world(), time: this.time, progress: .5, closed: +(this.time % 4.3 > 4.15) };
    painter.paint($("stage"), ...pace.size($("stage")), look).then((drawn) => {
      this.drawing = false;
      if (drawn) pace.note(now, drawn.spent);
    });
  },
};

$("close-player").onclick = () => $("player").close();
$("player").addEventListener("close", () => { savePlace(); $("player-options").open = false; player.job = null; $("video").removeAttribute("src"); $("video").load(); });

async function removeDone(job) {
  const answer = await ask(t("job.remove"), job.title, [["remove", t("job.remove-entry"), "outline"], ...(state.remote ? [] : [["delete-file", t("job.remove-file"), "outline danger"]])]);
  if (!answer) return;
  await api(answer, { id: job.id });
  await refreshState();
}

async function downloadAgain({ url, item, title, thumb, choice, clip, subtitle, tags, video, audio, sponsors, extra, group, private: hidden }) {
  await api("add", { items: [{ url, item, title, thumb }], choice, start: clip?.[0], end: clip?.[1], subtitle, tags, video, audio, sponsors, extra, group, private: hidden, force: true });
  await refreshState();
}

async function showDetail(job) {
  const error = fromServer(job.error), detail = fromServer(job.detail);
  const answer = await ask(t("job.detail-title"), error, [["copy", t("common.copy"), "primary"]], detail);
  if (answer) await copy(`${error}\n${detail}`);
}

function updateRow(row, job) {
  row.querySelector(".play").disabled = job.status !== "done" || job.missing;
  if (row.querySelector(".job-title").textContent !== job.title) row.querySelector(".job-title").textContent = job.title;
  const bar = row.querySelector("progress");
  bar.hidden = !ACTIVE.includes(job.status) && job.status !== "paused";
  bar.value = job.status === "processing" ? 100 : job.percent;
  row.querySelector(".job-info").textContent = describe(job);
  const look = job.missing ? "missing" : job.status + (job.status === "queued" ? (job.at ? "later" : state.waiting || "") : "") + (job.fav ? " fav" : "");
  if (row.dataset.look === look) return; // düğmeler odak kaybetmesin
  row.dataset.look = look;
  row.dataset.status = job.missing ? "missing" : job.status;
  const action = (label, path) => el("button", {
    className: "ghost", textContent: label, "aria-label": t("common.for", { label, title: job.title }),
    onclick: attempt(async () => {
      if (path === "reveal" && window.MediaShizuApp) return MediaShizuApp.openFile(job.path);
      await api(path, { id: job.id }); await refreshState();
    }),
  });
  const button = (label, onclick) => el("button", {
    className: "ghost", textContent: label, "aria-label": t("common.for", { label, title: job.title }), onclick: attempt(onclick),
  });
  let actions, heart = null;
  if (job.status === "queued") actions = [action(t(job.at || state.waiting === "hours" ? "job.start-now" : "job.first"), "first"), action(t("job.pause"), "pause")];
  else if (ACTIVE.includes(job.status)) actions = [action(t("job.pause"), "pause")];
  else if (job.missing) actions = [...(job.tool ? [] : [button(t("job.again"), () => downloadAgain(job))]), action(t("job.remove"), "remove")];
  else if (job.status === "done") {
    actions = [state.remote ? saveLink(job) : canShare ? button(t("job.share"), () => share(job)) : action(t("job.show"), "reveal")];
    if (!job.tool && !AUDIO_NAMES[job.choice]) actions.push(button(t("job.convert"), () => openStudio(job)));
    if (canShare && !state.remote && !window.MediaShizuApp) actions.push(action(t("job.show"), "reveal"));
    actions.push(button(t("job.remove"), () => removeDone(job)));
    heart = button("", async () => {
      await api("favorite", { id: job.id, on: !job.fav });
      await refreshState();
      row.querySelector(".heart")?.focus();
    });
    heart.classList.add("heart");
    heart.setAttribute("aria-label", t("job.favorite", { title: job.title }));
    heart.setAttribute("aria-pressed", String(Boolean(job.fav)));
    heart.append(symbol("i-heart"));
  }
  else {
    actions = [action(t(job.status === "paused" ? "job.resume" : "job.retry"), "retry"), action(t("job.remove"), "remove")];
    if (job.detail) actions.splice(1, 0, button(t("job.detail"), () => showDetail(job)));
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
  const words = $("search").value.trim().toLocaleLowerCase(locale());
  const shown = jobs.filter((job) => FILTERS[filter](job) && job.title.toLocaleLowerCase(locale()).includes(words));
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
  $("empty-text").textContent = t(!jobs.length ? "list.empty" : filter === "fav" && !words ? "list.no-favorites" : "list.no-match");
  $("count").textContent = t(jobs.length > 180 ? "list.count-full" : "list.count", { shown: shown.length, total: jobs.length });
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
    toast(t("news.many", { n: finished.length }), finished.map((job) => job.title).join(", ").slice(0, 120));
    jobs = jobs.filter((job) => job.status !== "done");
  }
  for (const job of jobs) {
    if (job.status === "paused") continue;
    const good = job.status === "done";
    const title = job.tool ? t(good ? "news.tool-done" : "news.tool-error", { label: fromServer(job.label) }) : t(good ? "news.done" : "news.error");
    toast(title, job.title);
    if (canNotify && document.hidden && $("notify").checked) new Notification(title, { body: job.private ? "" : job.title, icon: "/icon-192.png" });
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

/** Shizu'nun gökyüzü: gün doğumu ve batımı saate ve mevsime göre değişir. */
function world(moment = new Date()) {
  const month = moment.getMonth(), date = moment.getDate(), hour = moment.getHours() + moment.getMinutes() / 60;
  if (remember("sky") === "theme") return { day: +(document.documentElement.dataset.theme === "light"), warm: 0 };
  const summer = -Math.cos((month + date / 31 + .3) / 12 * 2 * Math.PI); // -1 kış ortası, 1 yaz ortası
  const rise = 6.9 - 1.3 * summer, set = 19.1 + 1.4 * summer;
  const ease = (from, to) => { const x = Math.min(1, Math.max(0, (hour - from) / (to - from))); return x * x * (3 - 2 * x); };
  const day = ease(rise - .7, rise + .7) * (1 - ease(set - .7, set + .7));
  return { day, warm: 4 * day * (1 - day) };
}
$("three").checked = remember("three") !== "0";
$("three").onchange = () => { remember("three", $("three").checked ? "1" : "0"); location.reload(); };
$("sky").value = remember("sky") === "theme" ? "theme" : "real";
$("sky").onchange = () => { remember("sky", $("sky").value); };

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
      await this.scene.prepare();
      return true;
    } catch (error) {
      this.reason = String(error);
      return false;
    }
  },
  send(message) {
    if (!this.worker) return Promise.resolve({ ok: false });
    return new Promise((done) => {
      const id = ++this.last;
      this.jobs.set(id, done);
      this.worker.postMessage({ id, ...message });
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
  },
  /** Tuvale çizer; olmazsa null döner. */
  async paint(canvas, width, height, options, strips = 1) {
    if (!width || !height || !await this.begin() || this.status !== "ready") return null;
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
    if (this.bad > 10) { this.bad = 0; painter.reason = t("check.scene-slow"); painter.stop(); }
  },
  size(canvas) {
    const ratio = Math.min(devicePixelRatio || 1, 2) * this.scale;
    return [Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio)];
  },
};

$("pool").onclick = () => ocean.poke();
setTimeout(() => painter.begin(), 300); // ilk indirmede beklenmesin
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
    $("pool-text").textContent = t(speed ? "pool.active-speed" : "pool.active", { n: active.length, size: bytes(speed) });
    $("pool-percent").textContent = t("common.percent", { n: Math.floor(percent) });
    pool.hidden = false;
    ocean.set(percent / 100, false);
  } else if (batch.size) {
    batch.clear();
    if (!counted.length) { pool.hidden = true; return; } // hepsi duraklatıldı veya başarısız oldu
    pool.classList.add("party");
    pool.style.setProperty("--done", 1);
    $("pool-text").textContent = counted.length > 1 ? t("pool.done-many", { n: counted.length }) : t("pool.done");
    $("pool-percent").textContent = t("common.percent", { n: 100 });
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
    const quality = qualityName(item.choice);
    const when = new Date(item.checked * 1000).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const check = el("button", { className: "ghost", textContent: t("follow.check"), "aria-label": t("common.for", { label: t("follow.check"), title: item.title }) });
    check.onclick = attempt(async () => {
      check.disabled = true;
      check.textContent = t("follow.checking");
      try {
        const { added } = await api("check-follow", { id: item.id });
        toast(added ? t("follow.found", { n: added }) : t("follow.nothing"), item.title);
      } catch (error) {
        toast(t("follow.failed"), error.message);
      }
      $("follows").dataset.key = "";
      await refreshState();
    });
    const stop = el("button", { className: "ghost", textContent: t("follow.leave"), "aria-label": t("common.for", { label: t("follow.leave-title"), title: item.title }), onclick: attempt(async () => {
      if (!await ask(t("follow.leave-title"), item.title, [["yes", t("follow.leave-title"), "outline danger"]])) return;
      await api("unfollow", { id: item.id });
      await refreshState();
    }) });
    return el("li", { className: "follow" + (item.error ? " bad" : "") },
      el("div", {}, el("p", { className: "job-title", textContent: item.title }),
        el("p", { className: "job-info", textContent: item.error ? fromServer(item.error) : t("follow.info", { quality, n: item.added, when }) })), check, stop);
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
  const { private_done: finished } = state;
  const before = new Map(state.jobs.map((job) => [job.id, job.status]));
  try {
    state = await api("state");
    for (const job of state.jobs) job.title = fallbackTitle(job.title);
    for (const item of state.follows || []) item.title = fallbackTitle(item.title, true);
    announce(state.jobs.filter((job) => ACTIVE.includes(before.get(job.id)) && !ACTIVE.includes(job.status)));
    if (state.private_done > finished) { // liste artık bilmediği için ayrıca haber verilir
      toast(t("private.done"), t("private.done-text"));
      if (canNotify && document.hidden && $("notify").checked) new Notification(t("private.done"), { icon: "/icon-192.png" });
    }
    document.querySelectorAll("[data-local]").forEach((node) => { node.hidden = state.remote; });
    document.querySelectorAll("[data-desktop]").forEach((node) => { node.hidden = Boolean(state.android); });
    document.querySelectorAll("[data-android]").forEach((node) => { node.hidden = !state.android; });
    document.querySelectorAll("[data-probe]").forEach((node) => { node.hidden = state.probe !== false; });
    document.querySelectorAll("form [name=sponsors]").forEach((node) => { node.disabled = state.probe === false && !node.checked; }); // açık kalmışsa kapatılabilsin
    $("paste").hidden = !(window.MediaShizuApp || navigator.clipboard?.readText);
    if (state.remote) setHealth("ok", t("health.connected"));
    else if (!state.ffmpeg) setHealth("bad", t("health.ffmpeg"));
    else if (!state.js) setHealth("bad", t("health.js"));
    else if (state.waiting === "wifi") setHealth("bad", t("health.wifi"));
    else setHealth("ok", t("health.ready"));
    $("cookie-state").textContent = state.cookies ? t("cookie.sites", { sites: state.cookies.join(", ") }) : t("cookie.none");
    $("cookie-remove").hidden = !state.cookies;
    active = render();
    updatePool();
    renderShare();
    renderFollows();
    renderPresets();
  } catch (error) {
    setHealth("bad", t("health.offline"));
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
  } catch { return showMessage(t("link.clipboard-failed")); }
  if (!takeLinks(text)) showMessage(t("link.none-clipboard"));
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
  if (!takeLinks(event.dataTransfer.getData("text/uri-list") || event.dataTransfer.getData("text"))) showMessage(t("link.none-dropped"));
});

$("notify-row").hidden = !canNotify;
try { $("notify").checked = canNotify && Notification.permission === "granted" && localStorage.getItem("mediashizu-notify") === "1"; } catch { /* saklama kapalı */ }
$("notify").onchange = async () => {
  if ($("notify").checked && await Notification.requestPermission() !== "granted") {
    $("notify").checked = false;
    toast(t("set.notify-denied"), t("set.notify-denied-text"));
  }
  try { localStorage.setItem("mediashizu-notify", $("notify").checked ? "1" : "0"); } catch { /* saklama kapalı */ }
};
$("quit").onclick = attempt(async () => {
  if (state.jobs.some((job) => ACTIVE.includes(job.status)) && !confirm(t("quit.ask"))) return;
  await api("quit", {});
  clearTimeout(timer);
  setHealth("bad", t("health.closed"));
  toast(t("quit.done"), t("quit.done-text"));
  setTimeout(() => (window.MediaShizuApp ? MediaShizuApp.close() : window.close()), 800);
});
$("clear").onclick = attempt(async () => {
  const count = state.jobs.filter((job) => job.status === "done" && !job.fav).length;
  const answer = await ask(t("list.clear"), t("list.clear-text", { n: count }), [["yes", t("list.clear-yes"), "outline"]]);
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
  if (file.size > 900000) { $("cookie-error").textContent = t("cookie.too-big"); $("cookie-error").hidden = false; return; }
  await saveCookies(await file.text());
};
$("cookie-remove").onclick = async () => {
  if (await ask(t("cookie.remove"), t("cookie.remove-text"), [["yes", t("cookie.remove-yes"), "outline danger"]])) await saveCookies("");
};
let report = "";
$("diagnose").onclick = attempt(async () => {
  $("diagnose").disabled = true;
  try {
    const { rows, errors } = await api("diagnostics", {});
    const lines = [...rows.map(([name, value, ok]) => [fromServer(name), fromServer(value), ok]), ...errors.map((error) => [t("check.last-error"), fromServer(error), false])];
    $("diagnostics").replaceChildren(...lines.map(([name, value, ok]) => el("li", { className: ok ? "" : "bad" }, el("b", { textContent: name + ": " }), value)));
    report = lines.map(([name, value, ok]) => `${ok ? "✓" : "✗"} ${name}: ${value}`).join("\n") + `\n${navigator.userAgent}\n` + t("check.scene", {
      status: t({ ready: painter.worker ? "check.scene-back" : "check.scene-front", failed: "check.scene-off", new: "check.scene-new", starting: "check.scene-starting" }[painter.status]),
      size: formatNumber(pace.scale, { maximumFractionDigits: 2 }), n: Math.round(pace.average), reason: fromServer(painter.reason.replace(/^Error: /, "")),
    });
    $("diagnostics").hidden = $("copy-diagnostics").hidden = false;
  } finally {
    $("diagnose").disabled = false;
  }
});
$("copy-diagnostics").onclick = () => copy(report);
$("open-folder").onclick = attempt(() => (window.MediaShizuApp ? MediaShizuApp.openDownloads() : api("reveal", {})));

/** Seçilen ad ve klasör düzenini gösterir; kalıbı motorun kendisi üretir. */
function showNameExample() {
  const { names, folders } = $("settings-form").elements, { examples } = state;
  if (!examples) return;
  const path = [examples.folders[folders.value], examples.names[names.value]].filter(Boolean).join("/");
  $("name-example").textContent = t("set.example", { path: fill(path, { title: t("set.example-title"), uploader: t("set.example-uploader") }) });
}
for (const name of ["names", "folders"]) $("settings-form").elements[name].addEventListener("change", showNameExample);

function fillSettings() {
  const form = $("settings-form").elements;
  const { folder, parallel, browser, tags, limit, connections, lists, wifi_only, hours, names, folders, sponsors } = state.settings;
  form.folder.value = folder || "";
  form.parallel.value = parallel || 2;
  form.browser.value = browser || "";
  form.limit.value = limit || 0;
  form.connections.value = connections || 8;
  form.tags.checked = Boolean(tags);
  form.lists.checked = Boolean(lists);
  form.names.value = names || "title";
  form.folders.value = folders || "";
  showNameExample();
  form.sponsors.checked = Boolean(sponsors);
  form.wifi_only.checked = Boolean(wifi_only);
  form.timed.checked = Boolean(hours);
  if (hours) [form.from.value, form.until.value] = hours.split("-");
  $("hours").hidden = !hours;
  $("version").textContent = state.engine ? `MediaShizu ${state.version}, yt-dlp ${state.engine}` : "";
  $("settings-error").hidden = $("save-bar").hidden = true;
}
$("settings-form").elements.timed.addEventListener("change", (event) => { $("hours").hidden = !event.target.checked; });
// Adı olmayan alanlar, tema ve dil hemen uygulanır, kaydetmek gerekmez.
$("settings-form").addEventListener("input", ({ target }) => { if (target.name && !["theme", "language"].includes(target.name)) $("save-bar").hidden = false; });
$("discard").onclick = () => {
  fillSettings();
  document.querySelector('.bar nav a[href="#ayarlar"]').focus({ preventScroll: true });
};
$("settings-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target.elements;
  try {
    await api("settings", { folder: form.folder.value, parallel: form.parallel.value, browser: form.browser.value, limit: form.limit.value, connections: form.connections.value, lists: form.lists.checked, names: form.names.value, folders: form.folders.value, sponsors: form.sponsors.checked, wifi_only: form.wifi_only.checked,
      hours: form.timed.checked ? `${form.from.value}-${form.until.value}` : "", tags: form.tags.checked });
    await refreshState();
    fillSettings();
    toast(t("set.saved"), t("set.saved-text"));
    document.querySelector('.bar nav a[href="#ayarlar"]').focus({ preventScroll: true });
  } catch (error) {
    $("settings-error").textContent = error.message;
    if (/klasör/i.test(error.source)) form.folder.focus();
    $("settings-error").hidden = false;
  }
});
function renderShare() {
  const info = state.share;
  $("share-info").hidden = !info;
  $("share-url").textContent = info ? info.url : "";
  $("share-code").textContent = info ? info.code : "";
  $("toggle-share").textContent = t(info ? "phone.close" : "phone.open");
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
