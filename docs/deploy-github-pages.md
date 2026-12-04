# Publishing on GitHub Pages

Outlier Spotter is a static site (HTML, CSS and JavaScript, no build step and no server), so GitHub Pages can host it as-is.

## One-time setup

1. Push this repository to GitHub:
   ```bash
   git add .
   git commit -m "Outlier Spotter"
   git branch -M main
   git remote add origin https://github.com/<your-user>/outlier_spotter.git
   git push -u origin main
   ```
2. On GitHub, open the repo's **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to *Deploy from a branch*, **Branch** to `main` and folder to **`/ (root)`**. Save.
   (Not `/docs` — that folder holds this documentation, not the site.)
4. After a minute the site is live at `https://<your-user>.github.io/outlier_spotter/`.

Every push to `main` redeploys automatically.

## How your users use it

Users just open the URL — no download or clone. In step 1 they paste their own access token and Instagram account ID (see [meta-access-token.md](meta-access-token.md)). Keys stay in each user's own browser; nothing is stored in the repo or on GitHub.

They can press **Try with demo data** to see how it works before setting up Meta.

## Files

| Path | Purpose |
|---|---|
| `index.html` | The page |
| `assets/app.js` | UI: key form, analyse flow, results, table |
| `assets/api.js` | Calls to Meta's Graph API (`business_discovery`) |
| `assets/analysis.js` | Averages, multipliers, outlier flags, trend |
| `assets/chart.js` | Dependency-free SVG charts with hover tooltips |
| `assets/demo.js` | Made-up sample data |
| `assets/style.css` | Styles (dark by default, plus light) |
| `assets/theme.js` | Applies the saved theme (and folded setup) before the page paints |
| `assets/fonts/` | Self-hosted Inter and Space Grotesk (SIL Open Font License) |
| `tests/` | Unit tests for the analysis (`npm test`, Node 20+) |
| `.nojekyll` | Tells Pages to serve files as-is |

## Running locally

ES modules need a web server (opening the file directly won't work):

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Updating the Graph API version

The version is set once in `assets/api.js` (`GRAPH_VERSION`). Meta supports each version for about two years; bump it when Meta deprecates the current one.
