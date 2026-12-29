import { describe, expect, test } from 'bun:test';
import {
  assertTrackIntegrity,
  buildGridSlots,
  getTrack,
  minCornerRadius,
  shortestDelta,
  TRACK_DEFS,
  TRACK_ORDER,
  trackLengthLabel,
} from '../src/game/tracks';

describe('circuits', () => {
  test('ships Interlagos, Las Vegas and Monaco', () => {
    expect(TRACK_ORDER).toEqual(['interlagos', 'las-vegas', 'monaco']);
    expect(TRACK_DEFS.interlagos.name).toBe('Interlagos');
    expect(TRACK_DEFS['las-vegas'].name).toBe('Las Vegas');
    expect(TRACK_DEFS.monaco.name).toBe('Monaco');
  });

  for (const id of TRACK_ORDER) {
    test(`${id} is a clean closed circuit`, () => {
      const track = getTrack(id);
      expect(assertTrackIntegrity(track)).toEqual([]);
      expect(track.length).toBeGreaterThan(3000);
      expect(track.length).toBeLessThan(5500);
      expect(track.count).toBeGreaterThan(700);
      expect(track.ds).toBeGreaterThan(2.5);
      expect(track.ds).toBeLessThan(4);
      expect(minCornerRadius(track)).toBeGreaterThan(18);
      expect(track.samples[0]?.dist).toBe(0);
      expect(track.samples[track.count - 1]?.dist).toBeLessThan(track.length);
      expect(track.mapPath().startsWith('M')).toBe(true);
      expect(track.mapPath().endsWith('Z')).toBe(true);
      expect(trackLengthLabel(track)).toMatch(/^\d\.\d{3} km$/);
    });

    test(`${id} frame sampling wraps smoothly across the start line`, () => {
      const track = getTrack(id);
      const before = track.sampleAt(-0.5);
      const after = track.sampleAt(0.5);
      const wrapped = track.sampleAt(track.length + 10);
      const direct = track.sampleAt(10);
      expect(before.s).toBeCloseTo(track.length - 0.5, 6);
      expect(after.s).toBeCloseTo(0.5, 6);
      expect(wrapped.x).toBeCloseTo(direct.x, 9);
      expect(wrapped.z).toBeCloseTo(direct.z, 9);
      const seamGap = Math.hypot(before.x - after.x, before.z - after.z);
      expect(seamGap).toBeGreaterThan(0.8);
      expect(seamGap).toBeLessThan(1.25);
    });

    test(`${id} nearest lookup recovers the sample and lateral offset`, () => {
      const track = getTrack(id);
      const s = track.length * 0.37;
      const frame = track.sampleAt(s);
      const lat = 2.25;
      const x = frame.x + frame.nx * lat;
      const z = frame.z + frame.nz * lat;
      const nearest = track.nearest(x, z, frame.index);
      expect(shortestDelta(s, nearest.s, track.length)).toBeCloseTo(0, 0);
      expect(Math.abs(nearest.lat - lat)).toBeLessThan(0.1);
      expect(Math.abs(nearest.distance - Math.abs(lat))).toBeLessThan(0.15);
    });

    test(`${id} has two valid weather palettes and a six-car grid`, () => {
      const track = getTrack(id);
      expect(track.def.palettes.sunny.rain).toBe(false);
      expect(track.def.palettes.rain.rain).toBe(true);
      expect(track.def.palettes.rain.roadRoughness).toBeLessThan(
        track.def.palettes.sunny.roadRoughness,
      );
      const grid = buildGridSlots(track, 6);
      expect(grid).toHaveLength(6);
      for (let i = 1; i < grid.length; i++) {
        const prev = grid[i - 1];
        const cur = grid[i];
        if (!prev || !cur) continue;
        expect(cur.d).toBeLessThan(prev.d);
        expect(Math.sign(cur.lat)).toBe(-Math.sign(prev.lat));
      }
      const side = Math.abs(grid[0]?.lat ?? 0);
      expect(side).toBeGreaterThan(1.2);
      expect(side + 1.85).toBeLessThanOrEqual(track.def.halfWidth + 0.01);
    });
  }

  test('default grid covers a full 20-car field', () => {
    for (const id of TRACK_ORDER) {
      const track = getTrack(id);
      const grid = buildGridSlots(track);
      expect(grid).toHaveLength(20);
      for (let i = 1; i < grid.length; i++) {
        const previous = grid[i - 1];
        const current = grid[i];
        if (!previous || !current) continue;
        expect(current.d).toBeLessThan(previous.d);
        expect(Math.sign(current.lat)).toBe(-Math.sign(previous.lat));
      }
    }
  });

  test('corner classification marks a meaningful share of every circuit', () => {
    for (const id of TRACK_ORDER) {
      const track = getTrack(id);
      let corners = 0;
      for (const sample of track.samples) {
        if (track.isCornerAt(sample.dist)) corners++;
      }
      expect(corners).toBeGreaterThan(0);
      expect(corners / track.count).toBeGreaterThan(0.03);
      expect(corners / track.count).toBeLessThan(0.7);
    }
  });

  test('Monaco includes a tunnel section and the others do not', () => {
    expect(getTrack('monaco').tunnel).not.toBeNull();
    expect(getTrack('monaco').inTunnel((getTrack('monaco').tunnel?.startS ?? 0) + 5)).toBe(true);
    expect(getTrack('monaco').inTunnel(10)).toBe(false);
    expect(getTrack('interlagos').tunnel).toBeNull();
    expect(getTrack('las-vegas').tunnel).toBeNull();
  });

  test('shortestDelta wraps across the timing line', () => {
    expect(shortestDelta(99, 1, 100)).toBeCloseTo(2);
    expect(shortestDelta(1, 99, 100)).toBeCloseTo(-2);
    expect(shortestDelta(10, 15, 100)).toBe(5);
  });
});
