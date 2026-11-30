import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  BlobReadError,
  readBlobAsArrayBuffer,
  readBlobAsText,
  readBlobHeader,
} from '@/utils/blob';

/** Returns a Blob whose native readers are removed, so only the FileReader path can work. */
function withoutNativeReaders(blob: Blob): Blob {
  Object.defineProperty(blob, 'arrayBuffer', { value: undefined, configurable: true });
  Object.defineProperty(blob, 'text', { value: undefined, configurable: true });
  return blob;
}

describe('blob helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('reads bytes through the FileReader fallback and returns a same-realm ArrayBuffer', async () => {
    const blob = withoutNativeReaders(new Blob([new Uint8Array([1, 2, 3, 4])]));
    const buffer = await readBlobAsArrayBuffer(blob);
    expect(buffer instanceof ArrayBuffer).toBe(true);
    expect(Array.from(new Uint8Array(buffer))).toEqual([1, 2, 3, 4]);
  });

  it('prefers the native Blob.arrayBuffer() when it exists', async () => {
    const expected = new Uint8Array([9, 8, 7]).buffer;
    const blob = new Blob([new Uint8Array([1])]);
    Object.defineProperty(blob, 'arrayBuffer', { value: async () => expected, configurable: true });
    expect(await readBlobAsArrayBuffer(blob)).toBe(expected);
  });

  it('falls back to FileReader when native arrayBuffer() rejects', async () => {
    const blob = new Blob([new Uint8Array([5, 6])]);
    Object.defineProperty(blob, 'arrayBuffer', {
      value: async () => {
        throw new Error('native failure');
      },
      configurable: true,
    });
    const buffer = await readBlobAsArrayBuffer(blob);
    expect(Array.from(new Uint8Array(buffer))).toEqual([5, 6]);
  });

  it('reads text through the FileReader fallback (Bengali round-trip)', async () => {
    const blob = withoutNativeReaders(new Blob(['বাংলা সাবটাইটেল']));
    expect(await readBlobAsText(blob)).toBe('বাংলা সাবটাইটেল');
  });

  it('reads only the requested header bytes', async () => {
    const blob = new Blob([new Uint8Array([0, 1, 0, 0, 99, 99, 99])]);
    const header = await readBlobHeader(blob, 4);
    expect(Array.from(header)).toEqual([0, 1, 0, 0]);
  });

  it('throws BlobReadError when FileReader fails', async () => {
    vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementation(() => {
      throw new Error('boom');
    });
    const blob = withoutNativeReaders(new Blob([new Uint8Array([1, 2, 3, 4])]));
    await expect(readBlobAsArrayBuffer(blob)).rejects.toBeInstanceOf(BlobReadError);
  });

  it('throws BlobReadError when neither native readers nor FileReader exist', async () => {
    vi.stubGlobal('FileReader', undefined);
    const blob = withoutNativeReaders(new Blob([new Uint8Array([1, 2, 3, 4])]));
    await expect(readBlobAsArrayBuffer(blob)).rejects.toBeInstanceOf(BlobReadError);
    await expect(readBlobAsText(blob)).rejects.toBeInstanceOf(BlobReadError);
  });

  it('rejects values that are not Blobs', async () => {
    await expect(readBlobAsArrayBuffer({} as unknown as Blob)).rejects.toBeInstanceOf(BlobReadError);
  });
});
