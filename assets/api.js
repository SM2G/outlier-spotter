// Talks to Meta's Graph API straight from the browser.
// The token is only ever sent to graph.facebook.com.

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
  if (code === 100) return "Meta rejected the request. Check that the Instagram account ID is correct.";
  return null;
}

async function graphGet(path, params, token, { signal } = {}) {
  const url = new URL(`${GRAPH}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("access_token", token);

  let res;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if (e.name === "AbortError") throw e;
    throw new GraphError("Couldn't reach Meta. Check your internet connection.");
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
  return body.username || null;
}

/** Lists the Instagram professional accounts linked to the token's Facebook Pages. */
export async function findInstagramAccounts(token) {
  const body = await graphGet(
    "me/accounts",
    { fields: "name,instagram_business_account{id,username}", limit: "100" },
    token,
  );
  return (body.data || [])
    .filter((p) => p.instagram_business_account)
    .map((p) => ({
      pageName: p.name,
      id: p.instagram_business_account.id,
      username: p.instagram_business_account.username || null,
    }));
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
