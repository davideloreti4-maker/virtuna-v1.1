/**
 * A finished run's scene frames with addresses that still open.
 *
 * The extract job stores each frame's address signed for 30 days (`storage.ts`), and the files
 * themselves are kept. After 30 days every stored address is dead and the result page, the thread's
 * video card and Library draw their scenes without a picture. `GET /api/analysis/[id]` re-signs the
 * files on read (`signAnalysisFrames`) and puts the fresh addresses in place with this.
 *
 * Fresh addresses win by segment idx; a stored entry the re-sign did not cover keeps its address; a
 * file in the bucket without a stored entry (its write lost to a concurrent `variants` writer) is
 * added. Nothing to merge: the stored list as it was. Ordered by idx.
 */
export interface FilmstripSegment {
  idx: number;
  keyframe_uri?: string | null;
}

export function withFreshFrames(
  stored: FilmstripSegment[] | null | undefined,
  fresh: Record<number, string>,
): FilmstripSegment[] {
  const byIdx = new Map<number, FilmstripSegment>();
  for (const segment of stored ?? []) byIdx.set(segment.idx, segment);
  for (const [key, uri] of Object.entries(fresh)) {
    const idx = Number(key);
    byIdx.set(idx, { ...byIdx.get(idx), idx, keyframe_uri: uri });
  }
  return [...byIdx.values()].sort((a, b) => a.idx - b.idx);
}
