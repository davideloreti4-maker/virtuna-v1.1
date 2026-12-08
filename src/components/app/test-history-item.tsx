'use client';

import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { MoreVertical, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Text } from '@/components/ui/typography';
import type { TestResult } from '@/types/test';

interface TestHistoryItemProps {
  test: TestResult;
  isActive: boolean;
  onClick: () => void;
  onDelete: () => void;
  inputMode?: string;      // "text" | "tiktok_url" | "video_url" | "video_upload"
  thumbnailUrl?: string;    // video thumbnail URL if available
}

/**
 * Truncate content to first line or ~40 chars for display
 */
function getDisplayTitle(content: string): string {
  // Get first line (with fallback for empty content)
  const firstLine = content.split('\n')[0] ?? '';
  // Truncate to reasonable length
  if (firstLine.length > 50) {
    return firstLine.slice(0, 47) + '...';
  }
  return firstLine;
}

export function TestHistoryItem({
  test,
  isActive,
  onClick,
  onDelete,
  inputMode,
  thumbnailUrl,
}: TestHistoryItemProps) {
  const displayTitle = getDisplayTitle(test.content);
  const showThumbnail = inputMode === 'video_upload' && thumbnailUrl;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onClick()}
      className={cn(
        'group relative flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2.5 text-left transition-colors',
        isActive
          ? 'bg-active text-foreground'
          : 'text-foreground-secondary hover:bg-hover hover:text-foreground'
      )}
    >
      {/* Left border indicator - coral accent (brand color) */}
      {isActive && (
        <div className="absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-action" />
      )}

      {/* Dashed circle icon */}
      <svg width="16" height="16" viewBox="0 0 16 16" className="shrink-0 text-foreground-muted">
        <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 2" fill="none" />
      </svg>

      {/* Video thumbnail (UI-08 prep) */}
      {showThumbnail && (
        <img
          src={thumbnailUrl}
          alt=""
          className="h-8 w-8 shrink-0 rounded object-cover"
        />
      )}

      {/* Content title - truncated, using Typography */}
      <Text as="span" size="sm" className="flex-1 truncate text-inherit">
        {displayTitle}
      </Text>

      {/* Three-dot menu */}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'rounded p-1 text-foreground-muted opacity-0 transition-all hover:bg-hover hover:text-foreground-secondary group-hover:opacity-100',
              isActive && 'opacity-100'
            )}
            aria-label="More options"
          >
            <MoreVertical className="h-3.5 w-3.5" />
          </button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="z-[var(--z-dropdown)] min-w-[120px] rounded-lg border border-border bg-surface p-1 shadow-lg"
            sideOffset={4}
            align="end"
          >
            <DropdownMenu.Item
              onSelect={(e) => {
                e.preventDefault();
                onDelete();
              }}
              className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm text-error outline-none transition-colors hover:bg-hover focus:bg-hover"
            >
              <Trash2 className="h-4 w-4" />
              Delete
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}
