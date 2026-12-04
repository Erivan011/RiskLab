/**
 * Utility function: class names combinator
 * Replaces missing `utils/cn` module with inline helper
 */
export function cn(...classes: (string | undefined | false | null | '')[]): string {
  return classes.filter(Boolean).join(' ');
}