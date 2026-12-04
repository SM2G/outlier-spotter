import { analyse, normalizeMedia, parseUsernameList } from "./analysis.js";
import { fetchProfile, findInstagramAccounts, verifyKeys, GraphError } from "./api.js";
import { demoProfile } from "./demo.js";
import { renderTimeChart, compact, formatCount, dateFmtLong } from "./chart.js";

const $ = (id) => document.getElementById(id);
const STORE_KEY = "outlierSpotter.keys";
const PREF_KEY = "outlierSpotter.prefs";
const full = new Intl.NumberFormat();

/* ---------- Key storage (browser only) ---------- */

function safeStorage(kind) {
  try {
    const s = window[kind];
    s.setItem("__t", "1");
    s.removeItem("__t");
    return s;
  } catch {
    return null;
  }
}
const local = safeStorage("localStorage");
const session = safeStorage("sessionStorage");

function loadKeys() {
  for (const store of [local, session]) {
    try {
      const raw = store?.getItem(STORE_KEY);
      if (raw) return { ...JSON.parse(raw), remembered: store === local };
    } catch { /* ignore corrupt entries */ }
  }
  return null;
}

function saveKeys(keys, remember) {
  clearKeys();
  const store = remember ? local : session;
  store?.setItem(STORE_KEY, JSON.stringify({ token: keys.token, igUserId: keys.igUserId, username: keys.username || null }));
}

function clearKeys() {
  local?.removeItem(STORE_KEY);
  session?.removeItem(STORE_KEY);
}

let keys = null;

function setStatus(node, text, kind = "") {
  node.textContent = text;
  node.className = `status ${kind}`.trim();
}

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Step 1 has two looks: the full form, or a slim "connected" bar once keys work.
   html.keys-ready = working keys are saved; #connect.is-open = user unfolded it again. */
function syncPanel() {
  const ready = document.documentElement.classList.contains("keys-ready");
  const folded = ready && !$("connect").classList.contains("is-open");
  $("connect-body").inert = folded;
  $("connected-bar").inert = !folded;
  $("connected-text").textContent = keys?.username ? `Connected as @${keys.username}` : "Connected to Meta";
  const badge = $("connection-badge");
  badge.textContent = ready ? "Connected" : "Not connected";
  badge.className = `badge ${ready ? "badge-on" : "badge-off"}`;
}

function setReady(ready) {
  document.documentElement.classList.toggle("keys-ready", ready);
  syncPanel();
}

function openPanel(open, { focus = false } = {}) {
  $("connect").classList.toggle("is-open", open);
  syncPanel();
  if (open && focus) setTimeout(() => $("token").focus({ preventScroll: true }), reduceMotion() ? 0 : 350);
}

function readKeyInputs() {
  return { token: $("token").value.trim(), igUserId: $("ig-id").value.trim() };
}

