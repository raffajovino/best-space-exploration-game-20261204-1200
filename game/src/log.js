// The discovery log: every scan, find, refuel and warning, stamped with the mission clock.
// The renderer shows the newest lines in the side panel; the log itself keeps everything
// the expedition found, so the victory screen can count it.

export const KIND_INFO = 'info';
export const KIND_CHART = 'chart';
export const KIND_RESOURCE = 'resource';
export const KIND_HAZARD = 'hazard';
export const KIND_BEACON = 'beacon';

/** Format mission seconds as T+MM:SS. */
export function missionClock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `T+${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

export function createLog() {
  const entries = [];

  /** Add one line, stamped with the current mission time. */
  function add(text, kind, seconds) {
    entries.push({ time: seconds, text, kind: kind ?? KIND_INFO });
  }

  /** The newest `count` entries, oldest first, for the side panel. */
  function latest(count) {
    return entries.slice(Math.max(0, entries.length - count));
  }

  return { entries, add, latest };
}
