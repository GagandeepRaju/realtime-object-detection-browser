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
  it("shows an object only once it has been seen twice", () => {
    const tracker = new Tracker();
    expect(tracker.update([cup(0.1)])).toHaveLength(0);
    expect(tracker.update([cup(0.1)])).toHaveLength(1);
  });

  it("keeps one identity while an object moves, and eases the box", () => {
    const tracker = new Tracker({ easing: 0.5 });
    tracker.update([cup(0.1)]);
    const [first] = tracker.update([cup(0.14)]);
    const [second] = tracker.update([cup(0.18)]);
    expect(second.id).toBe(first.id);
    // Halfway from 0.1 to 0.14 is 0.12; halfway from there to 0.18 is 0.15.
    expect(second.box.x).toBeCloseTo(0.15);
  });

  it("holds an object through a short gap, then drops it", () => {
    const tracker = new Tracker({ dropAfter: 2 });
    tracker.update([cup(0.1)]);
    tracker.update([cup(0.1)]);
    expect(tracker.update([])).toHaveLength(1);
    expect(tracker.update([])).toHaveLength(1);
    expect(tracker.update([])).toHaveLength(0);
  });

  it("does not merge different kinds of object in the same place", () => {
    const tracker = new Tracker({ confirmAfter: 1 });
    const bowl: Detected = { ...cup(0.1), label: "bowl" };
    expect(tracker.update([cup(0.1), bowl])).toHaveLength(2);
  });

  it("treats a far-away detection of the same kind as a second object", () => {
    const tracker = new Tracker({ confirmAfter: 1 });
    tracker.update([cup(0.1)]);
    const objects = tracker.update([cup(0.1), cup(0.7)]);
    expect(new Set(objects.map((object) => object.id)).size).toBe(2);
  });

  it("matches each existing object to at most one detection", () => {
    const tracker = new Tracker({ confirmAfter: 1 });
    tracker.update([cup(0.1)]);
    // Two overlapping detections: the surer one continues the object, the other starts a new one.
    const objects = tracker.update([cup(0.11, 0.9), cup(0.12, 0.5)]);
    expect(objects).toHaveLength(2);
  });

  it("forgets everything on reset", () => {
    const tracker = new Tracker({ confirmAfter: 1 });
    tracker.update([cup(0.1)]);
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