function initKeys() {
  keys = loadKeys();
  if (keys) {
    $("token").value = keys.token || "";
    $("ig-id").value = keys.igUserId || "";
    $("remember").checked = keys.remembered;
  }
  setReady(Boolean(keys?.token && keys?.igUserId));
  // Turn transitions on only after the first state is painted.
  requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove("preload")));

  $("change-keys").addEventListener("click", () => openPanel(true, { focus: true }));

  $("toggle-token").addEventListener("click", (e) => {
    const input = $("token");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    e.currentTarget.textContent = show ? "Hide" : "Show";
    e.currentTarget.setAttribute("aria-pressed", String(show));
  });

  $("keys-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const status = $("keys-status");
    const k = readKeyInputs();
    if (!k.token) return setStatus(status, "Paste your access token first.", "error");
    if (!/^\d{5,}$/.test(k.igUserId))
      return setStatus(status, "The account ID should be a long number. Use “Find it for me”.", "error");

    const btn = $("save-keys");
    btn.disabled = true;
    btn.classList.add("is-loading");
    setStatus(status, "Checking your keys with Meta…");
    try {
      k.username = await verifyKeys(k.token, k.igUserId);
    } catch (err) {
      setStatus(status, errorText(err), "error");
      $("connect").classList.add("shake");
      setTimeout(() => $("connect").classList.remove("shake"), 500);
      return;
    } finally {
      btn.disabled = false;
      btn.classList.remove("is-loading");
    }
    keys = k;
    saveKeys(k, $("remember").checked);
    setStatus(status, k.username ? `Connected as @${k.username}.` : "Connected.", "ok");
    // Let the confirmation show for a beat, then fold step 1 away.
    setTimeout(() => {
      setReady(true);
      openPanel(false);
      $("profiles").focus({ preventScroll: true });
    }, reduceMotion() ? 0 : 700);
  });

  $("forget").addEventListener("click", () => {
    clearKeys();
    keys = null;
    $("token").value = "";
    $("ig-id").value = "";
    $("remember").checked = false;
    $("account-picker").hidden = true;
    setReady(false);
    openPanel(false);
    setStatus($("keys-status"), "Keys removed from this browser.", "ok");
  });

  $("find-id").addEventListener("click", async () => {
    const token = $("token").value.trim();
    const status = $("keys-status");
    const picker = $("account-picker");
    if (!token) return setStatus(status, "Paste your access token first.", "error");
    setStatus(status, "Asking Meta for your Instagram accounts…");
    picker.hidden = true;
    try {
      const accounts = await findInstagramAccounts(token);
      if (!accounts.length) {
        return setStatus(
          status,
          "No Instagram Business/Creator account is linked to the Pages this token can see. Check the Page link and the pages_show_list permission.",
          "error",
        );
      }
      if (accounts.length === 1) {
        $("ig-id").value = accounts[0].id;
        return setStatus(status, `Found @${accounts[0].username || accounts[0].pageName}. Press Save.`, "ok");
      }
      picker.replaceChildren(Object.assign(document.createElement("span"), { textContent: "Pick an account:" }));
      for (const a of accounts) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn btn-ghost btn-small";
        b.textContent = a.username ? `@${a.username}` : a.pageName;
        b.addEventListener("click", () => {
          $("ig-id").value = a.id;
          picker.hidden = true;
          setStatus(status, `Selected ${b.textContent}. Press Save.`, "ok");
        });
        picker.append(b);
      }
      picker.hidden = false;
      setStatus(status, "");
    } catch (e) {
      setStatus(status, errorText(e), "error");
    }
  });
}

/* ---------- Analysis ---------- */

function errorText(e) {
  if (e instanceof GraphError) return e.hint ? `${e.hint} (Meta said: ${e.message})` : e.message;
  return e?.message || "Something went wrong.";
}

function loadPrefs() {
  try {
    const p = JSON.parse(local?.getItem(PREF_KEY) || "{}");
    if (p.profiles) $("profiles").value = p.profiles;
    if (p.maxPosts) $("max-posts").value = p.maxPosts;
    if (p.threshold) $("threshold").value = p.threshold;
  } catch { /* ignore */ }
}
function savePrefs() {
  local?.setItem(PREF_KEY, JSON.stringify({
    profiles: $("profiles").value, maxPosts: $("max-posts").value, threshold: $("threshold").value,
  }));
}

let running = null;

async function run({ demo }) {
  const status = $("analyse-status");
  const results = $("results");
  const { usernames, invalid } = parseUsernameList($("profiles").value);
  if (demo && !usernames.length) usernames.push("demo_creator");
  if (!usernames.length) return setStatus(status, "Enter at least one Instagram username.", "error");
  if (invalid.length) return setStatus(status, `These don't look like usernames: ${invalid.join(", ")}`, "error");

  if (!demo) {
    // Use whatever is in the step 1 fields now, so an edited token takes effect without pressing Save.
    const k = readKeyInputs();
    if (k.token && /^\d{5,}$/.test(k.igUserId)) {
      if (k.token !== keys?.token || k.igUserId !== keys?.igUserId) keys = k;
    } else keys = null;
    if (!keys) {
      openPanel(true);
      setStatus(status, "Add your access token and account ID in step 1 first, or try the demo.", "error");
      $("token").focus();
      return;
    }
  }

  const maxPosts = Number($("max-posts").value);
  const threshold = Math.max(0.1, Number($("threshold").value) || 1);
  savePrefs();

  running?.abort();
  const controller = new AbortController();
  running = controller;
  $("analyse-btn").disabled = true;
  $("analyse-btn").classList.add("is-loading");
  results.replaceChildren();

  try {
    for (const [i, username] of usernames.entries()) {
      const prefix = usernames.length > 1 ? `(${i + 1}/${usernames.length}) ` : "";
      setStatus(status, `${prefix}Loading @${username}…`);
      const section = document.createElement("section");
      section.className = "profile";
      results.append(section);
      try {
        const data = demo
          ? demoProfile(username, maxPosts)
          : await fetchProfile(username, {
              token: keys.token,
              igUserId: keys.igUserId,
              maxPosts,
              signal: controller.signal,
              onProgress: (n) => setStatus(status, `${prefix}Loading @${username}… ${n} posts`),
            });
        renderProfile(section, data, { threshold, demo });
        if (!demo && !document.documentElement.classList.contains("keys-ready")) {
          saveKeys(keys, $("remember").checked); // the keys work, so keep them and fold step 1
          setReady(true);
          openPanel(false);
        }
      } catch (e) {
        if (e.name === "AbortError") return;
        renderError(section, username, e);
        if (isKeyProblem(e)) {
          // Token expired or lacks permissions: bring step 1 back with the reason.
          openPanel(true);
          setStatus($("keys-status"), errorText(e), "error");
          $("connect").scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
          setStatus(status, "Fix your keys in step 1, then press Analyse again.", "error");
          break;
        }
      }
    }
    if (status.className !== "status error") setStatus(status, demo ? "Showing made-up demo data." : "Done.", "ok");
  } finally {
    if (running === controller) {
      $("analyse-btn").disabled = false;
      $("analyse-btn").classList.remove("is-loading");
      running = null;
    }
  }
}

