import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { BackupError, backupFileName, blobToDataUrl, dataUrlToBlob, exportBackup, importBackup } from './backup';
import { getAllMedia, replaceAllMedia, saveImage, saveSound } from './mediaStore';
import { getParam, isEnabled, reloadSettingsFromStorage, setEnabled, setParam } from './store';

// Node-Umgebung: echte Blob/File-Klassen wie im Browser; ohne localStorage läuft der Settings-Store nur im Speicher.

beforeEach(async () => {
  reloadSettingsFromStorage();
  await replaceAllMedia([]);
});

describe('data URL helpers', () => {
  it('round-trips binary data', async () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255]);
    const url = await blobToDataUrl(new Blob([bytes], { type: 'image/png' }));
    expect(url).toBe('data:image/png;base64,AAEC+v8=');
    const blob = dataUrlToBlob(url)!;
    expect(blob.type).toBe('image/png');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes);
  });

  it('returns null for invalid data URLs', () => {
    expect(dataUrlToBlob('hello')).toBeNull();
    expect(dataUrlToBlob('data:image/png;base64,***')).toBeNull();
    expect(dataUrlToBlob(42)).toBeNull();
  });
});

describe('backupFileName', () => {
  it('uses the local date', () => {
    expect(backupFileName(new Date(2026, 11, 13, 23, 30))).toBe('watchparty-backup-2026-12-13.json');
  });
});

describe('export/import', () => {
  it('round-trips settings and media', async () => {
    setEnabled('touchdown', false);
    setParam('bigPlay', 'minYards', 30);
    await saveImage(4, new File([new Uint8Array([1, 2, 3])], 'logo.png', { type: 'image/png' }));
    await saveSound(4, new File([new Uint8Array([9, 9])], 'horn.mp3', { type: 'audio/mpeg' }));

    const backup = await exportBackup();
    const json = JSON.parse(JSON.stringify(backup));
    expect(json.version).toBe(1);
    expect(typeof json.exportedAt).toBe('string');
    expect(json.media['4'].image).toMatch(/^data:image\/png;base64,/);
    expect(json.media['4'].names).toEqual({ image: 'logo.png', sound: 'horn.mp3' });

    reloadSettingsFromStorage();
    await replaceAllMedia([]);

    const summary = await importBackup(JSON.stringify(json));
    expect(summary).toEqual({ features: 2, teams: 1, images: 1, sounds: 1, skipped: [] });
    expect(isEnabled('touchdown')).toBe(false);
    expect(getParam('bigPlay', 'minYards')).toBe(30);
    const [record] = await getAllMedia();
    expect(record.rosterId).toBe(4);
    expect(record.imageName).toBe('logo.png');
    expect(new Uint8Array(await record.image!.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(record.sound?.type).toBe('audio/mpeg');
  });

  it('rejects garbage without changing current state', async () => {
    setEnabled('touchdown', false);
    await saveImage(1, new File([new Uint8Array([1])], 'a.png', { type: 'image/png' }));
    for (const input of ['not json', '[]', '{"version":2}', 'null', JSON.stringify({ version: 1, settings: 'x', media: {} }), 42]) {
      await expect(importBackup(input)).rejects.toBeInstanceOf(BackupError);
    }
    expect(isEnabled('touchdown')).toBe(false);
    expect(await getAllMedia()).toHaveLength(1);
  });

  it('skips invalid media entries and reports them', async () => {
    const tinyPng = await blobToDataUrl(new Blob([new Uint8Array([1])], { type: 'image/png' }));
    const summary = await importBackup({
      version: 1,
      exportedAt: 'x',
      settings: { touchdown: { enabled: false }, ghost: { enabled: true } },
      media: {
        '2': { image: tinyPng, sound: 'data:text/plain;base64,AA==', names: { image: 'a.png', sound: 'b.txt' } },
        abc: { image: tinyPng, names: {} },
        '3': 'oops',
        '5': { image: 'not-a-data-url', names: {} },
      },
    });
    expect(summary.features).toBe(1);
    expect(summary.teams).toBe(1);
    expect(summary.images).toBe(1);
    expect(summary.sounds).toBe(0);
    expect(summary.skipped).toHaveLength(4);
    const records = await getAllMedia();
    expect(records.map((record) => record.rosterId)).toEqual([2]);
    expect(records[0].sound).toBeUndefined();
  });

  it('accepts a backup without media', async () => {
    const summary = await importBackup({ version: 1, settings: {} });
    expect(summary).toEqual({ features: 0, teams: 0, images: 0, sounds: 0, skipped: [] });
  });
});
