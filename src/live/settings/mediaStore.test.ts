import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_MEDIA_BYTES,
  MediaValidationError,
  getAllMedia,
  removeImage,
  removeSound,
  replaceAllMedia,
  saveImage,
  saveSound,
  subscribeMedia,
  validateMediaFile,
} from './mediaStore';

function file(name: string, type: string, size = 10): File {
  return new File([new Uint8Array(size)], name, { type });
}

beforeEach(async () => {
  await replaceAllMedia([]);
});

describe('validateMediaFile', () => {
  it('accepts supported image and sound types', () => {
    for (const [name, type] of [
      ['a.png', 'image/png'],
      ['a.jpg', 'image/jpeg'],
      ['a.webp', 'image/webp'],
      ['a.gif', 'image/gif'],
      ['a.svg', 'image/svg+xml'],
    ]) {
      expect(validateMediaFile('image', { name, type, size: 10 })).toBeNull();
    }
    for (const [name, type] of [
      ['a.mp3', 'audio/mpeg'],
      ['a.wav', 'audio/wav'],
      ['a.ogg', 'audio/ogg'],
      ['a.m4a', 'audio/mp4'],
      ['a.aac', 'audio/aac'],
    ]) {
      expect(validateMediaFile('sound', { name, type, size: 10 })).toBeNull();
    }
  });

  it('falls back to the file extension when the browser reports no type', () => {
    expect(validateMediaFile('sound', { name: 'jingle.m4a', type: '', size: 10 })).toBeNull();
  });

  it('rejects wrong types and oversize files with German messages', () => {
    expect(validateMediaFile('image', { name: 'a.pdf', type: 'application/pdf', size: 10 })).toMatch(/Bildformat/);
    expect(validateMediaFile('sound', { name: 'a.png', type: 'image/png', size: 10 })).toMatch(/Soundformat/);
    expect(validateMediaFile('image', { name: 'a.png', type: 'image/png', size: MAX_MEDIA_BYTES + 1 })).toMatch(/3 MB/);
    expect(validateMediaFile('image', { name: 'a.png', type: 'image/png', size: 0 })).toMatch(/leer/);
  });
});

describe('persistence', () => {
  it('saves image and sound per roster and reads them back', async () => {
    await saveImage(3, file('logo.png', 'image/png', 20));
    await saveSound(3, file('horn.mp3', 'audio/mpeg', 30));
    await saveImage(5, file('five.webp', 'image/webp'));
    const all = await getAllMedia();
    expect(all).toHaveLength(2);
    const team3 = all.find((record) => record.rosterId === 3)!;
    expect(team3.imageName).toBe('logo.png');
    expect(team3.soundName).toBe('horn.mp3');
    expect(team3.image?.size).toBe(20);
    expect(team3.image?.type).toBe('image/png');
    expect(team3.sound?.size).toBe(30);
    expect(team3.updatedAt).toBeGreaterThan(0);
  });

  it('removes single media and drops the record when empty', async () => {
    await saveImage(3, file('logo.png', 'image/png'));
    await saveSound(3, file('horn.mp3', 'audio/mpeg'));
    await removeImage(3);
    let team3 = (await getAllMedia()).find((record) => record.rosterId === 3)!;
    expect(team3.image).toBeUndefined();
    expect(team3.imageName).toBeUndefined();
    expect(team3.sound).toBeDefined();
    await removeSound(3);
    team3 = (await getAllMedia()).find((record) => record.rosterId === 3)!;
    expect(team3).toBeUndefined();
  });

  it('rejects invalid files without touching storage', async () => {
    await expect(saveImage(1, file('a.txt', 'text/plain'))).rejects.toBeInstanceOf(MediaValidationError);
    expect(await getAllMedia()).toEqual([]);
  });

  it('notifies subscribers on change', async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeMedia(listener);
    await saveImage(1, file('a.png', 'image/png'));
    await removeImage(1);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('requests persistent storage on first save when available', async () => {
    const persist = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('navigator', { storage: { persist } });
    await saveImage(1, file('a.png', 'image/png'));
    await saveImage(2, file('b.png', 'image/png'));
    expect(persist).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('replaceAllMedia swaps the whole collection', async () => {
    await saveImage(1, file('a.png', 'image/png'));
    await replaceAllMedia([{ rosterId: 9, sound: new Blob(['x'], { type: 'audio/ogg' }), soundName: 's.ogg', updatedAt: 1 }]);
    const all = await getAllMedia();
    expect(all.map((record) => record.rosterId)).toEqual([9]);
  });
});
