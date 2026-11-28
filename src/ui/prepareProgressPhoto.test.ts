import { readFileSync } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const picker = vi.hoisted(() => ({
  requestCameraPermissionsAsync: vi.fn(async () => ({ granted: true })),
  requestMediaLibraryPermissionsAsync: vi.fn(async () => ({ granted: true })),
  launchCameraAsync: vi.fn(async () => ({
    canceled: false,
    assets: [{ uri: 'file:///var/mobile/Media/DCIM/photo.jpg', width: 1200, height: 800, exif: { DateTimeOriginal: '2026:10:12 09:00:00' } }],
  })),
  launchImageLibraryAsync: vi.fn(async () => ({
    canceled: false,
    assets: [{ uri: 'file:///var/mobile/Media/PhotoData/library.jpg', width: 900, height: 900, exif: null }],
  })),
}));

const manipulator = vi.hoisted(() => ({
  manipulateAsync: vi.fn(async () => ({
    uri: 'file:///var/mobile/tmp/prepared.jpg',
    width: 800,
    height: 533,
    base64: Buffer.from('jpeg-bytes').toString('base64'),
  })),
}));

vi.mock('expo-image-picker', () => picker);
vi.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  manipulateAsync: manipulator.manipulateAsync,
}));

import { encodeProfileCrop, pickProgressPhoto } from './prepareProgressPhoto';
import { PROGRESS_JPEG_QUALITY } from '@/domain/progressPhotos';

const pickerOptions = { mediaTypes: ['images'], exif: true, quality: 1 };

describe('iOS photo picker', () => {
  beforeEach(() => {
    picker.requestCameraPermissionsAsync.mockClear();
    picker.requestMediaLibraryPermissionsAsync.mockClear();
    picker.launchCameraAsync.mockClear();
    picker.launchImageLibraryAsync.mockClear();
    manipulator.manipulateAsync.mockClear();
  });

  it('takes a photo through the native image picker', async () => {
    const source = readFileSync('src/ui/prepareProgressPhoto.ts', 'utf8');
    expect(source).not.toMatch(/createElement\(|type=.file|input type/);
    const picked = await pickProgressPhoto('camera');
    expect(picker.requestCameraPermissionsAsync).toHaveBeenCalledOnce();
    expect(picker.launchCameraAsync).toHaveBeenCalledWith(pickerOptions);
    expect(picker.launchImageLibraryAsync).not.toHaveBeenCalled();
    expect(manipulator.manipulateAsync).toHaveBeenCalledOnce();
    expect(picked?.previewUri).toBe('file:///var/mobile/tmp/prepared.jpg');
    expect(picked?.bytes.byteLength).toBeGreaterThan(0);
    expect(picked?.takenOn).toBe('2026-10-12');
  });

  it('chooses a photo from the library through the same native picker', async () => {
    const picked = await pickProgressPhoto('library');
    expect(picker.requestMediaLibraryPermissionsAsync).toHaveBeenCalledOnce();
    expect(picker.launchImageLibraryAsync).toHaveBeenCalledWith(pickerOptions);
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
    expect(picked?.previewUri).toBe('file:///var/mobile/tmp/prepared.jpg');
  });

  it('stops when the camera permission is refused', async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValueOnce({ granted: false });
    await expect(pickProgressPhoto('camera')).rejects.toThrow('Allow the camera in Settings, then try again.');
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it('shrinks a large photo and re-encodes a JPEG with no location data', async () => {
    picker.launchCameraAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///var/mobile/Media/DCIM/large.jpg', width: 4000, height: 3000, exif: { DateTimeOriginal: '2026:10:12 09:00:00' } }],
    });
    await pickProgressPhoto('camera');
    expect(manipulator.manipulateAsync).toHaveBeenCalledWith(
      'file:///var/mobile/Media/DCIM/large.jpg',
      [{ resize: { width: 1600 } }],
      { compress: PROGRESS_JPEG_QUALITY, format: 'jpeg', base64: true },
    );

    manipulator.manipulateAsync.mockClear();
    await encodeProfileCrop('file:///var/mobile/Media/DCIM/large.jpg', 4000, 3000, {
      originX: 0,
      originY: 0,
      width: 4000,
      height: 3000,
    });
    expect(manipulator.manipulateAsync).toHaveBeenCalledWith(
      'file:///var/mobile/Media/DCIM/large.jpg',
      [{ resize: { width: 1600 } }],
      { compress: PROGRESS_JPEG_QUALITY, format: 'jpeg', base64: true },
    );
    const source = readFileSync('src/ui/prepareProgressPhoto.ts', 'utf8');
    const encode = source.slice(source.indexOf('export async function encodeProfileCrop'), source.indexOf('function decodeBase64'));
    expect(encode).toContain('stripJpegLocation');
    expect(encode).toContain('progressResize');
  });
});
