// Pure analysis helpers: no DOM, no network. Tested in tests/analysis.test.mjs.

const TYPE_LABELS = { REELS: "Reel", CAROUSEL_ALBUM: "Carousel", VIDEO: "Video", IMAGE: "Photo" };

/** Turn one Graph API media object into the shape the app uses. */
export function normalizeMedia(m) {
  const type =
    m.media_product_type === "REELS" ? "Reel" : TYPE_LABELS[m.media_type] || "Post";
  const likes = Number.isFinite(m.like_count) ? m.like_count : null; // null = hidden by owner
  const comments = Number.isFinite(m.comments_count) ? m.comments_count : 0;
  const views = Number.isFinite(m.view_count) && m.view_count > 0 ? m.view_count : null;
  return {
    id: String(m.id),
    caption: (m.caption || "").trim(),
    type,
    timestamp: new Date(m.timestamp),
    permalink: m.permalink || null,
    thumbnail: m.thumbnail_url || (m.media_type === "IMAGE" ? m.media_url : null) || null,
    likes,
    likesHidden: likes === null,
    comments,
    interactions: (likes || 0) + comments,
    views,
  };
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Trailing moving average over a series of numbers (window includes current point). */
export function movingAverage(values, window = 5) {
  return values.map((_, i) => mean(values.slice(Math.max(0, i - window + 1), i + 1)));
}

/**
 * Score every post against the profile's own average.
 * threshold: a post is flagged when its value is more than `threshold` × the average.
 */
export function analyse(posts, { threshold = 1, trendWindow = 5 } = {}) {
  const sorted = [...posts].sort((a, b) => a.timestamp - b.timestamp);

  const withViews = sorted.filter((p) => p.views !== null);
  const avgViews = mean(withViews.map((p) => p.views));
  const avgInteractions = mean(sorted.map((p) => p.interactions));

  const scored = sorted.map((p) => {
    const viewsX = p.views !== null && avgViews > 0 ? p.views / avgViews : null;
    const interX = avgInteractions > 0 ? p.interactions / avgInteractions : null;
    const viewsOutlier = viewsX !== null && viewsX > threshold;
    const interOutlier = interX !== null && interX > threshold;
    return {
      ...p,
      viewsX,
      interX,
      viewsOutlier,
      interOutlier,
      isOutlier: viewsOutlier || interOutlier,
      score: Math.max(viewsX ?? 0, interX ?? 0),
    };
  });

  const viewTrend = movingAverage(withViews.map((p) => p.views), trendWindow);
  const interTrend = movingAverage(sorted.map((p) => p.interactions), trendWindow);

  return {
    posts: scored,
    avgViews,
    avgInteractions,
    reelCount: withViews.length,
    outlierCount: scored.filter((p) => p.isOutlier).length,
    viewTrend: withViews.map((p, i) => ({ x: p.timestamp, y: viewTrend[i] })),
    interTrend: sorted.map((p, i) => ({ x: p.timestamp, y: interTrend[i] })),
    anyLikesHidden: scored.some((p) => p.likesHidden),
  };
}

/** Accepts "@name", "name", or an instagram.com URL. Returns a clean username or null. */
export function parseUsername(raw) {
  let s = String(raw || "").trim();
  if (!s) return null;
  const url = s.match(/instagram\.com\/([^/?#\s]+)/i);
  if (url) s = url[1];
  s = s.replace(/^@/, "");
  return /^[A-Za-z0-9._]{1,30}$/.test(s) ? s.toLowerCase() : null;
}

/** Split a free-text list (commas, spaces, new lines) into unique valid usernames. */
export function parseUsernameList(text) {
  const out = [];
  const invalid = [];
  for (const part of String(text || "").split(/[\s,;]+/)) {
    if (!part) continue;
    const u = parseUsername(part);
    if (u) {
      if (!out.includes(u)) out.push(u);
    } else invalid.push(part);
  }
  return { usernames: out, invalid };
}
