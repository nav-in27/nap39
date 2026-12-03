"use client";

import { useMemo, useState, type ReactNode } from "react";
import { cn } from "cn";

interface VirtualListProps<T> {
  items: readonly T[];
  estimateHeight: number;
  maxHeight?: number;
  overscan?: number;
  threshold?: number;
  className?: string;
  getKey: (item: T, index: number) => string;
  renderItem: (item: T, index: number) => ReactNode;
}

/**
 * Preserves normal document flow for typical lists (<= 100 items) and automatically
 * switches to fixed-height windowed virtualization above 100 items to keep render work < 16ms.
 */
export function VirtualList<T>({
  items,
  estimateHeight,
  maxHeight = 640,
  overscan = 6,
  threshold = 100,
  className,
  getKey,
  renderItem,
}: VirtualListProps<T>) {
  const [scrollTop, setScrollTop] = useState(0);

  const shouldVirtualize = items.length > threshold;

  const windowSlice = useMemo(() => {
    if (!shouldVirtualize) {
      return {
        start: 0,
        end: items.length,
        offsetTop: 0,
        totalHeight: 0,
      };
    }

    const visibleCount = Math.max(1, Math.ceil(maxHeight / estimateHeight));
    const start = Math.max(0, Math.floor(scrollTop / estimateHeight) - overscan);
    const end = Math.min(items.length, start + visibleCount + overscan * 2);

    return {
      start,
      end,
      offsetTop: start * estimateHeight,
      totalHeight: items.length * estimateHeight,
    };
  }, [estimateHeight, items.length, maxHeight, overscan, scrollTop, shouldVirtualize]);

  if (!shouldVirtualize) {
    return (
      <div className={className}>
        {items.map((item, idx) => (
          <div key={getKey(item, idx)}>{renderItem(item, idx)}</div>
        ))}
      </div>
    );
  }

  const visibleItems = items.slice(windowSlice.start, windowSlice.end);

  return (
    <div
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      style={{ maxHeight: `${maxHeight}px` }}
      className={cn("overflow-y-auto pr-1 contain-strict", className)}
    >
      <div
        style={{
          height: `${windowSlice.totalHeight}px`,
          position: "relative",
        }}
      >
        <div
          style={{
            transform: `translateY(${windowSlice.offsetTop}px)`,
          }}
          className="space-y-2.5"
        >
          {visibleItems.map((item, localIdx) => {
            const actualIndex = windowSlice.start + localIdx;
            return (
              <div key={getKey(item, actualIndex)}>
                {renderItem(item, actualIndex)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
