# Blue Check Hider

A cross-browser extension that hides posts from blue-check verified users on X/Twitter.

## Features

- **Soft hide** (default): Collapses the tweet and shows a compact bar with a **View** button.
- **Hard hide**: Removes the tweet completely from the timeline.
- **Live counter** in the popup shows how many tweets were hidden on the current page.
- Only hides tweets where the **tweet author** is blue-check verified. Quote-tweets from non-verified users are left alone.
- Works dynamically as you scroll and navigate the X single-page app.

## Supported browsers

- Google Chrome (Manifest V3)
- Microsoft Edge (Manifest V3)
- Mozilla Firefox (Manifest V2)

## Project structure

```
blue-check-hide/
├── manifests/
│   ├── manifest-v2.json      # Firefox
│   └── manifest-v3.json      # Chrome / Edge
├── src/
│   ├── content.js            # Detection and hide logic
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
