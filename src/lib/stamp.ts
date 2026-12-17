/**
 * Timestamp for a new version of a record; the latest one wins when syncing.
 * - Edits by the user: now, but always after the version being edited, even if this clock runs slow.
 * - Automatic updates (exchange rates): just after the version they build on, so they never beat
 *   an edit or a deletion made on another device that this one hasn't seen yet.
 */
export function nextStamp(previous: string, automatic = false, now = Date.now()) {
  const after = Date.parse(previous) + 1
  return new Date(automatic ? after : Math.max(now, after)).toISOString()
}
