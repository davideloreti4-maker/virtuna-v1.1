'use client';

import type { TurnStatusBlock } from '@/lib/tools/blocks';

/** Legacy look: one quiet line. Retry the rest lives only in the new look (the legacy thread is frozen). */
export function TurnStatusBlockRenderer({ block }: { block: TurnStatusBlock }) {
  const { status } = block.props;
  if (status === 'resumed') return null;
  return (
    <p className="text-[13px] text-foreground-muted">
      {status === 'stopped' ? 'Stopped' : 'The answer was cut off.'}
    </p>
  );
}
