import { describe, expect, it } from "vitest";
import type { Detected } from "../src/detector/types";
import { Speed } from "../src/stats";
import { overlap, tally, Tracker } from "../src/tracker";

const cup = (x: number, score = 0.8): Detected => ({ label: "cup", score, box: { x, y: 0.2, width: 0.2, height: 0.2 } });

describe("overlap", () => {
  it("is 1 for the same box, 0 for boxes apart, and a third for half-shifted boxes", () => {
    const box = { x: 0, y: 0, width: 0.2, height: 0.2 };
    expect(overlap(box, box)).toBeCloseTo(1);
    expect(overlap(box, { ...box, x: 0.5 })).toBe(0);
    expect(overlap(box, { ...box, x: 0.1 })).toBeCloseTo(1 / 3);
  });
});

describe("Tracker", () => {
  // Frames 33 ms apart, as from a 30 frames-per-second camera.
  const frames = (tracker: Tracker, ...each: Detected[][]) => each.map((found, index) => tracker.update(found, index * 33));

  it("shows an object only once it has been seen twice", () => {
    const [first, second] = frames(new Tracker(), [cup(0.1)], [cup(0.1)]);
    expect(first).toHaveLength(0);
    expect(second).toHaveLength(1);
  });

  it("keeps one identity while an object moves, and eases the box", () => {
    const tracker = new Tracker({ smoothingMs: 33 / Math.LN2 }); // half the distance per 33 ms frame
    const [, [first], [second]] = frames(tracker, [cup(0.1)], [cup(0.14)], [cup(0.18)]);
    expect(second.id).toBe(first.id);
    // Halfway from 0.1 to 0.14 is 0.12; halfway from there to 0.18 is 0.15.
    expect(second.box.x).toBeCloseTo(0.15);
  });

  it("eases by time, so a slow device catches up in fewer frames", () => {
    const tracker = new Tracker({ smoothingMs: 60 });
    tracker.update([cup(0.1)], 0);
    const [slow] = tracker.update([cup(0.2)], 600); // ten time constants later
    expect(slow.box.x).toBeCloseTo(0.2, 3);
  });

  it("holds an object through a short gap, then drops it", () => {
    const tracker = new Tracker({ holdMs: 100 });
    tracker.update([cup(0.1)], 0);
    tracker.update([cup(0.1)], 33);
    expect(tracker.update([], 66)).toHaveLength(1);
    expect(tracker.update([], 133)).toHaveLength(1);
    expect(tracker.update([], 166)).toHaveLength(0);
  });

  it("does not leave a stale box behind at a low frame rate", () => {
    const tracker = new Tracker({ confirmAfter: 1 });
    tracker.update([cup(0.1)], 0);
    // Half a second later the cup is somewhere else entirely.
    const objects = tracker.update([cup(0.7)], 500);
    expect(objects).toHaveLength(1);
    expect(objects[0].box.x).toBeCloseTo(0.7);
  });

  it("does not merge different kinds of object in the same place", () => {
    const tracker = new Tracker({ confirmAfter: 1 });
    const bowl: Detected = { ...cup(0.1), label: "bowl" };
    expect(tracker.update([cup(0.1), bowl], 0)).toHaveLength(2);
  });

  it("treats a far-away detection of the same kind as a second object", () => {
    const tracker = new Tracker({ confirmAfter: 1 });
    const [, objects] = frames(tracker, [cup(0.1)], [cup(0.1), cup(0.7)]);
    expect(new Set(objects.map((object) => object.id)).size).toBe(2);
  });

  it("matches each existing object to at most one detection", () => {
    const tracker = new Tracker({ confirmAfter: 1 });
    // Two overlapping detections: the surer one continues the object, the other starts a new one.
    const [, objects] = frames(tracker, [cup(0.1)], [cup(0.11, 0.9), cup(0.12, 0.5)]);
    expect(objects).toHaveLength(2);
  });

  it("forgets everything on reset", () => {
    const tracker = new Tracker({ confirmAfter: 1 });
    tracker.update([cup(0.1)], 0);
    tracker.reset();
    expect(tracker.visible()).toHaveLength(0);
  });
});

describe("tally", () => {
  it("counts by kind, most numerous first", () => {
    const person: Detected = { ...cup(0.5), label: "person" };
    expect(tally([cup(0.1), person, cup(0.6)])).toEqual([
      { label: "cup", count: 2 },
      { label: "person", count: 1 },
    ]);
  });
});

describe("Speed", () => {
  it("reports frames per second and the median model time over a rolling window", () => {
    const speed = new Speed(3);
    expect(speed.framesPerSecond).toBeNull();
    speed.add(0, 10);
    speed.add(50, 30);
    speed.add(100, 20);
    expect(speed.framesPerSecond).toBeCloseTo(20);
    expect(speed.medianModelMs).toBe(20);
    speed.add(200, 100); // pushes the first frame out of the window
    expect(speed.framesPerSecond).toBeCloseTo(2000 / 150);
    expect(speed.medianModelMs).toBe(30);
  });
});
