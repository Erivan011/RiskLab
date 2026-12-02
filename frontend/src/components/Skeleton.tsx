import React from 'react';

interface SkeletonProps {
  className?: string;
}

/**
 * Animated skeleton shimmer for loading states.
 * Uses `.animate-shimmer` from style.css (respects prefers-reduced-motion).
 */
export function Skeleton({ className = '' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`bg-[var(--rl-bg-elevated)] rounded animate-shimmer ${className}`}
    />
  );
}

export function SkeletonCard({ rows = 3 }: { rows?: number }) {
  return (
    <div className="rl-panel p-5 space-y-3">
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
