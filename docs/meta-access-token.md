# Getting a Meta access token

Outlier Spotter reads Instagram data through Meta's official **Instagram Graph API**. To use it you need two things, which you paste into step 1 of the tool:

| What | Looks like | Where it comes from |
|---|---|---|
| **Access token** | `EAAG…` (a long string) | Graph API Explorer, steps 3–5 below |
| **Instagram account ID** | `17841…` (a long number) | The tool's **Find it for me** button, or step 6 |

Meta calls it an *access token*, not an API key. It's free.

> Meta renames menus in its developer dashboard fairly often, so the labels you see may differ slightly from the ones below.

## Before you start

- Your Instagram account must be a **Business** or **Creator** account. In the Instagram app: *Settings → Account type and tools → Switch to professional account*.
- It must be linked to a **Facebook Page** that you are an admin of. Create a Page if you don't have one, then link it from the Page's settings (*Linked accounts → Instagram*) or from Instagram's *Accounts Centre*.

You only analyse *other* profiles with this token, but Meta requires your own professional account to make the requests.

## Steps

1. **Register as a developer.** Go to [developers.facebook.com](https://developers.facebook.com), sign in with Facebook and follow *Get Started*.

2. **Create an app.** *My Apps → Create App.* Choose the Instagram use case, or the **Business** app type if you're offered types. Inside the app, pick the Instagram setup **with Facebook Login** — the "Instagram Login" setup can't look up other accounts.

3. **Open the [Graph API Explorer](https://developers.facebook.com/tools/explorer/)** and select your app in the *Meta App* dropdown.

4. **Add these permissions** in the *Permissions* box:
   - `instagram_basic`
   - `instagram_manage_insights`
   - `pages_read_engagement`
   - `pages_show_list` (lets the tool find your account ID)
   - `business_management` and `ads_read` — only if your Page belongs to a Business portfolio (Business Manager)

5. **Click *Generate Access Token***. In Meta's dialog, **tick your Facebook Page and your Instagram account**; if you skip them, *Find it for me* can't find your account ID. Copy the token: it should start with `EAA`. A token starting with `IG` comes from the Instagram Login setup and won't work.

6. **Get your Instagram account ID.** Easiest: paste the token into Outlier Spotter and press **Find it for me**. Or run this in the Explorer:
   ```
   me/accounts?fields=name,instagram_business_account
   ```
   and copy the number under `instagram_business_account` → `id`.

7. **Make the token last longer.** Tokens from the Explorer expire in about one to two hours. Paste yours into the [Access Token Debugger](https://developers.facebook.com/tools/debug/accesstoken/), click **Debug**, then **Extend Access Token**. The new token lasts about 60 days. Paste that one into the tool.

8. **Test it (optional).** In the Explorer, replace `YOUR_ID` with your account ID:
   ```
   YOUR_ID?fields=business_discovery.username(bluebottle){followers_count,media.limit(5){like_count,comments_count,view_count}}
   ```
   If you get numbers back, you're set.

## Keeping it safe

- The token gives read access to your Page and Instagram data. **Don't share it**, post it in issues, or commit it to a repository.
- In Outlier Spotter, the token is kept in your browser only. Tick **Remember on this device** to keep it between visits (stored in the browser's local storage); leave it unticked on a shared computer and it's forgotten when you close the tab. **Forget my keys** removes it.
- The page sends the token only to `graph.facebook.com`. Its Content Security Policy blocks connections anywhere else.
- Never put your **App Secret** into the tool — it isn't needed.

## What you can and can't analyse

- ✅ Public **Business** and **Creator** profiles: likes, comments and **reel views** for recent posts.
- ❌ **Personal** accounts — Meta doesn't expose them.
- ❌ **Age-restricted** business accounts.
- ⚠️ Likes are missing when the owner has hidden them; the tool then counts comments only and marks the post with `*`.
- ⚠️ Views are only reported for reels, so photos and carousels are compared on interactions.

## Troubleshooting

| Message | What to do |
|---|---|
| *Access token is invalid or has expired* | Generate a new token (steps 3–5), extend it (step 7) and paste it in. |
| *Profile wasn't found, or isn't a Business/Creator account* | Check the spelling. Personal accounts can't be analysed. |
| *Token is missing a permission* | Re-generate the token with all permissions from step 4. |
| *This is an Instagram Login token* | Your app uses the Instagram Login setup. Add the Facebook Login setup (step 2) and generate the token in the Graph API Explorer. |
| *Token is missing these permissions: …* | Add the listed permissions in the Explorer and generate a new token. |
| *Token can see your Page but no Instagram account is linked* | Link Instagram to the Page: Page settings → Linked accounts → Instagram. |
| *Token can't see any Facebook Page* | Generate a new token and tick your Page and Instagram account in Meta's dialog. If the Page is in a Business portfolio, add `business_management`. |
| *Couldn't reach Meta (graph.facebook.com)* | An ad blocker or privacy feature is blocking Facebook's domain: Brave Shields, uBlock Origin, Privacy Badger, Firefox strict tracking protection, Facebook Container, Safari content blockers, or a VPN/DNS filter. Allow `graph.facebook.com` for the site, or try a private window or another browser. |
| *Rate limit was hit* | Wait a few minutes. Analysing many profiles at 200 posts each uses more calls. |
| *Check that the Instagram account ID is correct* | Use **Find it for me** — it's the Instagram account ID, not your Facebook Page ID. |

If your app is in **Development** mode, it works for you and anyone you add as a tester/developer in the app's *App roles*. Letting arbitrary Meta users generate tokens with your app may need Meta's App Review; each of your users can also create their own app with this guide.
