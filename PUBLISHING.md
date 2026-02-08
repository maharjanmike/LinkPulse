# Publishing LinkPulse to the Chrome Web Store

## Prerequisites

1. **Google Developer Account** — Register at https://chrome.google.com/webstore/devconsole
   - One-time registration fee of **$5 USD**
   - You need a Google account

2. **Store assets** (required for submission):

   | Asset | Size | Notes |
   |-------|------|-------|
   | Icon | 128x128 px | Already in `icons/icon128.png` |
   | Promotional tile (small) | 440x280 px | Screenshot or graphic for the store listing |
   | Screenshots | 1280x800 or 640x400 | At least 1, up to 5 |
   | Promotional tile (large) | 920x680 px | Optional but recommended |
   | Marquee | 1400x560 px | Optional, for featured placement |

## Step-by-Step Publishing

### 1. Prepare the ZIP

Package only the extension files (no docs, no dev files):

```
linkpulse.zip
  ├── manifest.json
  ├── background.js
  ├── content.js
  ├── popup.html
  ├── popup.css
  ├── popup.js
  ├── results.html
  └── icons/
      ├── icon16.png
      ├── icon48.png
      └── icon128.png
```

To create the ZIP, run from the project folder:

```bash
# Windows (PowerShell)
Compress-Archive -Path manifest.json, background.js, content.js, popup.html, popup.css, popup.js, results.html, icons -DestinationPath linkpulse.zip

# Or manually: select all the files above, right-click > "Compress to ZIP file"
```

### 2. Go to the Chrome Developer Dashboard

Navigate to: https://chrome.google.com/webstore/devconsole

### 3. Create a new item

- Click **"New Item"**
- Upload your `linkpulse.zip`

### 4. Fill in the store listing

**Name:** LinkPulse

**Summary (132 chars max):**
```
Instantly scan any webpage for broken links. Real-time status codes, filtering, CSV export.
```

**Description:**
```
LinkPulse scans all links on the current page and checks if they're alive or broken — in real time.

Features:
• One-click scan — hit "Scan Page" and watch results stream in live
• Color-coded status — green (OK), red (broken), yellow (redirect)
• Status codes — see the exact HTTP code (200, 404, 500, etc.) for every link
• Smart stats bar — clickable chips to filter by Total / OK / Broken / Redirect
• Search — find links by URL or link text
• Sort — by page order, status code, or URL alphabetically
• CSV export — download a full report of all scanned links
• Open in tab — pop results out into a full browser tab for a bigger view
• Persistent scan — closing the popup won't stop the scan; reopen to see progress
• Badge count — extension icon shows the number of broken links found

Perfect for developers, QA testers, content editors, and SEO professionals who need to quickly verify that all links on a page are working.

How it works:
1. Navigate to any webpage
2. Click the LinkPulse icon
3. Click "Scan Page"
4. See results in real time with color-coded status indicators

Privacy:
LinkPulse only activates when you click it. It reads links from the current page and makes HTTP requests to check their status. No data is collected, stored, or sent to any third party.
```

**Category:** Developer Tools

**Language:** English

### 5. Upload screenshots

Take screenshots of the extension in action:
1. The popup showing scan results with mixed statuses (green/red/yellow)
2. The stats bar with filter active
3. The full-tab results view
4. The progress bar mid-scan

### 6. Set privacy practices

- **Single purpose:** Check links on a webpage for broken/redirect status
- **Permissions justification:**
  - `activeTab` — To read links from the page the user is viewing
  - `scripting` — To inject the content script that extracts links
  - `host_permissions: <all_urls>` — To make HTTP requests to any URL found on the page
- **Data use:** No user data is collected, stored, or transmitted

### 7. Submit for review

- Click **"Submit for Review"**
- Google reviews typically take **1-3 business days**
- You'll get an email when it's approved or if changes are needed

## Common Rejection Reasons & How to Avoid Them

| Reason | Fix |
|--------|-----|
| Missing or misleading description | Be accurate about what the extension does |
| `<all_urls>` without justification | Explain it's needed to check link targets on any domain |
| No privacy policy | Add a simple privacy policy (see below) |
| Screenshots don't match functionality | Use real screenshots, not mockups |

## Privacy Policy (required if using host_permissions)

You'll need a URL to a privacy policy. You can host a simple one on GitHub Pages or any static site:

```
Privacy Policy for LinkPulse

LinkPulse does not collect, store, or transmit any personal data.

What LinkPulse does:
- Reads anchor tags (<a>) from the webpage you are currently viewing
- Makes HTTP HEAD/GET requests to check if those links are reachable
- Displays the results locally in the extension popup or a browser tab

All processing happens locally in your browser. No data is sent to any external server owned by LinkPulse. The HTTP requests go directly from your browser to the link targets, exactly as if you clicked each link yourself.

LinkPulse has no analytics, no tracking, no accounts, and no server-side components.
```

## Updating the Extension

1. Increment the `version` in `manifest.json` (e.g., `"1.0.1"`)
2. Create a new ZIP
3. Go to the Developer Dashboard
4. Click on LinkPulse > **Package** > **Upload new package**
5. Submit for review