const isKeyProblem = (e) =>
  e instanceof GraphError && (e.code === 190 || e.code === 10 || (e.code >= 200 && e.code < 300));

function renderError(section, username, e) {
  section.innerHTML = "";
  const card = document.createElement("div");
  card.className = "card error-card";
  const h = document.createElement("h3");
  h.textContent = `Couldn't analyse @${username}`;
  const p = document.createElement("p");
  p.textContent = errorText(e);
  card.append(h, p);
  section.append(card);
}

function tile(label, value) {
  const t = document.createElement("div");
  t.className = "tile";
  t.innerHTML = `<div class="tile-label"></div><div class="tile-value"></div>`;
  t.children[0].textContent = label;
  t.children[1].textContent = value;
  return t;
}

const fmtX = (x) => (x === null || x === undefined ? "–" : `${x >= 10 ? x.toFixed(0) : x >= 3 ? x.toFixed(1) : x.toFixed(2)}×`);
const shortCaption = (c) => (c ? (c.length > 70 ? `${c.slice(0, 70)}…` : c) : "(no caption)");

function renderProfile(section, data, { threshold, demo }) {
  const posts = data.media.map(normalizeMedia);
  const a = analyse(posts, { threshold });
  const p = data.profile;

  // Header
  const head = document.createElement("div");
  head.className = "profile-head";
  if (p.picture) {
    const img = document.createElement("img");
    img.src = p.picture;
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    head.append(img);
  }
  const titles = document.createElement("div");
  const h2 = document.createElement("h2");
  h2.textContent = `@${p.username}`;
  if (!p.picture) {
    const mono = document.createElement("span");
    mono.className = "avatar-mono";
    mono.textContent = p.username.slice(0, 1).toUpperCase();
    mono.setAttribute("aria-hidden", "true");
    head.append(mono);
  }
  if (demo) h2.append(Object.assign(document.createElement("span"), { className: "demo-tag", textContent: "demo data" }));
  const sub = document.createElement("p");
  sub.textContent = [
    p.name && !demo ? p.name : null,
    p.followers !== null ? `${compact.format(p.followers)} followers` : null,
    `${posts.length} latest posts analysed`,
  ].filter(Boolean).join(" · ");
  titles.append(h2, sub);
  head.append(titles);
  section.append(head);

  if (!posts.length) {
    const card = document.createElement("div");
    card.className = "card";
    card.textContent = "This profile has no posts to analyse.";
    section.append(card);
    return;
  }

  // Tiles
  const tiles = document.createElement("div");
  tiles.className = "tiles";
  tiles.append(
    tile("Average reel views", a.reelCount ? formatCount(a.avgViews) : "–"),
    tile("Average interactions", formatCount(a.avgInteractions)),
    tile(`Above ${threshold === 1 ? "average" : `${threshold}× average`}`, `${a.outlierCount} of ${posts.length}`),
    tile("Best performer", fmtX(Math.max(...a.posts.map((x) => x.score)))),
  );
  section.append(tiles);

  // Charts
  const charts = document.createElement("div");
  charts.className = "charts";
  const reels = a.posts.filter((x) => x.views !== null);
  charts.append(
    chartCard({
      title: "Reel views",
      sub: data.viewsAvailable
        ? "Each dot is a reel. Orange dots beat the average."
        : "Meta didn't return view counts for this profile.",
      points: reels.map((x) => ({ x: x.timestamp, y: x.views, outlier: x.viewsOutlier, post: x })),
      average: a.avgViews,
      trend: a.viewTrend,
      metric: "views",
      emptyText: "No reel views available for these posts.",
    }),
    chartCard({
      title: "Interactions (likes + comments)",
      sub: "Every post and reel. Orange dots beat the average.",
      points: a.posts.map((x) => ({ x: x.timestamp, y: x.interactions, outlier: x.interOutlier, post: x })),
      average: a.avgInteractions,
      trend: a.interTrend,
      metric: "interactions",
    }),
  );
  section.append(charts);

  section.append(tableCard(a, threshold));
  stagger(section);
}

