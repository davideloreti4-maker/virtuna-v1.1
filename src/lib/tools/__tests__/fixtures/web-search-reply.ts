/**
 * A real Responses reply to one `web_search` lookup (2026-12-07, qwen4-max, the body `webRequest` builds),
 * trimmed: each `web_search_call` keeps 5 of its returned addresses, including the one the answer cites and
 * the tracking-parameter one; the message is verbatim. `annotations` was empty in the real reply.
 */
export const WEB_SEARCH_REPLY = {
  output: [
    {
      type: "web_search_call",
      status: "completed",
      action: {
        type: "search",
        query: "TikTok maximum video length upload mobile app 2026",
        sources: [
          { type: "url", url: "https://outfeed.ai/blog/how-long-can-tiktok-videos-be/" },
          { type: "url", url: "https://deepege.com/en/guides/tiktok-video-length/" },
          { type: "url", url: "https://metricool.com/tiktok-video-length/" },
          { type: "url", url: "https://www.obsbot.com/blog/tiktok/how-to-make-a-tiktok-longer?srsltid=AY6E9621ROz" },
          { type: "url", url: "https://www.tiktok.com/discover/can-you-upload-videos-longer-than-10-minutes" },
        ],
      },
    },
    {
      type: "web_search_call",
      status: "completed",
      action: {
        type: "search",
        query: "TikTok support creating a TikTok video length 10 minutes upload 60 minutes",
        sources: [
          { type: "url", url: "https://wccftech.com/tiktok-tests-60-minute-video-uploads/" },
          { type: "url", url: "https://www.engadget.com/tiktok-time-limit-10-minutes-174130936.html" },
          { type: "url", url: "https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools" },
          { type: "url", url: "https://support.tiktok.com/en/using-tiktok/creating-videos/tiktok-stories" },
          { type: "url", url: "https://support.tiktok.com/en/using-tiktok/creating-videos/sounds" },
        ],
      },
    },
    {
      type: "message",
      role: "assistant",
      status: "completed",
      content: [
        {
          type: "output_text",
          annotations: [],
          text:
            "TikTok’s official support page says videos **uploaded in the TikTok app can be up to 60 minutes long**. " +
            "Videos recorded with TikTok’s camera are capped at 10 minutes.\n\nSources:\n" +
            "- Camera tools — TikTok Support, https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools, accessed December 7, 2026",
        },
      ],
    },
  ],
};
