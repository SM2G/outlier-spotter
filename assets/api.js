// Talks to Meta's Graph API straight from the browser.
// The token is only ever sent to graph.facebook.com, in the Authorization header.

export const GRAPH_VERSION = "v25.0";
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

const MEDIA_FIELDS = [
  "id", "caption", "media_type", "media_product_type", "timestamp", "permalink",
  "like_count", "comments_count", "view_count", "thumbnail_url", "media_url",
];

export class GraphError extends Error {
  constructor(message, { code, subcode, hint } = {}) {
    super(message);
    this.code = code;
    this.subcode = subcode;
    this.hint = hint;
  }
}

function hintFor(err) {
  const { code, error_subcode: sub } = err;
  if (code === 190) return "Your access token is invalid or has expired. Generate a new one and paste it in step 1.";
  if (code === 110 || sub === 2207013)
    return "That profile wasn't found, or it isn't a Business/Creator account. Personal accounts can't be analysed.";
  if (code === 10 || code === 200 || (code >= 200 && code < 300))
    return "The token is missing a permission. It needs instagram_basic, instagram_manage_insights and pages_read_engagement.";
  if ([4, 17, 32, 613, 80002].includes(code)) return "Meta's rate limit was hit. Wait a few minutes and try again.";
  if (code === 100 && /nonexisting field/i.test(err.message || ""))
    return "The ID in step 1 isn't an Instagram account ID. It's probably your Facebook Page or user ID. Clear it, press “Find it for me”, then “Save & connect”.";
  if (code === 100) return "Meta rejected the request. Check that the Instagram account ID is correct.";
  return null;
}

