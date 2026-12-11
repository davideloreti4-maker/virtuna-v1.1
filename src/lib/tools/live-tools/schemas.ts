// src/lib/tools/live-tools/schemas.ts
/**
 * The chat's live tools (spec 2026-12-10-router-askback-tools §5), as the model is offered them: read_video,
 * find_videos and read_creator. Bound by the chat loop only when the route asks (`liveTools`, the CHAT_APIFY_TOOLS
 * flag) on a turn that is not a sealed visitor's. Each spends the Apify free plan, so the loop runs one a turn at
 * most and `cap.ts` holds the whole platform to 20 a day.
 */

export const READ_VIDEO_TOOL = {
  type: "function",
  function: {
    name: "read_video",
    description:
      "Read one TikTok or Instagram video from its link: what is said, its timed beats and why it worked. Takes 30 to 90 " +
      "seconds; tell the creator in a few words that you are reading it before you call this. Use it when they share a " +
      "link and ask about that video.",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "The video's link, copied exactly as the creator gave it." },
      },
      required: ["url"],
    },
  },
} as const;

export const FIND_VIDEOS_TOOL = {
  type: "function",
  function: {
    name: "find_videos",
    description:
      "Search TikTok or Instagram live for proven videos (3x or more over their usual) on a subject, when the library " +
      "has none that fit. Takes about 30 seconds (Instagram about a minute) and adds what it finds to the library. Tell " +
      "the creator you are searching before you call this. query: 2 to 6 words naming the videos' subject. platform: " +
      "tiktok unless the creator asks for Instagram; Instagram searches the words as one hashtag, so 1 to 3 words work " +
      "best there.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "2 to 6 words naming the videos' subject." },
        platform: { type: "string", enum: ["tiktok", "instagram"], description: "Where to search. Default tiktok." },
      },
      required: ["query"],
    },
  },
} as const;

export const READ_CREATOR_TOOL = {
  type: "function",
  function: {
    name: "read_creator",
    description:
      "Read a creator's recent posts: their usual views and their outliers. handle without @; platform tiktok or " +
      "instagram. Tell the creator you are reading the account before you call this.",
    parameters: {
      type: "object",
      properties: {
        handle: { type: "string", description: "The account's handle, without @." },
        platform: { type: "string", enum: ["tiktok", "instagram"], description: "Where the account posts." },
      },
      required: ["handle", "platform"],
    },
  },
} as const;

export const LIVE_TOOL_NAMES: ReadonlySet<string> = new Set<string>([
  READ_VIDEO_TOOL.function.name,
  FIND_VIDEOS_TOOL.function.name,
  READ_CREATOR_TOOL.function.name,
]);
