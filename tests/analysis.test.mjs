// Run with: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyse, normalizeMedia, parseUsername, parseUsernameList, movingAverage } from "../assets/analysis.js";

const media = (id, day, { views, likes = 10, comments = 0, reel = true } = {}) =>
  normalizeMedia({
    id, timestamp: `2026-11-${String(day).padStart(2, "0")}T10:00:00+0000`,
    media_type: reel ? "VIDEO" : "IMAGE", media_product_type: reel ? "REELS" : "FEED",
    like_count: likes, comments_count: comments, view_count: views,
  });

test("flags posts above the profile's average", () => {
  const posts = [
    media("a", 1, { views: 100, likes: 10 }),
    media("b", 2, { views: 100, likes: 10 }),
    media("c", 3, { views: 400, likes: 40 }),
  ];
  const r = analyse(posts);
  assert.equal(r.avgViews, 200);
  assert.equal(r.avgInteractions, 20);
  assert.deepEqual(r.posts.map((p) => p.isOutlier), [false, false, true]);
  assert.equal(r.posts[2].viewsX, 2);
  assert.equal(r.outlierCount, 1);
});

test("threshold raises the bar", () => {
  const posts = [media("a", 1, { views: 100 }), media("b", 2, { views: 100 }), media("c", 3, { views: 400 })];
  assert.equal(analyse(posts, { threshold: 2 }).posts[2].viewsOutlier, false);
  assert.equal(analyse(posts, { threshold: 1.9 }).posts[2].viewsOutlier, true);
});

test("photos without views don't drag down the reel average", () => {
  const posts = [media("a", 1, { views: 100 }), media("b", 2, { views: 300 }), media("p", 3, { reel: false })];
  const r = analyse(posts);
  assert.equal(r.avgViews, 200);
  assert.equal(r.reelCount, 2);
  assert.equal(r.posts.find((p) => p.id === "p").viewsX, null);
});

test("hidden likes count as zero and are reported", () => {
  const p = normalizeMedia({ id: 1, timestamp: "2026-11-01T00:00:00+0000", media_type: "IMAGE", comments_count: 5 });
  assert.equal(p.likesHidden, true);
  assert.equal(p.interactions, 5);
  assert.equal(analyse([p]).anyLikesHidden, true);
});

test("posts are sorted oldest first and trend follows them", () => {
  const r = analyse([media("b", 5, { views: 300 }), media("a", 1, { views: 100 })]);
  assert.deepEqual(r.posts.map((p) => p.id), ["a", "b"]);
  assert.deepEqual(r.viewTrend.map((t) => t.y), [100, 200]);
});

test("movingAverage is trailing", () => {
  assert.deepEqual(movingAverage([2, 4, 6, 8], 2), [2, 3, 5, 7]);
});

test("empty input is safe", () => {
  const r = analyse([]);
  assert.equal(r.outlierCount, 0);
  assert.equal(r.avgViews, 0);
});

test("username parsing", () => {
  assert.equal(parseUsername("@NatGeo"), "natgeo");
  assert.equal(parseUsername("https://www.instagram.com/nasa/?hl=en"), "nasa");
  assert.equal(parseUsername("bad name!"), null);
  assert.equal(parseUsername("x){evil}"), null);
  assert.deepEqual(parseUsernameList("@a, b\nb  c.d"), { usernames: ["a", "b", "c.d"], invalid: [] });
  assert.deepEqual(parseUsernameList("ok, no!").invalid, ["no!"]);
});
