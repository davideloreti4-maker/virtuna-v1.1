/** TikTok, Instagram, Threads (`Barcelona`) and Facebook open links in their own web views, as does any Android app
 *  through the system WebView (`; wv)`). Google refuses sign-in there (`disallowed_useragent`), so card 7 hides the
 *  Google button in them. */
const IN_APP = /musical_ly|BytedanceWebview|trill_|\bInstagram\b|FBAN|FBAV|Barcelona|; wv\)/;

export function isInAppBrowser(ua: string): boolean {
  return IN_APP.test(ua);
}
