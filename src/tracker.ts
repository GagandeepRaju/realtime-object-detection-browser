// Follows objects from frame to frame. Raw detections jitter and flicker: a box
// shifts a few pixels every frame, and an object can go missing for a frame.
// The tracker matches each new detection to the object it was a moment ago,
// eases the box towards its new position, and keeps an object on screen through
// a short gap.
import type { Box, Detected } from "./detector/types";

export interface Track extends Detected {
  id: number;
  /** Frames in which this object has been seen. */
  hits: number;
  /** When it was last seen, in milliseconds. */
  lastSeen: number;
}

export interface TrackerOptions {
  /** How much two boxes must overlap (intersection over union) to count as the same object. */
  minOverlap: number;
  /** Time constant of the easing: a box covers about two thirds of a move in this many milliseconds. */
  smoothingMs: number;
  /** A new object is shown once it has been seen this many times. */
  confirmAfter: number;
  /** An object that has not been seen for this long is dropped. */
  holdMs: number;
}

// The easing and the hold are measured in time, not frames, so the tracker
// behaves the same on a fast laptop and on a phone managing a few frames a second.
export const DEFAULTS: TrackerOptions = { minOverlap: 0.3, smoothingMs: 60, confirmAfter: 2, holdMs: 350 };

export function overlap(a: Box, b: Box): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (width <= 0 || height <= 0) return 0;
  const shared = width * height;
  return shared / (a.width * a.height + b.width * b.height - shared);
}

function ease(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}

export class Tracker {
  private tracks: Track[] = [];
  private nextId = 1;
  private lastUpdate: number | null = null;
  private readonly options: TrackerOptions;

  constructor(options: Partial<TrackerOptions> = {}) {
    this.options = { ...DEFAULTS, ...options };
  }

  /** Takes one frame's detections and the frame's time, and returns the objects to show. */
  update(detections: Detected[], timeMs: number): Track[] {
    const { minOverlap, smoothingMs, holdMs } = this.options;
    const elapsed = this.lastUpdate == null ? Infinity : Math.max(0, timeMs - this.lastUpdate);
    this.lastUpdate = timeMs;
    // The longer since the last frame, the larger the share of the move taken at once.
    const share = smoothingMs > 0 ? 1 - Math.exp(-elapsed / smoothingMs) : 1;
    const unmatched = new Set(this.tracks);

    // The most confident detections get first pick of the existing objects.
    for (const found of [...detections].sort((a, b) => b.score - a.score)) {
      let best: Track | null = null;
      let bestOverlap = minOverlap;
      for (const track of unmatched) {
        if (track.label !== found.label) continue;
        const shared = overlap(track.box, found.box);
        if (shared >= bestOverlap) {
          best = track;
          bestOverlap = shared;
        }
      }
      if (best) {
        unmatched.delete(best);
        best.box = {
          x: ease(best.box.x, found.box.x, share),
          y: ease(best.box.y, found.box.y, share),
          width: ease(best.box.width, found.box.width, share),
          height: ease(best.box.height, found.box.height, share),
        };
        best.score = ease(best.score, found.score, share);
        best.hits += 1;
        best.lastSeen = timeMs;
      } else {
        this.tracks.push({ ...found, box: { ...found.box }, id: this.nextId++, hits: 1, lastSeen: timeMs });
      }
    }

    this.tracks = this.tracks.filter((track) => timeMs - track.lastSeen <= holdMs);
    return this.visible();
  }

  /** Objects seen often enough to show, most confident first. */
  visible(): Track[] {
    return this.tracks
      .filter((track) => track.hits >= this.options.confirmAfter)
      .sort((a, b) => b.score - a.score);
  }

  reset(): void {
    this.tracks = [];
    this.lastUpdate = null;
  }
}

/** How many of each kind of object, most numerous first. */
export function tally(objects: Detected[]): { label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const object of objects) counts.set(object.label, (counts.get(object.label) ?? 0) + 1);
  return [...counts]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
