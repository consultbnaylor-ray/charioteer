import { describe, expect, it } from 'vitest';

import { LOCK_SCREEN_ARTIST, LOCK_SCREEN_OPTIONS, lockScreenMetadata } from '@/audio/lockScreen';

describe('meditation lock screen', () => {
  it('uses the track title and IronFire as the artist', () => {
    expect(LOCK_SCREEN_ARTIST).toBe('IronFire');
    expect(lockScreenMetadata('Lake Sunrise')).toEqual({ title: 'Lake Sunrise', artist: 'IronFire' });
    expect(lockScreenMetadata('Tribal Warrior')).toEqual({ title: 'Tribal Warrior', artist: 'IronFire' });
  });

  it('offers play and pause without skip buttons', () => {
    expect(LOCK_SCREEN_OPTIONS).toEqual({ showSeekForward: false, showSeekBackward: false });
  });
});
