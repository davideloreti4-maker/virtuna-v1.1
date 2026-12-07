/** TikTok, Instagram and Facebook open links in their own web views. Google refuses sign-in there
 *  (`disallowed_useragent`), so card 7 hides the Google button in them. */
const IN_APP = /musical_ly|BytedanceWebview|trill_|\bInstagram\b|FBAN|FBAV/;

export function isInAppBrowser(ua: string): boolean {
  return IN_APP.test(ua);
}
