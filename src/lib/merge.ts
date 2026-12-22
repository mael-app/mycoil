import type { CoilState } from '#lib/types.ts';

// States saved before `updatedAt` existed are dated by their latest recorded activity.
export function lastChangedAt(state: CoilState) {
  if (state.updatedAt) return new Date(state.updatedAt).getTime();
  return Math.max(
    new Date(state.currentCoilStartedAt).getTime(),
    ...state.events.map((event) => new Date(event.occurredAt).getTime())
  );
}

/** Keeps the most recent plan and every event known to either side. */
export function mergeStates(local: CoilState | null, remote: CoilState) {
  if (!local) return { state: remote, needsSync: false };
  const localIsNewer = lastChangedAt(local) > lastChangedAt(remote);
  const remoteIds = new Set(remote.events.map((event) => event.id));
  const localOnly = local.events.filter((event) => !remoteIds.has(event.id));
  const events = [...remote.events, ...localOnly]
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  return {
    state: { ...(localIsNewer ? local : remote), events },
    needsSync: localIsNewer || localOnly.length > 0
  };
}
