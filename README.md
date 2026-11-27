# Blue Check Hider

A cross-browser extension that hides posts from blue-check verified users on X/Twitter.

## Features

- **Soft hide** (default): Blurs the tweet body, media, and engagement bar in place (preserving the post's original height so X's virtualized timeline never jumps or twitches) while keeping the author header visible and displaying a centered **View** overlay. Clicking **View** reveals the post and replaces the overlay with a compact **Hide** button.
- **Hard hide**: Filters blue-check posts out of X's timeline API responses before they render so non-verified posts stack continuously with no blank gaps or scroll twitching.
- **Live counter** in the popup shows how many tweets were hidden on the current page.
- Only hides tweets where the **tweet author** is blue-check verified. Quote-tweets from non-verified users are left alone.
- Works dynamically as you scroll, open individual posts, and navigate the X single-page app.

### Soft hide preview

![Soft hide preview](docs/soft-hide.jpg)

## Supported browsers

- Google Chrome (Manifest V3)
- Microsoft Edge (Manifest V3)
- Mozilla Firefox (Manifest V2)

## Project structure

```
blue-check-hide/
├── docs/
│   └── soft-hide.jpg         # Soft hide screenshot
├── manifests/
│   ├── manifest-v2.json      # Firefox
│   └── manifest-v3.json      # Chrome / Edge
├── src/
│   ├── content.js            # DOM detection and soft/focal hide logic
│   ├── interceptor.js        # MAIN-world timeline API filter for hard hide
│   ├── popup.html            # Extension popup UI
│   ├── popup.js              # Popup logic
│   └── popup.css             # Popup styles
├── icons/                    # Extension icons
├── build.js                  # Cross-browser build script
├── package.json
└── README.md
```

## Build

### Build all browsers

```bash
npm run build
```

### Build a specific browser

```bash
npm run build:chrome
npm run build:edge
npm run build:firefox
```

Output is placed in:

- `dist/chrome/`
- `dist/edge/`
- `dist/firefox/`

## Load the extension

### Chrome / Edge

1. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select the `dist/chrome` or `dist/edge` folder.

### Firefox

1. Open `about:debugging`.
2. Click **This Firefox**.
3. Click **Load Temporary Add-on…**.
4. Select `dist/firefox/manifest.json`.

## Usage

1. Navigate to [x.com](https://x.com) or [twitter.com](https://twitter.com).
2. Click the Blue Check Hider icon in your browser toolbar.
3. Choose **Soft hide** or **Hard hide**.
4. The counter shows how many blue-check tweets were hidden on the current page.

## License

MIT
