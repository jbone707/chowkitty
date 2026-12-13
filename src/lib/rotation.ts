import type { MemberId } from "./types";

/** Send whoever is up next to the bottom without them cooking. */
export function skipNext(rotation: MemberId[]): MemberId[] {
  if (rotation.length < 2) return rotation.slice();
  return [...rotation.slice(1), rotation[0]];
}

/** After someone cooks, they go to the bottom. Everyone else keeps their place. */
export function afterCooked(rotation: MemberId[], cook: MemberId): MemberId[] {
  if (!rotation.includes(cook)) return rotation.slice();
  return [...rotation.filter((id) => id !== cook), cook];
}

/** Keep the rotation in step with the crew list. New members join at the bottom. */
export function syncRotation(rotation: MemberId[], members: MemberId[]): MemberId[] {
  const kept = rotation.filter((id) => members.includes(id));
  const added = members.filter((id) => !kept.includes(id));
  return [...kept, ...added];
}
