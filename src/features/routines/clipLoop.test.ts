import { describe, expect, it } from 'vitest';

import { applyClipCommand, clipLoopCommand } from './clipLoop';
import { nextRestStep, restLift, restPoseAngles } from './restPose';

describe('clip loop', () => {
  const mid = { playing: false, currentTime: 2, duration: 6 };
  const ended = { playing: false, currentTime: 5.9, duration: 6 };
  const running = { playing: true, currentTime: 2, duration: 6 };

  it('rewinds when the clip reaches the end, and resumes a pause in place', () => {
    expect(clipLoopCommand(ended, 'ended')).toBe('restart');
    expect(clipLoopCommand(running, 'ended')).toBe('restart');
    expect(clipLoopCommand(mid, 'watch')).toBe('play');
    expect(clipLoopCommand(ended, 'watch')).toBe('restart');
    expect(clipLoopCommand(running, 'watch')).toBeNull();
    expect(clipLoopCommand(mid, 'foreground')).toBe('play');
    expect(clipLoopCommand(ended, 'foreground')).toBe('restart');
    expect(clipLoopCommand(running, 'foreground')).toBeNull();
  });

  it('rewinds before playing when the command is restart', () => {
    const clip = { currentTime: 5.9, played: 0, play() { this.played += 1; } };
    applyClipCommand(clip, 'restart');
    expect(clip.currentTime).toBe(0);
    expect(clip.played).toBe(1);
    applyClipCommand(clip, 'play');
    expect(clip.currentTime).toBe(0);
    expect(clip.played).toBe(2);
  });

  it('holds the rest pose still for reduced motion and loops the stretch otherwise', () => {
    expect(restLift(0, true)).toBe(0);
    expect(restLift(10, true)).toBe(0);
    expect(nextRestStep(4, true)).toBe(0);
    expect(restLift(0, false)).toBe(0);
    expect(restLift(48, false)).toBeCloseTo(1, 5);
    expect(nextRestStep(95, false)).toBe(0);
    expect(restPoseAngles(0).arm).toBeGreaterThan(0);
    expect(restPoseAngles(1).arm).toBeLessThan(0);
    expect(restPoseAngles(1).lean).toBeLessThan(0);
  });
});
