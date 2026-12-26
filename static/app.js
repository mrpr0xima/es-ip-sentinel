"use strict";
const $ = (id) => document.getElementById(id),
  root = $("content"),
  dialog = $("editor"),
  form = $("editor-form");
const NS = "http://www.w3.org/2000/svg";
// Local, dependency-free line icons. Lucide-style icon names; no CDN, no font.
const iconPaths = {
  gear: [
    "M10 2h4l.5 3.1 2.2 1.3 2.9-1.1 2 3.4-2.4 2v2.6l2.4 2-2 3.4-2.9-1.1-2.2 1.3L14 22h-4l-.5-3.1-2.2-1.3-2.9 1.1-2-3.4 2.4-2v-2.6l-2.4-2 2-3.4 2.9 1.1 2.2-1.3L10 2Z",
    "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  ],
  "trash-2": [
    "M3 6h18",
    "M8 6V3h8v3",
    "M5 6l1 15h12l1-15",
    "M10 10v7",
    "M14 10v7",
  ],
  clock: ["M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z", "M12 7v5l3 2"],
  "shield-check": [
    "M12 22s8-3 8-10V5l-8-3-8 3v7c0 7 8 10 8 10Z",
    "m9 12 2 2 4-4",
  ],
  "panel-left": ["M3 4h18v16H3z", "M9 4v16", "m14 9-3 3 3 3"],
  "layout-dashboard": [
    "M3 3h7v7H3z",
    "M14 3h7v12h-7z",
    "M3 14h7v7H3z",
    "M14 19h7v2h-7z",
  ],
  network: [
    "M9 3h6v6H9z",
    "M3 15h6v6H3z",
    "M15 15h6v6h-6z",
    "M12 9v3H6v3",
    "M12 12h6v3",
  ],
  server: [
    "M3 3h18v7H3z",
    "M3 14h18v7H3z",
    "M7 7h.01",
    "M7 17h.01",
    "M11 7h6",
    "M11 17h6",
  ],
  history: ["M3 12a9 9 0 1 1 2.5 6.3", "M3 4v8h8", "M12 7v5l3 2"],
  activity: ["M2 12h4l3-8 5 16 3-8h5"],
  moon: ["M20.9 13.35A9 9 0 0 1 10.65 3.1 9 9 0 1 0 20.9 13.35Z"],
  sun: [
    "M12 2v2",
    "M12 20v2",
    "m4.93 4.93 1.42 1.42",
    "m17.65 17.65 1.42 1.42",
    "M2 12h2",
    "M20 12h2",
    "m4.93 19.07 1.42-1.42",
    "m17.65 6.35 1.42-1.42",
    "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  ],
  "refresh-cw": [
    "M20 7a9 9 0 0 0-15-2L3 8",
    "M3 3v5h5",
    "M4 17a9 9 0 0 0 15 2l2-3",
    "M21 21v-5h-5",
  ],
  pencil: ["m16 3 5 5", "M4 15 16 3l5 5L9 20l-6 1Z"],
  play: ["m8 5 12 7-12 7Z"],
  pause: ["M9 5v14", "M15 5v14"],
  plus: ["M12 5v14", "M5 12h14"],
  upload: ["M12 3v12", "m8 11 4 4 4-4", "M8 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-4"],
  scan: ["M15 6h6", "M18 3v6", "M18.766 12.926a8 8 0 1 1-6.519-9.828", "m21 21-4.34-4.34"],

  "brush-cleaning": [
    "m16 22-1-4",
    "M19 14a1 1 0 0 0 1-1v-1a2 2 0 0 0-2-2h-3a1 1 0 0 1-1-1V4a2 2 0 0 0-4 0v5a1 1 0 0 1-1 1H6a2 2 0 0 0-2 2v1a1 1 0 0 0 1 1",
    "M19 14H5l-1.973 6.767A1 1 0 0 0 4 22h16a1 1 0 0 0 .973-1.233z",
    "m8 22 1-4",
  ],
  search: ["m21 21-4.34-4.34", "M19 11a8 8 0 1 0-16 0 8 8 0 1 0 16 0Z"],
  "flask-conical": [
    "M9 3h6",
    "M10 3v6l-6 11a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1L14 9V3",
    "M7 15h10",
  ],
  settings: [
    "M4 6h16",
    "M4 12h16",
    "M4 18h16",
    "M8 3v6",
    "M16 9v6",
    "M10 15v6",
  ],
  "list-plus": ["M3 6h12", "M3 12h12", "M3 18h8", "M18 14v8", "M14 18h8"],
  "external-link": ["M13 5h6v6", "m19 5-9 9", "M19 13v6H5V5h6"],
  "chevron-down": ["m6 9 6 6 6-6"],
  "chevron-right": ["m9 6 6 6-6 6"],
  "chevron-left": ["m15 6-6 6 6 6"],
  check: ["m5 12 4 4 10-10"],
  "check-check": ["m3 12 4 4 9-9", "m12 16 2 2 7-8"],
  x: ["m6 6 12 12", "M18 6 6 18"],
  save: ["M4 3h13l4 4v14H3V3z", "M7 3v6h9V3", "M7 21v-8h10v8"],
  "alert-triangle": ["M12 3 2 21h20L12 3Z", "M12 9v4", "M12 17h.01"],
  "circle-check": ["M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z", "m8 12 3 3 5-6"],
  "shield-alert": [
    "M12 22s8-3 8-10V5l-8-3-8 3v7c0 7 8 10 8 10Z",
    "M12 8v4",
    "M12 16h.01",
  ],
  globe: [
    "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
    "M3 12h18",
    "M12 3c5 4 5 14 0 18",
    "M12 3c-5 4-5 14 0 18",
  ],
  "arrow-left-to-line": ["M4 4v16", "m12 6-6 6 6 6", "M7 12h13"],
};
function icon(name) {
  const s = document.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.7",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  }))
    s.setAttribute(k, v);
  for (const d of iconPaths[name] || iconPaths["activity"]) {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    s.append(p);
  }
  return s;
}
document
  .querySelectorAll("[data-icon]")
  .forEach((n) => n.append(icon(n.dataset.icon)));
const pages = {
  dashboard: ["Дашборд", "Репутація IP та працездатність джерел"],
  ips: ["IP-адреси", "Моніторинг адрес і деталі DNSBL"],
  providers: ["Провайдери", "DNSBL-списки, контрольні тести та правила"],
  history: ["Історія", "Результати перевірок і події"],
  events: ["Історія", "Результати перевірок і події"],
  settings: ["Налаштування", ""],
};
const S = {
  page: "dashboard",
  snapshot: {
    providers: [],
    blocklists: [],
    settings: [],
    codes: [],
    ips: [],
    stats: {},
  },
  details: new Map(),
  loadingPage: false,
  tab: "providers",
  search: "",
  status: "all",
  ipFilter: "",
  ipExact: "",
  listFilter: "",
  before: "",
  history: [],
  events: [],
  requestId: 0,
  loadId: 0,
  editor: null,
  expandedIps: new Set(),
  collapsedProviders: new Set(),
  loadingRows: false,
  notificationDraft: null,
  notificationConfig: null,
  notificationLoading: false,
  notificationSaving: false,
  notificationDirty: false,
  notificationError: null,
};
const statusText = {
  listed: "У списку",
  not_listed: "Чистий",
  unknown: "Невідомо",
  provider_error: "Помилка провайдера",
  transport_error: "Помилка DNS",
  config_error: "Помилка конфігурації",
  healthy: "Працює",
  failed: "Тест не пройдено",
  not_configured: "Тест не задано",
  status_change: "Зміна статусу",
  check_error: "Помилка перевірки",
  check_recovered: "Відновлено",
  critical: "Критичний",
  warning: "Попередження",
  info: "Інформаційний",
};
const tones = {
  listed: "bad",
  not_listed: "good",
  provider_error: "warn",
  transport_error: "warn",
  config_error: "warn",
  healthy: "good",
  failed: "bad",
  critical: "bad",
  warning: "warn",
  info: "info",
  check_error: "warn",
  check_recovered: "good",
  status_change: "info",
};
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined && text !== null) n.textContent = String(text);
  return n;
}
function append(parent, ...children) {
  for (const ch of children.flat())
    if (ch !== null && ch !== undefined)
      parent.append(
        ch instanceof Node ? ch : document.createTextNode(String(ch)),
      );
  return parent;
}
function btn(title, fn, ico, opts = {}) {
  const b = el(
    "button",
    `button ${opts.primary ? "primary" : ""} ${opts.small ? "small" : ""} ${opts.text ? "" : "icon-button"} ${opts.className || ""}`,
  );
  b.type = "button";
  b.title = title;
  b.setAttribute("aria-label", title);
  b.disabled = !!opts.disabled;
  if (ico) b.append(icon(ico));
  if (opts.text) b.append(document.createTextNode(title));
  b.addEventListener("click", fn);
  return b;
}
function badge(status, label) {
  return el(
    "span",
    `badge ${tones[status] || ""}`,
    label || statusText[status] || status || "—",
  );
}
function date(value) {
  return value
    ? new Date(value).toLocaleString("uk-UA", {
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";
}
function primary(a, b) {
  return append(
    el("div"),
    el("div", "cell-primary", a),
    b ? el("div", "cell-sub", b) : null,
  );
}
function actions(...nodes) {
  return append(el("div", "action-row"), ...nodes);
}
function panel(title, body, buttons = []) {
  return append(
    el("section", "panel"),
    append(el("div", "panel-header"), el("h2", "", title), actions(...buttons)),
    body,
  );
}
function table(headers, rows, empty = "Немає даних") {
  if (!rows.length) return el("div", "empty", empty);
  const t = el("table"),
    head = el("thead"),
    hr = el("tr"),
    body = el("tbody");
  headers.forEach((h) => hr.append(el("th", "", h)));
  head.append(hr);
  for (const row of rows) {
    if (row instanceof Node) {
      body.append(row);
      continue;
    }
    const tr = el("tr");
    row.forEach((c) => tr.append(append(el("td"), c)));
    body.append(tr);
  }
  return append(el("div", "table-wrap"), append(t, head, body));
}
function message(text, error = false) {
  const n = $("notice");
  n.className = `notice${error ? " error" : ""}`;
  n.textContent = text;
  n.hidden = false;
  clearTimeout(message.timer);
  message.timer = setTimeout(() => (n.hidden = true), 6500);
}
// Browser HTTP cache revalidates the catalog using the standard ETag response.
async function api(path, method = "GET", body) {
  const opts = { method, headers: { Accept: "application/json" } };
  if (method === "GET") opts.cache = "no-cache";
  if (body !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const r = await fetch("/api" + path, opts),
    data = await r
      .json()
      .catch(() => ({ error: "Некоректна відповідь сервера" }));
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}
function connection(ok) {
  const a = $("connection"),
    label = ok ? "API та PostgreSQL доступні" : "API недоступний";
  a.className = `connection ${ok ? "ok" : "fail"}`;
  a.title = label;
  a.setAttribute("aria-label", label);
}
function readPrefs(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
function writePrefs(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const label =
    theme === "dark" ? "Увімкнути світлу тему" : "Увімкнути темну тему";
  $("theme-icon").replaceChildren(icon(theme === "dark" ? "moon" : "sun"));
  $("theme-toggle").title = label;
  $("theme-toggle").setAttribute("aria-label", label);
  writePrefs("ip-sentinel-theme", theme);
}
setTheme(readPrefs("ip-sentinel-theme", "dark") === "light" ? "light" : "dark");
$("theme-toggle").addEventListener("click", () =>
  setTheme(
    document.documentElement.dataset.theme === "dark" ? "light" : "dark",
  ),
);
function setSidebar(expanded) {
  document.querySelector(".shell").classList.toggle("expanded", expanded);
  $("toggle-sidebar").classList.toggle("open", expanded);
  $("toggle-sidebar").setAttribute("aria-expanded", String(expanded));
  $("toggle-sidebar").title = expanded ? "Згорнути меню" : "Розгорнути меню";
  $("toggle-sidebar").setAttribute("aria-label", $("toggle-sidebar").title);
  writePrefs("ip-sentinel-sidebar", expanded ? "expanded" : "compact");
}
setSidebar(readPrefs("ip-sentinel-sidebar", "compact") === "expanded");
$("toggle-sidebar").addEventListener("click", () =>
  setSidebar(!document.querySelector(".shell").classList.contains("expanded")),
);
function saveRoute(push = false) {
  const q = new URLSearchParams();
  if (S.page === "providers" && S.tab !== "providers") q.set("tab", S.tab);
  if (["history", "events"].includes(S.page)) {
    if (S.ipFilter) q.set("ip", S.ipFilter);
    if (S.ipExact) q.set("ipId", S.ipExact);
    if (S.listFilter) q.set("list", S.listFilter);
    if (S.before) q.set("before", S.before);
  }
  const hash = "#" + S.page + (q.size ? "?" + q : "");
  if (location.hash !== hash) {
    if (push) history.pushState(null, "", hash);
    else history.replaceState(null, "", hash);
  }
}
function readRoute() {
  const [page, query = ""] = location.hash.slice(1).split("?"),
    q = new URLSearchParams(query);
  S.page = Object.hasOwn(pages, page) ? page : "dashboard";
  S.tab = ["providers", "settings", "codes"].includes(q.get("tab"))
    ? q.get("tab")
    : "providers";
  S.ipFilter = q.get("ip") || "";
  S.ipExact = q.get("ipId") || "";
  S.listFilter = q.get("list") || "";
  S.before = q.get("before") || "";
  S.search = "";
  S.status = "all";
  openPage();
}
function openPage() {
  ++S.requestId;
  S.loadingRows = false;
  if (["history", "events"].includes(S.page)) S[S.page] = [];
  updatePage();
  if (S.page === "settings") {
    ++S.loadId;
    S.loadingPage = false;
    render();
    if (!S.notificationDraft) loadNotificationSettings();
    return;
  }
  root.replaceChildren(el("div", "empty", "Завантаження…"));
  load();
}
function updatePage() {
  for (const b of document.querySelectorAll(".nav[data-page]")) {
    const active =
      b.dataset.page === S.page ||
      (S.page === "events" && b.dataset.page === "history");
    b.classList.toggle("active", active);
    if (active) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  $("page-title").textContent = pages[S.page][0];
  $("page-description").textContent = pages[S.page][1];
}
function navigate(page, options = {}) {
  S.page = page;
  S.search = "";
  S.status = "all";
  S.before = "";
  S.ipFilter = options.ip || "";
  S.ipExact = options.ipId || "";
  S.listFilter = options.list || "";
  if (page === "providers") S.tab = options.tab || "providers";
  saveRoute(true);
  openPage();
}
window.addEventListener("popstate", readRoute);
window.addEventListener("hashchange", () => {
  const target = location.hash.slice(1).split("?")[0];
  if (target !== S.page) readRoute();
});
document
  .querySelectorAll(".nav[data-page]")
  .forEach((b) => b.addEventListener("click", () => navigate(b.dataset.page)));
$("brand-home").addEventListener("click", () => navigate("dashboard"));
// Health and badge are lightweight and independent of the currently open page.
let heartbeatRunning = false;
async function heartbeat() {
  if (document.hidden || heartbeatRunning) return;
  heartbeatRunning = true;
  try {
    await api("/health");
    connection(true);
    await refreshUnread();
  } catch (e) {
    connection(false);
  } finally {
    heartbeatRunning = false;
  }
}
async function refreshUnread() {
  const data = await api("/events/unread-count");
  S.snapshot.stats.unread_events = data.unread_events;
  $("event-count").textContent = data.unread_events || "";
  $("event-count").hidden = !data.unread_events;
}
function attachHealth(catalog, health) {
  const byId = new Map(health.map((h) => [h.id, h]));
  return {
    ...catalog,
    blocklists: catalog.blocklists.map((b) => ({
      ...b,
      ...(byId.get(b.id) || {}),
    })),
  };
}
function editingPage() {
  const active = document.activeElement;
  return (
    dialog.open ||
    !!(
      active &&
      root.contains(active) &&
      (active.matches("input,textarea,select") || active.isContentEditable)
    )
  );
}
async function load(quiet = false) {
  if (quiet && (document.hidden || editingPage() || S.loadingPage)) return;
  if (S.page === "settings") {
    if (!quiet && !S.notificationDirty) await loadNotificationSettings(true);
    return;
  }
  const token = ++S.loadId,
    page = S.page,
    tab = S.tab;
  S.loadingPage = true;
  try {
    let data = {};
    if (page === "dashboard") {
      const [catalog, dashboard, health] = await Promise.all([
        api("/catalog"),
        api("/dashboard"),
        api("/blocklist-health"),
      ]);
      data = { ...attachHealth(catalog, health), ...dashboard };
    } else if (page === "ips") {
      const [catalog, ips] = await Promise.all([api("/catalog"), api("/ips")]);
      data = { ...catalog, ips };
    } else if (page === "providers") {
      if (tab === "providers") {
        const [catalog, health] = await Promise.all([
          api("/providers"),
          api("/blocklist-health"),
        ]);
        data = attachHealth(catalog, health);
      } else {
        const [catalog, rows] = await Promise.all([
          api("/catalog"),
          api(tab === "settings" ? "/provider-settings" : "/response-codes"),
        ]);
        data = { ...catalog, [tab]: rows };
      }
    } else {
      data = await api("/catalog");
    }
    if (token !== S.loadId || page !== S.page || tab !== S.tab) return;
    S.snapshot = {
      ...S.snapshot,
      ...data,
      stats: { ...S.snapshot.stats, ...(data.stats || {}) },
    };
    connection(true);
    $("last-refresh").textContent = new Date().toLocaleTimeString("uk-UA", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    if (["history", "events"].includes(page)) {
      await loadRows();
    } else if (!dialog.open && (!quiet || !editingPage())) {
      render();
      if (page === "dashboard" || page === "ips") {
        const open = S.snapshot.ips.filter((i) =>
          S.expandedIps.has(String(i.id)),
        );
        await Promise.all(open.map((i) => loadIpDetails(i.id, true)));
      }
    }
  } catch (e) {
    if (token !== S.loadId) return;
    connection(false);
    if (!quiet) {
      message(e.message, true);
      root.replaceChildren(
        el("div", "empty", "Не вдалося оновити дані. Спробуйте ще раз."),
      );
    }
  } finally {
    if (token === S.loadId) S.loadingPage = false;
  }
}
$("refresh").addEventListener("click", () =>
  S.page === "settings"
    ? S.notificationDirty && !confirm("Скасувати незбережені зміни?")
      ? null
      : loadNotificationSettings(true)
    : (load(), heartbeat()),
);
const pending = new Set();
async function mutate(path, body, success) {
  if (pending.has(path)) return;
  pending.add(path);
  try {
    const r = await api(path, "POST", body);
    message(typeof success === "function" ? success(r) : success);
    await load();
    if (path.startsWith("/events/")) {
      await refreshUnread();
      if (["history", "events"].includes(S.page)) renderKeepingFocus();
    }
    return r;
  } catch (e) {
    message(e.message, true);
    return null;
  } finally {
    pending.delete(path);
  }
}
const manualChecks = new Map();
function queue(path) {
  const result = mutate(path, undefined, (r) =>
    r.queued
      ? `Поставлено в чергу: ${r.queued}`
      : "Немає активних сумісних списків або IP",
  );
  const match = path.match(/^\/ips\/(\d+)\/check(?:\?|$)/);
  if (match)
    result.then((r) => {
      if (r?.queued) followManualCheck(match[1]);
    });
  return result;
}
// Only an explicit single-IP action polls a small progress endpoint, not a full page.
function followManualCheck(id) {
  const ticket = Symbol(),
    finish = () => {
      if (manualChecks.get(id) === ticket) manualChecks.delete(id);
    };
  manualChecks.set(id, ticket);
  let attempts = 0;
  const poll = async () => {
    if (manualChecks.get(id) !== ticket) return;
    if (document.hidden || !["dashboard", "ips"].includes(S.page)) {
      finish();
      return;
    }
    try {
      const { pending } = await api(`/ips/${id}/progress`);
      if (manualChecks.get(id) !== ticket) return;
      if (!pending) {
        finish();
        await load();
        message("Ручну чергу оброблено. Перевірте актуальні статуси.");
        return;
      }
      if (++attempts < 60) {
        setTimeout(poll, 2000);
        return;
      }
      finish();
      message("Перевірка триває у фоні. Оновіть дані пізніше.");
    } catch (e) {
      finish();
      message(
        "Не вдалося отримати стан ручної перевірки; завдання залишається в черзі.",
        true,
      );
    }
  };
  poll();
}
function options(select, items, selected) {
  for (const [value, label] of items) {
    const o = el("option", "", label);
    o.value = String(value);
    select.append(o);
  }
  select.value = String(selected ?? "");
  return select;
}
function selector(items, value, change, label) {
  const x = options(el("select"), items, value);
  if (label) x.setAttribute("aria-label", label);
  x.addEventListener("change", () => change(x.value));
  return x;
}
function findIp(id) {
  return S.snapshot.ips.find((x) => String(x.id) === String(id));
}
function findList(id) {
  return S.snapshot.blocklists.find((x) => String(x.id) === String(id));
}
function findProvider(id) {
  return S.snapshot.providers.find((x) => String(x.id) === String(id));
}
function listName(id) {
  const b = findList(id);
  return b ? `${b.provider_name} · ${b.name}` : "—";
}
function activeList(b) {
  return !!(b?.enabled && findProvider(b.provider_id)?.enabled);
}
function activeState(s) {
  return (
    s.monitoring_active ??
    !!(
      activeList(findList(s.blocklist_id)) &&
      findIp(s.ip_id)?.enabled &&
      !findIp(s.ip_id)?.archived_at
    )
  );
}
function searchMatch(...values) {
  return (
    !S.search ||
    values.some((v) =>
      String(v ?? "")
        .toLowerCase()
        .includes(S.search.toLowerCase()),
    )
  );
}
function searchBox(placeholder) {
  const i = el("input");
  i.placeholder = placeholder;
  i.setAttribute("aria-label", placeholder);
  i.value = S.search;
  i.type = "search";
  i.id = "main-search";
  i.addEventListener("input", () => {
    S.search = i.value;
    const pos = i.selectionStart;
    render();
    const n = $("main-search");
    if (n) {
      n.focus();
      try {
        n.setSelectionRange(pos, pos);
      } catch {}
    }
  });
  return i;
}
function metric(label, value, sub, tone = "", ico = "activity") {
  return append(
    el("div", `metric ${tone}`),
    append(el("div", "metric-label"), label, icon(ico)),
    el("strong", "", value),
    el("div", "sub", sub),
  );
}
function render() {
  if (S.page === "settings") {
    root.replaceChildren();
    renderNotifications();
    return;
  }
  if (!S.snapshot) return;
  root.replaceChildren();
  if (S.page === "dashboard") renderDashboard();
  else if (S.page === "ips") renderIps();
  else if (S.page === "providers") renderProviders();
  else renderHistory();
}
function errors(s) {
  return (
    s.last_result_type && !["listed", "not_listed"].includes(s.last_result_type)
  );
}
function stateBadge(s) {
  return append(
    el("div", "badge-stack"),
    badge(s.current_status),
    !activeState(s) ? badge("unknown", "Моніторинг вимкнено") : null,
    errors(s) ? badge(s.last_result_type) : null,
  );
}
function safeDelist(b, ip) {
  const template = b?.delisting_url;
  if (!template) return null;
  try {
    const u = new URL(template.replaceAll("{ip}", encodeURIComponent(ip)));
    if (
      !["https:", "http:"].includes(u.protocol) ||
      u.username ||
      u.password ||
      u.href.includes("%7B") ||
      u.href.includes("%7D")
    )
      return null;
    return u.href;
  } catch {
    return null;
  }
}
function delistLink(listId, ip) {
  const url = safeDelist(findList(listId), ip);
  if (!url) return null;
  const a = el("a", "button icon-button small link-icon");
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.title = "Відкрити сторінку делістингу";
  a.setAttribute("aria-label", a.title);
  a.append(icon("external-link"));
  return a;
}
function listingCodes(s) {
  return s.current_status === "listed"
    ? s.listing_codes?.length
      ? s.listing_codes
      : s.last_result_type === "listed"
        ? s.codes || []
        : []
    : s.codes || [];
}
function detailsFor(ip, states) {
  const d = el("div", "detail-list");
  for (const s of states) {
    const b = findList(s.blocklist_id),
      codes = listingCodes(s),
      item = el("div", "detail-item");
    const left = append(
      el("div"),
      primary(listName(s.blocklist_id), b?.endpoint),
      stateBadge(s),
      el(
        "div",
        "cell-sub",
        `Остання спроба: ${date(s.last_checked_at)} · підтверджено: ${date(s.last_success_at)}`,
      ),
      s.error_message ? el("div", "error-text", s.error_message) : null,
    );
    const act = actions(
      activeState(s)
        ? btn(
            "Перевірити IP у цьому списку",
            () => queue(`/ips/${ip.id}/check?blocklist_id=${s.blocklist_id}`),
            "scan",
            { small: true },
          )
        : null,
      btn(
        "Історія IP у цьому списку",
        () =>
          navigate("history", {
            ip: ip.ip_address,
            ipId: String(ip.id),
            list: String(s.blocklist_id),
          }),
        "history",
        { small: true },
      ),
      s.current_status === "listed"
        ? delistLink(s.blocklist_id, ip.ip_address)
        : null,
    );
    append(item, left, act);
    if (codes.length) {
      const list = el("div", "detail-codes");
      for (const c of codes)
        list.append(
          append(
            el("div", "detail-code"),
            el("span", "mono", c.code),
            badge(c.severity, c.name),
            c.description ? el("span", "", c.description) : null,
          ),
        );
      item.append(list);
    } else if (s.current_status === "listed")
      item.append(
        el(
          "div",
          "cell-sub",
          "Попередній підтверджений код відсутній у даних історії.",
        ),
      );
    d.append(item);
  }
  return d;
}
function aggregate(ip) {
  return {
    listed: ip.listed_count || 0,
    activeListed: ip.active_listed_count || 0,
    err: ip.error_count || 0,
    clean: ip.clean_count || 0,
    expected: ip.expected_count || 0,
    active: ip.enabled && !ip.archived_at,
  };
}
async function loadIpDetails(id, quiet = false) {
  const key = String(id),
    old = S.details.get(key);
  if (old?.loading) {
    if (!quiet) render();
    return;
  }
  const entry = { rows: old?.rows, loading: true, error: null };
  S.details.set(key, entry);
  if (!quiet && S.expandedIps.has(key)) render();
  try {
    entry.rows = await api(`/ips/${id}/details`);
  } catch (e) {
    entry.error = e.message;
  } finally {
    entry.loading = false;
    if (
      ["dashboard", "ips"].includes(S.page) &&
      S.snapshot.ips.some((i) => String(i.id) === key) &&
      S.expandedIps.has(key) &&
      !dialog.open &&
      (!quiet || !editingPage())
    )
      render();
  }
}
function ipRows(ips, attention = false) {
  const rows = [];
  for (const ip of ips) {
    const a = aggregate(ip),
      key = String(ip.id),
      opened = S.expandedIps.has(key),
      sum = el("div", "badge-stack");
    if (a.activeListed)
      sum.append(badge("listed", `У списках: ${a.activeListed}`));
    if (a.listed > a.activeListed)
      sum.append(badge("unknown", `Призупинені: ${a.listed - a.activeListed}`));
    if (a.err) sum.append(badge("warning", `Помилки: ${a.err}`));
    if (a.active && a.expected > 0 && a.clean === a.expected && !a.err)
      sum.append(badge("not_listed", "Чистий"));
    else if (!a.activeListed && !a.err)
      sum.append(
        badge(
          "unknown",
          !a.active
            ? "Вимкнено"
            : !a.expected
              ? "Немає активних списків"
              : "Очікує перевірки",
        ),
      );
    const expand = btn(
      opened ? "Згорнути деталі" : "Розкрити деталі DNSBL",
      () => {
        if (opened) {
          S.expandedIps.delete(key);
          render();
        } else {
          S.expandedIps.add(key);
          loadIpDetails(ip.id);
        }
      },
      opened ? "chevron-down" : "chevron-right",
      { small: true, disabled: !ip.state_count && !opened },
    );
    expand.setAttribute("aria-expanded", String(opened));
    const label = append(
      el("div", "status-summary"),
      expand,
      append(
        el("div"),
        el("div", "ip-address", ip.ip_address),
        el(
          "div",
          "cell-sub",
          ip.hostname ||
            (ip.ptr_requested_at && a.active
              ? "PTR очікує"
              : ip.ptr_checked_at
                ? "PTR не збережено"
                : "PTR не перевірявся"),
        ),
      ),
    );
    const tr = el("tr"),
      ac = actions(
        btn("Редагувати IP", () => edit("ip", ip), "pencil", { small: true }),
        btn(
          "Історія IP",
          () => navigate("history", { ip: ip.ip_address, ipId: String(ip.id) }),
          "history",
          { small: true },
        ),
        a.active
          ? btn(
              "Перевірити IP за всіма активними списками",
              () => queue(`/ips/${ip.id}/check`),
              "search",
              { small: true },
            )
          : null,
        a.active && !ip.hostname
          ? btn(
              ip.ptr_checked_at ? "Повторити PTR-пошук" : "Знайти PTR",
              () =>
                mutate(`/ips/${ip.id}/ptr`, undefined, (r) =>
                  r.queued ? "PTR поставлено в чергу" : "Немає роботи для PTR",
                ),
              "globe",
              { small: true },
            )
          : null,
      );
    for (const cell of [
      label,
      ip.description || "—",
      sum,
      date(ip.last_checked_at),
      ac,
    ])
      tr.append(append(el("td"), cell));
    rows.push(tr);
    if (opened) {
      const detail = el("tr", "detail-row"),
        td = el("td"),
        entry = S.details.get(key);
      td.colSpan = 5;
      const box = el("div", "details-panel");
      if (entry?.error)
        box.append(
          append(
            el("div", "error-text"),
            entry.error,
            btn("Повторити", () => loadIpDetails(ip.id), "refresh-cw", {
              small: true,
            }),
          ),
        );
      else if (!entry?.rows)
        box.append(el("div", "empty", "Завантаження деталей…"));
      else {
        const sorted = [...entry.rows].sort(
          (x, y) =>
            Number(y.current_status === "listed") -
              Number(x.current_status === "listed") ||
            Number(errors(y)) - Number(errors(x)),
        );
        const shown = attention
          ? sorted.filter((s) => s.current_status === "listed" || errors(s))
          : sorted;
        box.append(
          shown.length
            ? detailsFor(ip, shown)
            : el("div", "empty", "Немає результатів."),
        );
      }
      td.append(box);
      detail.append(td);
      rows.push(detail);
    }
  }
  return rows;
}
function renderDashboard() {
  const d = S.snapshot;
  root.append(
    append(
      el("div", "metrics"),
      metric(
        "Активні IP",
        d.active_ips ?? 0,
        `${d.blocklists.filter(activeList).length} активних списків`,
        "",
        "network",
      ),
      metric(
        "IP у списках",
        d.listed_ips ?? 0,
        "Останній підтверджений статус",
        d.listed_ips ? "alert" : "",
        "shield-alert",
      ),
      metric(
        "IP з помилками",
        d.error_ips ?? 0,
        "Остання спроба",
        d.error_ips ? "warning" : "",
        "alert-triangle",
      ),
      metric(
        "Перевірок за 24 год",
        d.stats.checks_today ?? 0,
        "Усі результати",
        "",
        "activity",
      ),
    ),
  );
  const recent = d.stats.recent || [],
    chart = el("div", "panel-body chart"),
    max = Math.max(1, ...recent.map((r) => Number(r.total)));
  if (!recent.length)
    chart.append(
      el("div", "empty", "Графік з’явиться після перших перевірок."),
    );
  else
    recent.forEach((r) => {
      const p = el("progress");
      p.max = max;
      p.value = Number(r.total);
      p.title = `${r.total} перевірок, ${r.listed} у списках, ${r.errors} помилок`;
      chart.append(
        append(
          el("div", "chart-row"),
          el(
            "span",
            "",
            new Date(r.hour).toLocaleTimeString("uk-UA", {
              hour: "2-digit",
              minute: "2-digit",
            }),
          ),
          p,
          el("span", "", r.total),
        ),
      );
    });
  const health = el("div", "panel-body health-list");
  for (const b of d.blocklists.filter(activeList))
    health.append(
      append(
        el("div", "summary-line"),
        primary(b.name, b.provider_name),
        badge(b.health_status || "unknown"),
      ),
    );
  if (!health.children.length)
    health.append(el("div", "empty", "Немає активних списків"));
  root.append(
    append(
      el("div", "overview-grid"),
      panel("Перевірки за 24 години", chart),
      panel("Стан активних джерел", health, [
        btn("Провайдери", () => navigate("providers"), "server", {
          small: true,
        }),
      ]),
    ),
  );
  const attention = d.ips;
  root.append(
    panel(
      "IP, що потребують уваги",
      table(
        ["IP / hostname", "Опис", "Статус", "Остання спроба", "Дії"],
        ipRows(attention, true),
        "Підтверджених проблем немає. Не всі адреси можуть бути перевірені.",
      ),
      [btn("Усі IP", () => navigate("ips"), "network", { small: true })],
    ),
  );
}
function renderIps() {
  const d = S.snapshot;
  root.append(
    append(
      el("div", "toolbar"),
      searchBox("IP, hostname, опис"),
      selector(
        [
          ["all", "Усі статуси"],
          ["listed", "У списках"],
          ["errors", "З помилками"],
          ["active", "Активні"],
          ["archived", "Архів"],
        ],
        S.status,
        (v) => {
          S.status = v;
          render();
        },
        "Статус IP",
      ),
      el("div", "fill"),
      btn("Імпорт IP", () => edit("bulk"), "upload"),
      btn("Додати IP", () => edit("ip"), "plus", { primary: true }),
    ),
  );
  const ips = d.ips.filter((i) => {
    const a = aggregate(i);
    return (
      searchMatch(i.ip_address, i.hostname, i.description) &&
      {
        all: true,
        listed: a.listed > 0,
        errors: a.err > 0,
        active: a.active,
        archived: !!i.archived_at,
      }[S.status]
    );
  });
  root.append(
    panel(
      `IP-адреси · ${ips.length}`,
      table(
        ["IP / hostname", "Опис", "Статус", "Остання спроба", "Дії"],
        ipRows(ips),
        "Додайте IP або змініть фільтр.",
      ),
    ),
  );
}
function tabs(items, active, change) {
  return append(
    el("div", "tabs"),
    ...items.map(([key, label]) => {
      const b = el("button", `tab${active === key ? " active" : ""}`, label);
      b.type = "button";
      b.addEventListener("click", () => change(key));
      return b;
    }),
  );
}
function toggleButton(type, model) {
  const title = model.enabled ? "Призупинити" : "Увімкнути";
  return btn(
    title + " " + (type === "provider" ? "провайдера" : "список"),
    () =>
      mutate(
        `/${type === "provider" ? "providers" : "blocklists"}/${model.id}/enabled`,
        { enabled: !model.enabled },
        model.enabled ? "Призупинено" : "Увімкнено",
      ),
    model.enabled ? "pause" : "play",
    { small: true, className: model.enabled ? "toggle-on" : "toggle-off" },
  );
}
function renderProviders() {
  const d = S.snapshot;
  root.append(
    tabs(
      [
        ["providers", "Провайдери та DNSBL-списки"],
        ["settings", "Налаштування"],
        ["codes", "Коди відповідей"],
      ],
      S.tab,
      (t) => {
        S.tab = t;
        S.search = "";
        saveRoute(true);
        openPage();
      },
    ),
  );
  const type = { providers: "provider", settings: "setting", codes: "code" }[
    S.tab
  ];
  root.append(
    append(
      el("div", "toolbar"),
      searchBox("Пошук"),
      el("div", "fill"),
      btn(
        type === "provider"
          ? "Додати провайдера"
          : type === "setting"
            ? "Додати налаштування"
            : "Додати код",
        () => edit(type),
        "plus",
        { primary: true },
      ),
    ),
  );
  if (S.tab === "providers") {
    let count = 0;
    for (const p of d.providers) {
      const lists = d.blocklists.filter((b) => b.provider_id === p.id),
        matches = searchMatch(p.name, p.slug, p.description),
        shown = matches
          ? lists
          : lists.filter((b) => searchMatch(b.name, b.endpoint, b.description));
      if (!matches && !shown.length) continue;
      count++;
      const closed = S.collapsedProviders.has(String(p.id));
      const expand = btn(
        closed ? "Розгорнути списки" : "Згорнути списки",
        () => {
          if (closed) S.collapsedProviders.delete(String(p.id));
          else S.collapsedProviders.add(String(p.id));
          render();
        },
        closed ? "chevron-right" : "chevron-down",
        { small: true },
      );
      expand.setAttribute("aria-expanded", String(!closed));
      const head = append(
        el("div", "provider-heading"),
        append(
          el("div", "provider-left"),
          expand,
          append(el("div", "provider-icon"), icon("server")),
          append(
            el("div"),
            append(
              el("div", "provider-meta"),
              el("span", "provider-name", p.name),
              badge(
                p.enabled ? "healthy" : "unknown",
                p.enabled ? "Активний" : "На паузі",
              ),
            ),
            el(
              "div",
              "provider-description",
              `${p.slug} · ${lists.filter(activeList).length}/${lists.length} активних списків`,
            ),
          ),
        ),
        actions(
          toggleButton("provider", p),
          btn("Редагувати провайдера", () => edit("provider", p), "pencil", {
            small: true,
          }),
          btn(
            "Перевірити всі IP за списками провайдера",
            () => {
              if (
                confirm(
                  "Поставити всі активні IP у чергу за активними списками цього провайдера?",
                )
              )
                queue(`/providers/${p.id}/check`);
            },
            "scan",
            { small: true, disabled: !lists.some(activeList) },
          ),
          btn(
            "Додати DNSBL-список",
            () => edit("blocklist", { provider_id: p.id }),
            "list-plus",
            { small: true },
          ),
          btn(
            "Додати налаштування провайдера",
            () => edit("setting", { provider_id: p.id }),
            "settings",
            { small: true },
          ),
        ),
      );
      const card = append(el("section", "provider-card"), head);
      if (!closed) {
        const rows = shown.map((b) => [
          append(
            el("div", "provider-endpoint"),
            primary(b.name),
            el("div", "mono cell-sub", b.endpoint),
          ),
          b.target_type === "ip" ? "IPv4 / IPv6" : b.target_type,
          `${b.interval_seconds / 60} хв`,
          append(
            el("div"),
            badge(b.health_status || "unknown"),
            el("div", "cell-sub", date(b.health_checked_at)),
          ),
          badge(
            activeList(b) ? "healthy" : "unknown",
            activeList(b)
              ? "Активний"
              : b.enabled
                ? "Провайдер на паузі"
                : "На паузі",
          ),
          actions(
            toggleButton("blocklist", b),
            btn("Редагувати список", () => edit("blocklist", b), "pencil", {
              small: true,
            }),
            btn(
              "Перевірити всі IP у цьому списку",
              () => {
                if (confirm("Поставити всі активні IP у чергу за цим DNSBL?"))
                  queue(`/blocklists/${b.id}/check`);
              },
              "scan",
              { small: true, disabled: !activeList(b) },
            ),
            btn(
              "Контрольний тест DNSBL",
              () => {
                if (confirm("Виконати контрольний DNS-запит до провайдера?"))
                  mutate(
                    `/blocklists/${b.id}/test`,
                    undefined,
                    (r) => `${statusText[r.status] || r.status}: ${r.message}`,
                  );
              },
              "flask-conical",
              { small: true },
            ),
            btn(
              "Додати код відповіді",
              () => edit("code", { blocklist_id: b.id }),
              "plus",
              { small: true },
            ),
          ),
        ]);
        card.append(
          append(
            el("div", "provider-body"),
            table(
              ["Список / зона", "IP", "Інтервал", "Контроль", "Стан", "Дії"],
              rows,
              "Списків немає.",
            ),
          ),
        );
      }
      root.append(card);
    }
    if (!count) root.append(el("div", "empty", "Провайдерів не знайдено."));
  } else if (S.tab === "settings")
    root.append(
      panel(
        "Налаштування провайдерів",
        table(
          ["Провайдер", "Ключ", "Значення", "Дії"],
          d.settings
            .filter((s) =>
              searchMatch(findProvider(s.provider_id)?.name, s.key),
            )
            .map((s) => [
              findProvider(s.provider_id)?.name || "—",
              el("span", "mono", s.key),
              s.secret
                ? badge("info", "Приховано")
                : el("span", "mono", JSON.stringify(s.value)),
              btn(
                "Редагувати налаштування",
                () => edit("setting", s),
                "pencil",
                { small: true },
              ),
            ]),
          "Немає налаштувань.",
        ),
      ),
    );
  else
    root.append(
      panel(
        "Коди відповідей",
        table(
          [
            "DNSBL",
            "Тип / код",
            "Назва",
            "Інтерпретація",
            "Критичність",
            "Сповіщення",
            "Дії",
          ],
          d.codes
            .filter((c) =>
              searchMatch(
                listName(c.blocklist_id),
                c.code,
                c.name,
                c.description,
              ),
            )
            .map((c) => [
              listName(c.blocklist_id),
              primary(c.response_type.toUpperCase(), c.code),
              primary(c.name, c.description),
              badge(c.result_type),
              badge(c.severity),
              c.enabled ? (c.notify ? "Так" : "Ні") : "Вимкнено",
              btn("Редагувати код", () => edit("code", c), "pencil", {
                small: true,
              }),
            ]),
        ),
      ),
    );
}
async function loadRows() {
  if (!S.snapshot) return;
  const token = ++S.requestId,
    page = S.page,
    q = new URLSearchParams({ limit: "100" });
  if (S.ipExact) q.set("ip_id", S.ipExact);
  else if (S.ipFilter) q.set("ip_query", S.ipFilter);
  if (S.listFilter) q.set("blocklist_id", S.listFilter);
  if (S.before) q.set("before_id", S.before);
  S.loadingRows = true;
  try {
    const rows = await api(`/${page}?${q}`);
    if (token === S.requestId && S.page === page) {
      S[page] = rows;
      S.loadingRows = false;
      renderKeepingFocus();
    }
  } catch (e) {
    if (token === S.requestId) {
      S.loadingRows = false;
      message(e.message, true);
    }
  }
}
function renderKeepingFocus() {
  const active = document.activeElement,
    id = active?.id,
    pos = active?.selectionStart;
  render();
  if (id && id === "history-ip") {
    const n = $(id);
    if (n) {
      n.focus();
      try {
        n.setSelectionRange(pos, pos);
      } catch {}
    }
  }
}
let searchTimer;
function historyToolbar() {
  const input = el("input");
  input.type = "search";
  input.id = "history-ip";
  input.placeholder = "IP-адреса або її частина";
  input.setAttribute("aria-label", "Пошук за IP-адресою");
  input.value = S.ipFilter;
  input.autocomplete = "off";
  input.addEventListener("input", () => {
    S.ipFilter = input.value.trim();
    S.ipExact = "";
    S.before = "";
    saveRoute();
    ++S.requestId;
    clearTimeout(searchTimer);
    const page = S.page;
    searchTimer = setTimeout(() => {
      if (S.page === page) loadRows();
    }, 260);
  });
  const unread = Number(S.snapshot.stats.unread_events || 0);
  return append(
    el("div", "toolbar"),
    input,
    selector(
      [
        ["", "Усі DNSBL"],
        ...S.snapshot.blocklists.map((b) => [b.id, listName(b.id)]),
      ],
      S.listFilter,
      (v) => {
        S.listFilter = v;
        S.before = "";
        saveRoute();
        loadRows();
      },
      "Фільтр DNSBL",
    ),
    el("div", "fill"),
    btn(
      "Позначити всі події прочитаними",
      () => {
        if (
          confirm(
            "Позначити ВСІ непрочитані події прочитаними, включно з іншими сторінками й фільтрами?",
          )
        )
          mutate(
            "/events/ack-all",
            undefined,
            (r) => `Позначено прочитаними: ${r.acknowledged}`,
          );
      },
      "brush-cleaning",
      { disabled: !unread },
    ),
  );
}
function pager(rows) {
  return append(
    el("div", "pagination"),
    S.before
      ? btn(
          "На початок",
          () => {
            S.before = "";
            saveRoute();
            loadRows();
          },
          "arrow-left-to-line",
          { small: true },
        )
      : null,
    rows.length === 100
      ? btn(
          "Старіші",
          () => {
            S.before = String(rows.at(-1).id);
            saveRoute();
            loadRows();
          },
          "chevron-right",
          { small: true },
        )
      : null,
  );
}
function renderHistory() {
  const eventPage = S.page === "events",
    unread = S.snapshot.stats.unread_events || 0;
  root.append(
    tabs(
      [
        ["history", "Перевірки"],
        ["events", `Події${unread ? ` (${unread})` : ""}`],
      ],
      S.page,
      (p) =>
        navigate(p, { ip: S.ipFilter, ipId: S.ipExact, list: S.listFilter }),
    ),
    historyToolbar(),
  );
  const rows = S[S.page];
  if (eventPage) {
    const all = rows.map((r) => {
      const tr = el("tr", r.acknowledged_at ? "" : "unread-row");
      for (const c of [
        date(r.occurred_at),
        el("span", "mono", r.ip_address),
        `${r.provider_name} · ${r.blocklist_name}`,
        append(el("div", "badge-stack"), badge(r.kind), badge(r.severity)),
        r.message,
        r.acknowledged_at
          ? badge("healthy", "Прочитано")
          : btn(
              "Позначити прочитаною",
              () =>
                mutate(
                  `/events/${r.id}/ack`,
                  undefined,
                  "Позначено прочитаною",
                ),
              "check",
              { small: true },
            ),
      ])
        tr.append(append(el("td"), c));
      return tr;
    });
    root.append(
      panel(
        "Події",
        append(
          el("div"),
          table(
            ["Час", "IP", "DNSBL", "Тип", "Опис", "Стан"],
            all,
            "Подій немає.",
          ),
          pager(rows),
        ),
      ),
    );
  } else
    root.append(
      panel(
        "Результати",
        append(
          el("div"),
          table(
            ["Час", "IP", "DNSBL", "Результат", "Коди / помилка", "Тривалість"],
            rows.map((r) => [
              date(r.checked_at),
              el("span", "mono", r.ip_address),
              `${r.provider_name} · ${r.blocklist_name}`,
              badge(r.result_type),
              append(
                el("div"),
                append(
                  el("div", "badge-stack"),
                  ...(r.codes || []).map((c) => {
                    const b = badge(c.severity, `${c.code} · ${c.name}`);
                    b.title = c.description || "";
                    return b;
                  }),
                ),
                r.error_message
                  ? el("div", "error-text", r.error_message)
                  : null,
              ),
              `${r.duration_ms} мс · ${r.attempts} спр.`,
            ]),
            "Результатів немає.",
          ),
          pager(rows),
        ),
      ),
    );
}
const configs = {
  provider: {
    title: "Провайдер",
    path: "/providers",
    fields: [
      ["name", "Назва", "text", "", true],
      ["slug", "Slug", "text", "", true],
      ["description", "Опис", "textarea", ""],
      ["website_url", "Сайт", "url", ""],
      ["documentation_url", "Документація", "url", ""],
      ["terms_url", "Умови використання", "url", ""],
    ],
  },
  blocklist: {
    title: "DNSBL-список",
    path: "/blocklists",
    fields: [
      ["provider_id", "Провайдер", "provider", undefined, true],
      ["name", "Назва", "text", "", true],
      [
        "endpoint",
        "DNS-зона або шаблон",
        "text",
        "",
        true,
        "Наприклад: zen.spamhaus.org або {dqs_key}.zen.dq.spamhaus.net",
      ],
      [
        "target_type",
        "Тип IP",
        "select",
        "ip",
        true,
        null,
        [
          ["ip", "IPv4 та IPv6"],
          ["ipv4", "IPv4"],
          ["ipv6", "IPv6"],
        ],
      ],
      [
        "interval_seconds",
        "Інтервал, секунд",
        "number",
        3600,
        true,
        "Від 300 до 604800",
      ],
      ["timeout_ms", "Таймаут, мс", "number", 5000, true],
      ["max_retries", "Повторні спроби", "number", 1, true],
      ["priority", "Пріоритет (менше — вище)", "number", 100, true],
      ["description", "Опис", "textarea", ""],
      [
        "delisting_url",
        "URL делістингу",
        "text",
        "",
        false,
        "HTTP(S) посилання; {ip} замінюється на адресу.",
      ],
      [
        "settings",
        "Додаткові налаштування (JSON)",
        "json",
        {},
        true,
        'Наприклад: {"test_positive_ip":"127.0.0.2","test_expected_codes":["127.0.0.2"]}',
      ],
    ],
  },
  setting: {
    title: "Налаштування провайдера",
    path: "/provider-settings",
    fields: [
      ["provider_id", "Провайдер", "provider", undefined, true],
      ["key", "Ключ", "text", "", true],
      [
        "value",
        "Значення",
        "setting",
        "",
        false,
        "JSON або звичайний текст; порожнє поле залишає наявний секрет без змін.",
      ],
      ["secret", "Приховати значення в UI", "checkbox", false],
    ],
  },
  code: {
    title: "Код відповіді",
    path: "/response-codes",
    fields: [
      ["blocklist_id", "DNSBL-список", "list", undefined, true],
      [
        "response_type",
        "Тип відповіді",
        "select",
        "a",
        true,
        null,
        [
          ["a", "A-запис"],
          ["dns", "DNS-код"],
        ],
      ],
      [
        "code",
        "Код",
        "text",
        "",
        true,
        "IPv4-адреса відповіді, NXDOMAIN або NODATA",
      ],
      ["name", "Назва", "text", "", true],
      ["description", "Опис", "textarea", ""],
      [
        "result_type",
        "Інтерпретація",
        "select",
        "unknown",
        true,
        null,
        [
          ["listed", "У списку"],
          ["not_listed", "Чистий"],
          ["provider_error", "Помилка провайдера"],
          ["unknown", "Невідомо"],
        ],
      ],
      [
        "severity",
        "Критичність",
        "select",
        "info",
        true,
        null,
        [
          ["info", "Інформаційний"],
          ["warning", "Попередження"],
          ["critical", "Критичний"],
        ],
      ],
      ["notify", "Враховувати критичність у подіях", "checkbox", false],
      ["enabled", "Код активний", "checkbox", true],
    ],
  },
  ip: {
    title: "IP-адреса",
    path: "/ips",
    fields: [
      [
        "ip_address",
        "IP-адреса",
        "text",
        "",
        true,
        "Одна IPv4 або IPv6 адреса",
      ],
      ["hostname", "Hostname", "text", ""],
      ["description", "Опис", "textarea", ""],
      ["enabled", "Моніторинг увімкнено", "checkbox", true],
      ["archived", "Архівувати (історія збережеться)", "checkbox", false],
    ],
  },
  bulk: {
    title: "Імпорт IP",
    path: "/ips/bulk",
    fields: [
      [
        "addresses",
        "IP-адреси",
        "textarea",
        "",
        true,
        "Розділяйте новим рядком, пробілом, комою або крапкою з комою. До 2000 адрес. Дублікати пропускаються. PTR для адрес без hostname додається у фоні.",
      ],
    ],
  },
};
function edit(type, model = {}) {
  const cfg = configs[type],
    existing = !!model.id;
  if (type === "blocklist" && S.snapshot.providers.length === 0) {
    message("Спочатку створіть провайдера.", true);
    return;
  }
  if (type === "setting" && S.snapshot.providers.length === 0) {
    message("Спочатку створіть провайдера.", true);
    return;
  }
  if (type === "code" && S.snapshot.blocklists.length === 0) {
    message("Спочатку створіть DNSBL-список.", true);
    return;
  }
  S.editor = { type, model };
  $("editor-title").textContent =
    `${existing ? "Редагувати" : type === "bulk" ? "" : "Додати"} ${cfg.title}`.trim();
  $("form-error").hidden = true;
  const fieldRoot = $("fields");
  fieldRoot.replaceChildren();
  const inputs = {};
  for (const [key, label, kind, def, required, hint, items] of cfg.fields) {
    let value = key === "archived" ? !!model.archived_at : (model[key] ?? def),
      node;
    if (kind === "provider" || kind === "list" || kind === "select") {
      const choices =
        kind === "provider"
          ? S.snapshot.providers.map((p) => [p.id, p.name])
          : kind === "list"
            ? S.snapshot.blocklists.map((b) => [b.id, listName(b.id)])
            : items;
      node = options(el("select"), choices, value ?? choices[0]?.[0]);
      if (existing && (kind === "provider" || kind === "list"))
        node.disabled = true;
    } else if (kind === "textarea" || kind === "json") {
      node = el("textarea");
      node.value =
        kind === "json" ? JSON.stringify(value ?? {}, null, 2) : (value ?? "");
    } else {
      node = el("input");
      node.type =
        kind === "setting" ? (model.secret ? "password" : "text") : kind;
      if (kind === "checkbox") node.checked = !!value;
      else if (kind === "setting")
        node.value = model.secret ? "" : existing ? JSON.stringify(value) : "";
      else node.value = value ?? "";
      if (existing && key === "ip_address") node.readOnly = true;
      if (kind === "number") {
        node.step = "1";
        if (key === "interval_seconds") {
          node.min = "300";
          node.max = "604800";
        }
        if (key === "timeout_ms") {
          node.min = "500";
          node.max = "30000";
        }
        if (key === "max_retries") {
          node.min = "0";
          node.max = "3";
        }
      }
    }
    node.id = `field-${key}`;
    node.required = !!required;
    node.dataset.kind = kind;
    node.name = key;
    inputs[key] = node;
    const l = el("label", "", label);
    l.htmlFor = node.id;
    const wrap = el(
      "div",
      kind === "checkbox"
        ? "field full check-field"
        : `field${["textarea", "json", "setting", "provider", "list"].includes(kind) || ["endpoint", "delisting_url"].includes(key) ? " full" : ""}`,
    );
    if (kind === "checkbox") append(wrap, node, l);
    else append(wrap, l, node, hint ? el("small", "", hint) : null);
    fieldRoot.append(wrap);
  }
  if (inputs.secret)
    inputs.secret.addEventListener(
      "change",
      () => (inputs.value.type = inputs.secret.checked ? "password" : "text"),
    );
  dialog.showModal();
}
$("cancel").addEventListener("click", () => dialog.close());
$("cancel-top").addEventListener("click", () => dialog.close());
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!S.editor) return;
  const { type, model } = S.editor,
    cfg = configs[type],
    payload = {};
  if (model.id) payload.id = model.id;
  $("form-error").hidden = true;
  $("save").disabled = true;
  try {
    for (const [key, , kind] of cfg.fields) {
      const i = $(`field-${key}`);
      if (kind === "checkbox") payload[key] = i.checked;
      else if (["provider", "list", "number"].includes(kind))
        payload[key] = Number(i.value);
      else if (kind === "json") payload[key] = JSON.parse(i.value);
      else if (kind === "setting") {
        if (i.value.trim() === "" && model.secret && model.id) {
          continue;
        }
        try {
          payload[key] = JSON.parse(i.value);
        } catch (_) {
          payload[key] = i.value;
        }
      } else payload[key] = i.value;
    }
    const r = await api(cfg.path, "POST", payload);
    dialog.close();
    message(
      type === "bulk"
        ? `Додано ${r.inserted}; пропущено ${r.skipped}. PTR у черзі: ${r.ptr_queued ?? r.inserted}.`
        : "Збережено",
    );
    await load();
  } catch (e) {
    $("form-error").textContent = e.message;
    $("form-error").hidden = false;
  } finally {
    $("save").disabled = false;
  }
});

// Global notification settings. Edit a local draft and save it atomically.
function applyNotificationConfig(config) {
  S.notificationConfig = config;
  S.notificationDraft = {
    enabled: config.enabled,
    times: [...config.times],
    recipients: config.recipients.map((r) => ({ ...r })),
  };
  S.notificationDirty = false;
  S.notificationError = null;
}
async function loadNotificationSettings(force = false) {
  if (
    S.notificationLoading ||
    S.notificationSaving ||
    (!force && S.notificationDraft)
  )
    return;
  S.notificationLoading = true;
  S.notificationError = null;
  if (S.page === "settings") render();
  try {
    applyNotificationConfig(await api("/notifications"));
  } catch (e) {
    S.notificationError = e.message;
    message(e.message, true);
  } finally {
    S.notificationLoading = false;
    if (S.page === "settings") render();
  }
}
function dirtyNotification(rerender = true) {
  S.notificationDirty = true;
  if (rerender) render();
}
function validReportEmail(value) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
async function saveNotifications() {
  if (S.notificationSaving || !S.notificationDraft) return;
  const d = S.notificationDraft;
  if (new Set(d.times).size !== d.times.length) {
    message("Час надсилання не повинен повторюватися.", true);
    return;
  }
  if (d.enabled && !d.times.length) {
    message("Додайте хоча б один час або вимкніть звіти.", true);
    return;
  }
  S.notificationSaving = true;
  render();
  try {
    const config = await api("/notifications", "POST", d);
    applyNotificationConfig(config);
    message("Налаштування сповіщень збережено");
  } catch (e) {
    message(e.message, true);
  } finally {
    S.notificationSaving = false;
    if (S.page === "settings") render();
  }
}
function notificationTimeSelect(max, value, label, onChange) {
  const n = el("select");
  n.setAttribute("aria-label", label);
  for (let i = 0; i <= max; i++) {
    const v = String(i).padStart(2, "0"),
      o = el("option", "", v);
    o.value = v;
    n.append(o);
  }
  n.value = value;
  n.addEventListener("change", () => onChange(n.value));
  return n;
}
function renderNotifications() {
  root.append(
    tabs([["notifications", "Сповіщення"]], "notifications", () => {}),
  );
  if (!S.notificationDraft) {
    root.append(
      panel(
        "Сповіщення",
        append(
          el("div", "panel-body"),
          el(
            "p",
            "muted",
            S.notificationLoading
              ? "Завантаження…"
              : S.notificationError || "Налаштування недоступні",
          ),
          !S.notificationLoading
            ? btn(
                "Повторити",
                () => loadNotificationSettings(true),
                "refresh-cw",
                { text: true },
              )
            : null,
        ),
      ),
    );
    return;
  }
  const d = S.notificationDraft,
    c = S.notificationConfig,
    disabled = S.notificationSaving || S.notificationLoading;
  const wrap = el("div", "notification-settings"),
    cards = el("div", "notification-card-grid");
  const bar = append(
    el("div", "notification-main-row"),
    el("div", "cell-primary", "Надсилання звітів"),
    btn(
      d.enabled ? "Увімкнено" : "Вимкнено",
      () => {
        d.enabled = !d.enabled;
        dirtyNotification();
      },
      d.enabled ? "pause" : "play",
      {
        text: true,
        className: d.enabled ? "toggle-on" : "toggle-off",
        disabled,
      },
    ),
  );
  wrap.append(bar);
  if (!c.api_configured)
    wrap.append(
      el(
        "div",
        "notification-warning",
        "API-ключ eSputnik не налаштовано. Додайте ESPUTNIK_API_KEY до конфігурації контейнера.",
      ),
    );
  const schedule = el("div", "panel-body notification-schedule");
  schedule.append(
    append(
      el("div", "notification-time-label"),
      el("span", "muted", "Години"),
      el("span", "muted", "Хвилини"),
      el("span"),
    ),
  );
  d.times.forEach((value, i) => {
    const [h, m] = value.split(":");
    const hour = notificationTimeSelect(23, h, "Години " + (i + 1), (v) => {
      d.times[i] = v + ":" + d.times[i].split(":")[1];
      dirtyNotification();
    });
    const minute = notificationTimeSelect(59, m, "Хвилини " + (i + 1), (v) => {
      d.times[i] = d.times[i].split(":")[0] + ":" + v;
      dirtyNotification();
    });
    hour.disabled = minute.disabled = disabled;
    schedule.append(
      append(
        el("div", "notification-time-row"),
        hour,
        minute,
        btn(
          "Видалити час",
          () => {
            d.times.splice(i, 1);
            dirtyNotification();
          },
          "trash-2",
          { disabled },
        ),
      ),
    );
  });
  if (new Set(d.times).size !== d.times.length)
    schedule.append(
      el(
        "p",
        "notification-warning",
        "Час надсилання не повинен повторюватися.",
      ),
    );
  schedule.append(
    btn(
      "Додати час",
      () => {
        let t = "12:00";
        if (d.times.includes(t)) {
          for (let i = 0; i < 1440; i++) {
            const q =
              String(Math.floor(i / 60)).padStart(2, "0") +
              ":" +
              String(i % 60).padStart(2, "0");
            if (!d.times.includes(q)) {
              t = q;
              break;
            }
          }
        }
        d.times.push(t);
        dirtyNotification();
      },
      "plus",
      { text: true, disabled: disabled || d.times.length >= 1440 },
    ),
    el(
      "p",
      "muted",
      "Щодня, лише за наявності IP у списках. Часовий пояс Europe/Kyiv.",
    ),
  );
  cards.append(panel("Розклад", schedule));
  const recipients = el("div", "panel-body notification-recipients");
  d.recipients.forEach((r, i) => {
    recipients.append(
      append(
        el("div", "notification-recipient"),
        primary(r.email, r.enabled ? "Активний" : "Призупинено"),
        actions(
          btn(
            r.enabled ? "Призупинити отримувача" : "Активувати отримувача",
            () => {
              r.enabled = !r.enabled;
              dirtyNotification();
            },
            r.enabled ? "pause" : "play",
            {
              small: true,
              disabled,
              className: r.enabled ? "toggle-on" : "toggle-off",
            },
          ),
          btn(
            "Видалити отримувача",
            () => {
              d.recipients.splice(i, 1);
              dirtyNotification();
            },
            "trash-2",
            { small: true, disabled },
          ),
        ),
      ),
    );
  });
  const email = el("input");
  email.type = "email";
  email.placeholder = "Email отримувача";
  email.id = "notification-email";
  email.setAttribute("aria-label", "Email отримувача");
  email.disabled = disabled;
  const add = () => {
    const value = email.value.trim().toLowerCase();
    if (!validReportEmail(value)) {
      message("Некоректна email-адреса", true);
      email.focus();
      return;
    }
    if (d.recipients.some((r) => r.email.toLowerCase() === value)) {
      message("Цей отримувач уже існує", true);
      return;
    }
    d.recipients.push({ email: value, enabled: true });
    dirtyNotification();
    $("notification-email")?.focus();
  };
  email.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      add();
    }
  });
  recipients.append(
    append(
      el("div", "notification-add-email"),
      email,
      btn("Додати отримувача", add, "plus", { primary: true, disabled }),
    ),
  );
  if (!d.recipients.length)
    recipients.append(el("p", "muted", "Додайте email-адреси отримувачів."));
  cards.append(panel("Отримувачі", recipients));
  const saveRow = append(
    el("div", "notification-save-row"),
    el("span", "muted", S.notificationDirty ? "Є незбережені зміни" : ""),
    btn(
      "Скасувати зміни",
      () => {
        applyNotificationConfig(c);
        render();
      },
      "x",
      { text: true, disabled: disabled || !S.notificationDirty },
    ),
    btn(
      S.notificationSaving ? "Збереження…" : "Зберегти",
      () => saveNotifications(),
      "save",
      {
        text: true,
        primary: true,
        disabled: disabled || !S.notificationDirty,
      },
    ),
  );
  const status = {
    queued: "Сформовано",
    empty: "Немає блокувань",
    no_recipients: "Немає отримувачів",
    no_key: "Немає API-ключа",
  };
  const recent = (c.recent || []).map((r) => [
    new Date(r.report_at).toLocaleString("uk-UA", {
      timeZone: "Europe/Kyiv",
      dateStyle: "short",
      timeStyle: "short",
    }),
    status[r.status] || r.status,
    r.affected_ip_count,
    r.sent,
    r.pending,
    r.errors,
  ]);
  const reports = panel(
    "Останні звіти",
    table(
      ["Час", "Стан", "IP", "Прийнято API", "У черзі", "Помилки"],
      recent,
      "Звіти ще не формувалися.",
    ),
  );
  reports.classList.add("notification-report-panel");
  cards.append(reports);
  wrap.append(cards, saveRow);
  root.append(wrap);
}
readRoute();
heartbeat();
setInterval(() => {
  if (document.hidden) return;
  heartbeat();
  if (S.page === "dashboard") load(true);
}, 60000);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  heartbeat();
  if (S.page === "dashboard") load(true);
});
