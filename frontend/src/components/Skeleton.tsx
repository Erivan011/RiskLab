import React from 'react';

interface SkeletonProps {
  className?: string;
}

/**
 * Animated skeleton shimmer for loading states.
 * Drop it anywhere you would have an empty placeholder.
 */
export function Skeleton({ className = '' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`bg-[#1E232D] rounded animate-pulse ${className}`}
    />
  );
}

export function SkeletonCard({ rows = 3 }: { rows?: number }) {
  return (
    <div className="bg-[#161A22] border border-[#262B36] rounded-lg p-5 space-y-3">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-3 w-64" />
      <div className="pt-1 space-y-2">
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
    </div>
  );
}