async function graphGet(path, params, token, { signal } = {}) {
  const url = new URL(`${GRAPH}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  // The token goes in a header, never in the URL, so it can't leak into console errors, logs or history.
  let res;
  try {
    res = await fetch(url, {
      signal,
      headers: { Authorization: `Bearer ${token}` },
      referrerPolicy: "no-referrer",
      cache: "no-store",
    });
  } catch (e) {
    if (e.name === "AbortError") throw e;
    throw new GraphError(
      navigator.onLine === false
        ? "You're offline. Check your internet connection."
        : "Couldn't reach Meta (graph.facebook.com). Something in your browser or network is blocking it, usually an ad blocker " +
          "or privacy feature (Brave Shields, uBlock Origin, Privacy Badger, Firefox strict tracking protection, Facebook Container, " +
          "Safari content blockers) or a VPN/DNS filter. Allow graph.facebook.com for this site, or try another browser.",
    );
  }
  let body;
  try {
    body = await res.json();
  } catch {
    throw new GraphError(`Meta returned an unexpected response (HTTP ${res.status}).`);
  }
  if (body.error) {
    throw new GraphError(body.error.error_user_msg || body.error.message || "Meta returned an error.", {
      code: body.error.code,
      subcode: body.error.error_subcode,
      hint: hintFor(body.error),
    });
  }
  return body;
}

/** Checks the token + account ID pair with one cheap call. Returns the account's username. */
export async function verifyKeys(token, igUserId) {
  const body = await graphGet(igUserId, { fields: "username" }, token);
  // A Facebook Page also has a username, so also check that this ID can use business_discovery,
  // which only Instagram accounts can.
  if (body.username) {
    await graphGet(igUserId, { fields: `business_discovery.username(${body.username}){id}` }, token);
  }
  return body.username || null;
}

export const REQUIRED_PERMISSIONS = [
  "instagram_basic", "instagram_manage_insights", "pages_read_engagement", "pages_show_list",
];

const IG_FIELDS = "name,instagram_business_account{id,username}";

const toAccounts = (pages) =>
  pages
    .filter((p) => p.instagram_business_account)
    .map((p) => ({
      pageName: p.name,
      id: p.instagram_business_account.id,
      username: p.instagram_business_account.username || null,
    }));

/**
 * Finds the Instagram professional accounts this token can use.
 * Looks at the user's Pages first, then at Pages owned by their Business portfolios
 * (Meta hides those from me/accounts unless business_management is granted).
 * Returns { accounts, diagnosis }: diagnosis explains an empty result.
 */
export async function findInstagramAccounts(token) {
  if (/^IG/i.test(token)) {
    throw new GraphError("This is an Instagram Login token.", {
      hint:
        "This token starts with “IG”, so it comes from the “Instagram Login” setup. Outlier Spotter needs a token from the " +
        "Facebook Login setup, which starts with “EAA”. See the Setup guide, step 2.",
    });
  }

  const pagesBody = await graphGet("me/accounts", { fields: IG_FIELDS, limit: "100" }, token);
  const pages = [...(pagesBody.data || [])];
  const businesses = [];
  const found = new Map(toAccounts(pages).map((a) => [a.id, a]));

  // Which permissions were actually granted tells us why nothing came back.
  let granted = [];
  try {
    const perms = await graphGet("me/permissions", {}, token);
    granted = (perms.data || []).filter((p) => p.status === "granted").map((p) => p.permission);
  } catch { /* not fatal */ }

  // Pages that belong to a Business portfolio.
  if (granted.includes("business_management")) {
    try {
      const biz = await graphGet(
        "me/businesses",
        { fields: `name,owned_pages.limit(100){${IG_FIELDS}},client_pages.limit(100){${IG_FIELDS}}`, limit: "50" },
        token,
      );
      for (const b of biz.data || []) {
        const bizPages = [...(b.owned_pages?.data || []), ...(b.client_pages?.data || [])];
        pages.push(...bizPages.filter((p) => !pages.some((q) => q.name === p.name)));
        businesses.push(b.name);
        for (const a of toAccounts(bizPages)) found.set(a.id, a);
      }
    } catch { /* fall through to the diagnosis */ }
  }

  const accounts = [...found.values()];
  if (accounts.length) return { accounts, diagnosis: null };

  const missing = granted.length ? REQUIRED_PERMISSIONS.filter((p) => !granted.includes(p)) : [];
  let diagnosis;
  if (missing.length) {
    diagnosis = `Your token is missing these permissions: ${missing.join(", ")}. Add them in the Graph API Explorer and generate a new token.`;
  } else if (pages.length) {
    const names = pages.map((p) => p.name).slice(0, 3).join(", ");
    const many = pages.length > 1;
    diagnosis =
      `The token can see your Page${many ? "s" : ""} (${names}) but no Instagram Business/Creator account is linked to ${many ? "them" : "it"}. ` +
      "Link your Instagram account to the Page (Page settings → Linked accounts → Instagram), and make sure it's a Business or " +
      "Creator account, then try again. Linking only in Accounts Centre isn't enough.";
  } else if (!granted.includes("business_management")) {
    diagnosis =
      "The token can't see any Facebook Page. Either your Page wasn't ticked when you generated the token, or it belongs to a " +
      "Business portfolio. Generate a new token, tick your Page and Instagram account in Meta's dialog, and if your Page is in a " +
      "Business portfolio also add the business_management permission.";
  } else {
    const where = businesses.length
      ? `It can see your Business portfolio${businesses.length > 1 ? "s" : ""} (${businesses.slice(0, 3).join(", ")}) but no Page in ${businesses.length > 1 ? "them" : "it"}.`
      : "It can't see any Business portfolio either.";
    diagnosis =
      `The token can't see any Facebook Page. ${where} Check that you're an admin of the Page with full control, then generate a ` +
      "new token and tick the Page and your Instagram account in Meta's dialog (use “Edit previous settings” if Meta skips that step).";
  }
  return { accounts: [], diagnosis };
}

/**
 * Reads a public Business/Creator profile and up to `maxPosts` of its recent media.
 * onProgress(count) is called after each page.
 */
export async function fetchProfile(username, { token, igUserId, maxPosts = 50, signal, onProgress } = {}) {
  let fields = MEDIA_FIELDS;
  let after = null;
  let profile = null;
  const media = [];

  while (media.length < maxPosts) {
    const pageSize = Math.min(50, maxPosts - media.length);
    const edge = `media.limit(${pageSize})${after ? `.after(${after})` : ""}{${fields.join(",")}}`;
    const query = `business_discovery.username(${username}){username,name,followers_count,media_count,profile_picture_url,${edge}}`;

    let body;
    try {
      body = await graphGet(igUserId, { fields: query }, token, { signal });
    } catch (e) {
      // Some API versions refuse view_count on certain media; retry once without it.
      if (e instanceof GraphError && /view_count/i.test(e.message) && fields.includes("view_count")) {
        fields = fields.filter((f) => f !== "view_count");
        continue;
      }
      throw e;
    }

    const bd = body.business_discovery;
    if (!bd) throw new GraphError("Meta didn't return this profile.", { hint: hintFor({ code: 110 }) });
    if (!profile) {
      profile = {
        username: bd.username,
        name: bd.name || null,
        followers: bd.followers_count ?? null,
        mediaCount: bd.media_count ?? null,
        picture: bd.profile_picture_url || null,
      };
    }
    const page = bd.media?.data || [];
    media.push(...page);
    onProgress?.(media.length);

    after = bd.media?.paging?.cursors?.after;
    // Business discovery gives cursors but no "next" link, so stop on a short page.
    if (!after || page.length < pageSize) break;
  }

  return { profile, media: media.slice(0, maxPosts), viewsAvailable: fields.includes("view_count") };
}
