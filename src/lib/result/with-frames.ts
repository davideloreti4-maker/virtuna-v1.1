import type { VideoModel } from "./types";

/**
 * The model with stills taken from the creator's own file (`useFileFrames`) where a scene has no
 * stored frame: the extract job never ran for it. A stored frame is never replaced. The moment is
 * the same scene, with its still. `coming`: more stills are on their way (`VideoModel.framesComing`).
 * Nothing to add: the model as it was (the same object).
 */
export function withFrames(model: VideoModel, frames: Record<number, string>, coming = false): VideoModel {
  const adds = model.audience.scenes.some((scene) => !scene.frame && frames[scene.index]);
  if (!adds) return coming ? { ...model, framesComing: true } : model;
  const scenes = model.audience.scenes.map((scene) =>
    scene.frame || !frames[scene.index] ? scene : { ...scene, frame: frames[scene.index]! },
  );
  return {
    ...model,
    ...(coming ? { framesComing: true } : {}),
    audience: { ...model.audience, scenes },
    moment: model.moment ? (scenes.find((scene) => scene.index === model.moment!.index) ?? model.moment) : null,
  };
}
