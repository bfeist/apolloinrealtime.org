import type { SurfacePhoto } from "./photos.js";

export function largeGap(a: SurfacePhoto, b: SurfacePhoto) {
  return (
    a.eva !== b.eva ||
    Math.abs(a.get - b.get) > 60 ||
    (a.mount !== "disputed" && b.mount !== "disputed" && Math.hypot(a.x - b.x, a.z - b.z) > 100)
  );
}

// The index is in GET order. A group sharing one GET divides the time
// before the next exposure without assigning new catalog times.
function batch(photos: SurfacePhoto[], after: number, selected?: string) {
  const last = photos[after - 1];
  if (!last) return;
  let first = after - 1;
  while (photos[first - 1]?.get === last.get) first--;
  const following = photos[after];
  const interval = following ? Math.min(4, (following.get - last.get) / (after - first)) : 4;
  let start = first;
  if (selected) {
    for (let i = first; i < after; i++) {
      if (photos[i]?.id === selected) start = i;
    }
  }
  const time = (index: number) => last.get + Math.max(0, index - start) * interval;
  return { first, start, time };
}

export function photoSequence(photos: SurfacePhoto[], get: number, selected?: string) {
  const end = photos.findIndex((p) => p.get > get);
  const after = end < 0 ? photos.length : end;
  const group = batch(photos, after, selected);
  if (!group)
    return {
      previous: undefined,
      previousAt: undefined,
      current: undefined,
      next: photos[0],
      nextAt: photos[0]?.get,
    };

  let index = group.start;
  while (index + 1 < after && get >= group.time(index + 1)) index++;
  const current = photos[index];
  const next = photos[index + 1];
  const overhead = (!next || (current && largeGap(current, next))) && get - group.time(index) >= 8;
  const prior = overhead ? index : index - 1;
  return {
    previous: photos[prior],
    previousAt:
      prior >= group.first ? group.time(prior) : batch(photos, group.first, selected)?.time(prior),
    current: overhead ? undefined : current,
    next,
    nextAt: index + 1 < after ? group.time(index + 1) : next?.get,
  };
}

export function photoInterval(seconds: number) {
  const whole = Math.max(0, Math.ceil(seconds));
  return (
    String(Math.floor(whole / 60)).padStart(2, "0") + ":" + String(whole % 60).padStart(2, "0")
  );
}
