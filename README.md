# Outlier Spotter

A small web tool that finds the Instagram **reels and posts that beat a profile's own average**.

Type one or more profiles, press **Analyse**, and you get:

- **Reel views over time** and **interactions (likes + comments) over time**, with the profile's average and a 5-post trend line
- Above-average posts highlighted in orange, with how many times the average each one reached (e.g. `3.2×`)
- A ranked table of the outliers, linking to each post
- An adjustable bar: flag posts above `1×` average, or raise it to `2×` to see only the big hits

It runs entirely in the browser and is deployed with GitHub Pages.

## Using it

1. Open the site.
2. **Step 1:** paste your Meta access token and press **Find it for me** to fill in your Instagram account ID. ([How to get a token](docs/meta-access-token.md))
3. **Step 2:** enter profiles (usernames or links) and press **Analyse**.

No token yet? Press **Try with demo data**.

Only **Business and Creator** profiles can be analysed — Meta's API doesn't expose personal accounts. Views are reported for reels only.

## Privacy

Your token stays in your browser and is sent only to `graph.facebook.com`. There's no server. "Remember on this device" keeps it in local storage; otherwise it's forgotten when the tab closes.

## Docs

- [Getting a Meta access token](docs/meta-access-token.md)
- [Publishing on GitHub Pages](docs/deploy-github-pages.md)

## Development

```bash
python3 -m http.server 8000   # serve locally
npm test                      # analysis unit tests (Node 20+)
```
