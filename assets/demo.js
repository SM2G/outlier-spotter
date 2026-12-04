// Made-up sample data so the tool can be tried without a Meta token.
// Deterministic per username, so the same name always gives the same demo.

function seededRandom(seedText) {
  let h = 2166136261;
  for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CAPTIONS = [
  "Behind the scenes of today's shoot", "3 tips nobody tells you", "Morning routine, honest version",
  "We tried the viral trend", "Before vs after", "Quick tutorial: start to finish", "Answering your questions",
  "This took 40 attempts", "New drop is live", "Day in the life", "Unpopular opinion", "Packing an order with me",
  "The mistake I made for years", "Studio tour", "Reacting to your comments", "One-minute recipe",
];

export function demoProfile(username, maxPosts = 50) {
  const rnd = seededRandom(username);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const baseViews = 4000 + rnd() * 30000;
  const n = Math.min(maxPosts, 36 + Math.floor(rnd() * 12));
  const now = Date.UTC(2026, 11, 3, 12);
  const media = [];
  let daysAgo = n * 3;

  for (let i = 0; i < n; i++) {
    daysAgo -= 1.5 + rnd() * 3;
    const growth = 1 + (i / n) * 0.6;
    const r = rnd();
    const isReel = r < 0.7;
    const isCarousel = !isReel && r < 0.88;
    const viral = rnd() < 0.1 ? 3 + rnd() * 5 : 1;
    const views = Math.round(baseViews * growth * Math.exp(gauss() * 0.45) * viral);
    const likes = Math.round((isReel ? views : baseViews * growth * 0.6) * (0.03 + rnd() * 0.04) * (isReel ? 1 : viral));
    const comments = Math.round(likes * (0.01 + rnd() * 0.04));
    const id = `demo_${username}_${i}`;
    media.push({
      id,
      caption: CAPTIONS[Math.floor(rnd() * CAPTIONS.length)],
      media_type: isReel ? "VIDEO" : isCarousel ? "CAROUSEL_ALBUM" : "IMAGE",
      media_product_type: isReel ? "REELS" : "FEED",
      timestamp: new Date(now - daysAgo * 86400000).toISOString(),
      permalink: null,
      like_count: likes,
      comments_count: comments,
      view_count: isReel ? views : undefined,
    });
  }

  return {
    profile: {
      username,
      name: `${username} (demo)`,
      followers: Math.round(baseViews * (3 + rnd() * 6)),
      mediaCount: n + Math.floor(rnd() * 200),
      picture: null,
    },
    media: media.reverse(),
    viewsAvailable: true,
  };
}