/** Gives each block a growing animation delay so results cascade in. */
function stagger(section) {
  let i = 0;
  for (const block of section.querySelectorAll(".profile-head, .tile, .chart-card, .table-card")) {
    block.classList.add("rise");
    block.style.animationDelay = `${i++ * 70}ms`;
  }
}

function chartCard({ title, sub, points, average, trend, metric, emptyText }) {
  const card = document.createElement("div");
  card.className = "card chart-card";
  card.innerHTML = `
    <h3></h3><p class="sub"></p>
    <div class="legend" aria-hidden="true">
      <span><i class="key-dot"></i>Post</span>
      <span><i class="key-dot big"></i>Above average</span>
      <span><i class="key-line"></i>Trend (5-post average)</span>
      <span><i class="key-dash"></i><span>Overall average (<b class="avg-value"></b>)</span></span>
    </div>
    <div class="chart"></div>`;
  card.querySelector("h3").textContent = title;
  card.querySelector(".sub").textContent = sub;
  card.querySelector(".avg-value").textContent = average > 0 ? formatCount(average) : "–";
  const target = card.querySelector(".chart");

  let firstDraw = true;
  const draw = () =>
    renderTimeChart(target, {
      animate: firstDraw && !reduceMotion(),
      points,
      average,
      trend,
      metricLabel: title,
      emptyText,
      describe: ({ post, y }) => {
        const mult = metric === "views" ? post.viewsX : post.interX;
        const lines = [
          shortCaption(post.caption),
          `${post.type} · ${dateFmtLong.format(post.timestamp)}`,
          { text: `${full.format(y)} ${metric} · ${fmtX(mult)} average`, strong: true },
        ];
        if (metric === "interactions")
          lines.push(`${post.likesHidden ? "likes hidden" : `${full.format(post.likes)} likes`} · ${full.format(post.comments)} comments`);
        if (post.permalink) lines.push("Click to open on Instagram");
        return lines;
      },
      onSelect: (post) => post.permalink && window.open(post.permalink, "_blank", "noopener"),
    });

  // Draw once attached (needs a width), and redraw on resize.
  let lastWidth = 0;
  const ro = new ResizeObserver(() => {
    const w = Math.round(target.clientWidth);
    if (w && w !== lastWidth) {
      lastWidth = w;
      draw();
      firstDraw = false;
    }
  });
  ro.observe(target);
  return card;
}

const COLUMNS = [
  { key: "timestamp", label: "Date" },
  { key: "type", label: "Type" },
  { key: "caption", label: "Caption", sortable: false },
  { key: "views", label: "Views", num: true },
  { key: "viewsX", label: "× avg views", num: true },
  { key: "interactions", label: "Interactions", num: true },
  { key: "interX", label: "× avg interactions", num: true },
];

