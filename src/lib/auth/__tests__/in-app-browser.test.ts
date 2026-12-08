/**
 * in-app-browser.test.ts — the funnel's identity gate.
 *
 * A false negative here (we say "real browser", it is actually a webview) shows the
 * visitor a Google button that Google will refuse, at the exact moment they were
 * ready to pay. So the real UA strings are pinned, per source app.
 */

import { describe, it, expect } from "vitest";
import {
  isInAppBrowser,
  isGoogleOAuthAvailable,
} from "@/lib/auth/in-app-browser";

/** Real-world UA strings, kept verbatim — abbreviating them defeats the point. */
const IN_APP = {
  tiktok_ios:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_34.5.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/US",
  tiktok_android:
    "Mozilla/5.0 (Linux; Android 13; SM-S918B Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 BytedanceWebview/d8a21c6",
  tiktok_trill:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 trill_2022905030 JsSdk/2.0",
  instagram_ios:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 320.0.0.28.107 (iPhone14,2; iOS 17_4; en_US)",
  facebook_ios:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/452.0.0.36.107]",
  snapchat:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Snapchat/12.72.0.42",
  android_generic_wv:
    "Mozilla/5.0 (Linux; Android 12; Pixel 6 Build/SQ3A.220705.003; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/103.0.0.0 Mobile Safari/537.36",
  // From the funnel plan (Task 10), of the published forms, not captured on a device; Task 19 records real ones.
  tiktok_ios_full:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_35.1.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/GB isDarkMode/1 WKWebView/1 RevealType/Dialog BytedanceWebview/d8a21c6",
  tiktok_android_trill:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.6367.179 Mobile Safari/537.36 trill_350104 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/musical_ly app_version/35.1.4 ByteLocale/en BytedanceWebview/d8a21c6",
  instagram_ios_full:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 334.0.4.32.98 (iPhone15,2; iOS 17_5; en_GB; en; scale=3.00; 1179x2556; 612283447)",
  facebook_ios_fbbv:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/470.0.0.43.109;FBBV/617335617]",
  // inapp-spy's fixtures (github.com/shalanah/inapp-spy, src/tests/mobile.ts, THREADS), verbatim.
  threads_android:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240905.003; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.58 Mobile Safari/537.36 Barcelona 355.0.0.39.109 Android (34/14; 420dpi; 1080x2205; Google/google; Pixel 8; shiba; shiba; en_US; 657318936)",
  // The default reduced WebView UA, Android Developers Blog "User-Agent Reduction on Android WebView" (2024-12).
  android_webview_reduced:
    "Mozilla/5.0 (Linux; Android 10; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36",
} as const;

const REAL_BROWSER = {
  ios_safari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  android_chrome:
    "Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
  mac_chrome:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  windows_firefox:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0",
  // inapp-spy's fixtures (src/tests/mobile.ts CHROME, FIREFOX; src/tests/desktop.ts), verbatim.
  ios_chrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 10_2_1 like Mac OS X) AppleWebKit/602.1.50 (KHTML, like Gecko) CriOS/58.0.3029.113 Mobile/14D27 Safari/602.1",
  android_chrome_reduced:
    "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.6668.100 Mobile Safari/537.36",
  mac_safari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  ios_firefox:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/130.1  Mobile/15E148 Safari/605.1.15",
} as const;

describe("isInAppBrowser", () => {
  for (const [name, ua] of Object.entries(IN_APP)) {
    it(`detects ${name}`, () => {
      expect(isInAppBrowser(ua)).toBe(true);
    });
  }

  for (const [name, ua] of Object.entries(REAL_BROWSER)) {
    it(`does NOT flag ${name}`, () => {
      expect(isInAppBrowser(ua)).toBe(false);
    });
  }

  it("treats a missing UA as a real browser", () => {
    // Fail open: a bot or a stripped UA should not be denied the Google button.
    // The OTP path works either way, so the optimistic default costs nothing.
    expect(isInAppBrowser(null)).toBe(false);
    expect(isInAppBrowser(undefined)).toBe(false);
    expect(isInAppBrowser("")).toBe(false);
  });

  it("detects Threads by its own token, not only by Android's `; wv)`", () => {
    // NOT a real UA: threads_android with its Android WebView marker removed, so the `Barcelona` pattern is what
    // decides (Threads on iPhone carries no `; wv)`). No public iOS Threads string was found; Task 19 records one.
    const tokenOnly = IN_APP.threads_android.replace("; wv)", ")");
    expect(tokenOnly).not.toMatch(/;\s*wv\)/);
    expect(isInAppBrowser(tokenOnly)).toBe(true);
  });

  it("does not mistake desktop Safari's 'Version/' token for a webview", () => {
    // Guard against a lazy /Version\/4.0/ style pattern creeping in — Android
    // WebView and desktop Safari both carry a Version token.
    expect(isInAppBrowser(REAL_BROWSER.ios_safari)).toBe(false);
  });
});

describe("isGoogleOAuthAvailable", () => {
  it("hides Google inside every in-app browser", () => {
    for (const ua of Object.values(IN_APP)) {
      expect(isGoogleOAuthAvailable(ua)).toBe(false);
    }
  });

  it("offers Google in real browsers", () => {
    for (const ua of Object.values(REAL_BROWSER)) {
      expect(isGoogleOAuthAvailable(ua)).toBe(true);
    }
  });
});
