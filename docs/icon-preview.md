# App Icon & Splash Safe-Zone Reference

- **App Icons (Size 1):** `40%` adaptive scale (~`60%` of Android's visible 72dp mask, `-1.0%` optical vertical offset) on `#EFEFEF`.
- **Splash Screen (`#EFEFEF`):** `84%` canvas fill in `assets/images/splash.png` paired with `"imageWidth": 180` in `app.json` (~`151dp` visible, cleanly inside Android 12+'s circular splash safe zone).

![App Icon and Splash Preview](./icon-preview.png)

## Applied Asset & Config Spec
- `assets/images/adaptive-icon.png` (`1024×1024`, transparent RGBA, `40%` scale)
- `assets/images/adaptive-icon-monochrome.png` (`1024×1024`, transparent white silhouette, `40%` scale for Android 13+ Material You themed icons)
- `assets/images/icon.png` (`1024×1024`, opaque `#EFEFEF` RGB, `60%` scale matching the adaptive icon's visible proportion)
- `assets/images/splash.png` (`1024×1024`, transparent RGBA, `84%` fill)
- `assets/images/favicon.png` (`48×48`, transparent RGBA, `92%` fill)
- `app.json` — wired `android.adaptiveIcon.monochromeImage` and updated `expo-splash-screen` to `"backgroundColor": "#efefef"` + `"imageWidth": 180`