function tableCard(a, threshold) {
  const card = document.createElement("div");
  card.className = "card table-card";
  card.innerHTML = `
    <div class="table-head">
      <h3>Posts ranked against the average</h3>
      <label class="check check-inline"><input type="checkbox" checked> <span>Only show above-average posts</span></label>
    </div>
    <div class="table-scroll"><table><thead><tr></tr></thead><tbody></tbody></table></div>`;
  const onlyOutliers = card.querySelector("input");
  const headRow = card.querySelector("thead tr");
  const tbody = card.querySelector("tbody");
  let sortKey = "score";

  headRow.append(document.createElement("th"));
  for (const col of COLUMNS) {
    const th = document.createElement("th");
    if (col.num) th.className = "num";
    if (col.sortable === false) th.textContent = col.label;
    else {
      const b = document.createElement("button");
      b.textContent = col.label;
      b.addEventListener("click", () => { sortKey = col.key; draw(); });
      th.append(b);
      th.dataset.key = col.key;
    }
    headRow.append(th);
  }
  headRow.append(Object.assign(document.createElement("th"), { textContent: "" }));

  function draw() {
    headRow.querySelectorAll("th[data-key]").forEach((th) => {
      if (th.dataset.key === sortKey) th.setAttribute("aria-sort", "descending");
      else th.removeAttribute("aria-sort");
    });
    const val = (p) => (sortKey === "timestamp" ? +p.timestamp : sortKey === "type" ? p.type : p[sortKey] ?? -1);
    const rows = a.posts
      .filter((p) => !onlyOutliers.checked || p.isOutlier)
      .sort((x, y) => {
        const vx = val(x), vy = val(y);
        return typeof vx === "string" ? vx.localeCompare(vy) : vy - vx;
      });

    tbody.replaceChildren();
    if (!rows.length) {
      const tr = tbody.insertRow();
      const td = tr.insertCell();
      td.colSpan = COLUMNS.length + 2;
      td.className = "muted";
      td.textContent = "No posts are above the threshold.";
      return;
    }
    for (const p of rows) {
      const tr = tbody.insertRow();
      if (p.isOutlier) tr.className = "is-outlier";
      const thumbCell = tr.insertCell();
      if (p.thumbnail) {
        const img = document.createElement("img");
        img.className = "thumb";
        img.src = p.thumbnail;
        img.alt = "";
        img.loading = "lazy";
        img.referrerPolicy = "no-referrer";
        img.onerror = () => img.remove();
        thumbCell.append(img);
      }
      const cells = [
        [dateFmtLong.format(p.timestamp)],
        [p.type],
        [shortCaption(p.caption), "caption"],
        [p.views !== null ? full.format(p.views) : "–", "num"],
        [fmtX(p.viewsX), `num mult${p.viewsOutlier ? " flagged" : ""}`],
        [p.likesHidden ? `${full.format(p.interactions)}*` : full.format(p.interactions), "num"],
        [fmtX(p.interX), `num mult${p.interOutlier ? " flagged" : ""}`],
      ];
      for (const [text, cls] of cells) {
        const td = tr.insertCell();
        if (cls) td.className = cls;
        if (cls?.includes("flagged")) {
          const s = document.createElement("span");
          s.className = "flag";
          s.textContent = text;
          td.append(s);
        } else td.textContent = text;
        if (cls === "caption") td.title = p.caption;
      }
      const linkCell = tr.insertCell();
      if (p.permalink) {
        const link = document.createElement("a");
        link.href = p.permalink;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Open";
        linkCell.append(link);
      }
    }
  }

  onlyOutliers.addEventListener("change", draw);
  draw();

  const note = document.createElement("p");
  note.className = "note";
  note.textContent =
    `“× avg” compares each post with this profile's own average; posts above ${threshold}× are flagged in orange. ` +
    "Views are only reported for reels." +
    (a.anyLikesHidden ? " * The owner hid likes on this post, so only comments are counted." : "");
  card.append(note);
  return card;
}

/* ---------- Setup guide pop-in ---------- */

function initGuide() {
  const dialog = $("guide");
  let opener = null;

  const close = () => {
    if (!dialog.open || dialog.classList.contains("closing")) return;
    if (reduceMotion()) return dialog.close();
    dialog.classList.add("closing");
    dialog.addEventListener("animationend", () => {
      dialog.classList.remove("closing");
      dialog.close();
    }, { once: true });
  };

  document.querySelectorAll("[data-open-guide]").forEach((btn) =>
    btn.addEventListener("click", () => {
      opener = btn;
      dialog.showModal();
      dialog.querySelector(".guide-body").scrollTop = 0;
    }),
  );
  dialog.querySelectorAll("[data-close-guide]").forEach((btn) => btn.addEventListener("click", close));
  // Esc: animate out instead of snapping shut. Handled on keydown so it works wherever focus is.
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); close(); }
  });
  dialog.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  // Click on the dimmed backdrop closes it.
  dialog.addEventListener("click", (e) => {
    const r = dialog.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) close();
  });
  dialog.addEventListener("close", () => opener?.focus({ preventScroll: true }));

  $("guide-done").addEventListener("click", () => {
    close();
    openPanel(true);
    opener = null;
    setTimeout(() => {
      $("connect").scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
      $("token").focus({ preventScroll: true });
    }, reduceMotion() ? 0 : 250);
  });

  dialog.querySelectorAll("[data-copy]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const text = $(btn.dataset.copy).textContent;
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = "Copied ✓";
      } catch {
        const range = document.createRange();
        range.selectNodeContents($(btn.dataset.copy));
        getSelection().removeAllRanges();
        getSelection().addRange(range);
        btn.textContent = "Press ⌘/Ctrl+C";
      }
      setTimeout(() => (btn.textContent = "Copy"), 1800);
    }),
  );
}

/* ---------- Boot ---------- */

initKeys();
initGuide();
loadPrefs();
$("analyse-form").addEventListener("submit", (e) => {
  e.preventDefault();
  run({ demo: false });
});
$("demo-btn").addEventListener("click", () => run({ demo: true }));
