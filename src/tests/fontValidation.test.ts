import { describe, it, expect, afterEach, vi } from 'vitest';
import { detectFontContainer, validateFontFile } from '@/utils/validation';

function makeFont(name: string, header: number[], size = 64, mime = 'font/ttf'): File {
  const bytes = new Uint8Array(size);
  header.forEach((b, i) => {
    bytes[i] = b;
  });
  return new File([bytes], name, { type: mime });
}

const TTF = [0x00, 0x01, 0x00, 0x00];
const TRUE = [0x74, 0x72, 0x75, 0x65]; // "true"
const OTTO = [0x4f, 0x54, 0x54, 0x4f];
const WOFF = [0x77, 0x4f, 0x46, 0x46];
const WOFF2 = [0x77, 0x4f, 0x46, 0x32];
const TTCF = [0x74, 0x74, 0x63, 0x66];

describe('validateFontFile — binary signature verification', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('accepts valid TTF, OTF, WOFF and WOFF2 signatures and reports the format', async () => {
    expect(await validateFontFile(makeFont('a.ttf', TTF))).toMatchObject({ valid: true, format: 'ttf' });
    expect(await validateFontFile(makeFont('a.ttf', TRUE))).toMatchObject({ valid: true, format: 'ttf' });
    expect(await validateFontFile(makeFont('a.otf', OTTO))).toMatchObject({ valid: true, format: 'otf' });
    expect(await validateFontFile(makeFont('a.woff', WOFF))).toMatchObject({ valid: true, format: 'woff' });
    expect(await validateFontFile(makeFont('a.woff2', WOFF2))).toMatchObject({ valid: true, format: 'woff2' });
  });

  it('accepts TrueType-outline data in .otf and CFF data in .ttf (both are sfnt containers)', async () => {
    expect((await validateFontFile(makeFont('a.otf', TTF))).valid).toBe(true);
    expect((await validateFontFile(makeFont('a.ttf', OTTO))).valid).toBe(true);
  });

  it('rejects the invalid signature DE AD BE EF', async () => {
    const res = await validateFontFile(makeFont('fake.ttf', [0xde, 0xad, 0xbe, 0xef]));
    expect(res.valid).toBe(false);
    expect(res.error).toContain('Invalid font binary signature');
  });

  it('rejects malformed files: all zeros, text disguised as a font, and truncated files', async () => {
    expect((await validateFontFile(makeFont('zeros.ttf', [0, 0, 0, 0]))).valid).toBe(false);
    const text = new File(['<html>not a font at all</html>'], 'page.woff2', { type: 'font/woff2' });
    expect((await validateFontFile(text)).valid).toBe(false);

    const tiny = await validateFontFile(makeFont('tiny.ttf', TTF, 8));
    expect(tiny.valid).toBe(false);
    expect(tiny.error).toContain('empty or corrupted');
  });

  it('rejects TrueType Collections (.ttc and ttcf data) because they are not supported', async () => {
    const asTtf = await validateFontFile(makeFont('collection.ttf', TTCF));
    expect(asTtf.valid).toBe(false);
    expect(asTtf.error).toContain('TrueType Collection');

    const asTtc = await validateFontFile(makeFont('collection.ttc', TTCF));
    expect(asTtc.valid).toBe(false);
    expect(asTtc.error).toContain('Unsupported font format');
  });

  it('rejects a container that does not match the file extension', async () => {
    const woffAsTtf = await validateFontFile(makeFont('web.ttf', WOFF));
    expect(woffAsTtf.valid).toBe(false);
    expect(woffAsTtf.error).toContain('does not match');

    const ttfAsWoff2 = await validateFontFile(makeFont('desktop.woff2', TTF));
    expect(ttfAsWoff2.valid).toBe(false);
  });

  it('rejects unsupported extensions even when the bytes look like a valid font', async () => {
    for (const name of ['font.exe', 'font.txt', 'font', 'font.eot', 'font.svg']) {
      const res = await validateFontFile(makeFont(name, TTF));
      expect(res.valid, name).toBe(false);
      expect(res.error, name).toContain('Unsupported font format');
    }
  });

  it('still enforces the file size limit', async () => {
    const res = await validateFontFile(makeFont('big.ttf', TTF, 2 * 1024 * 1024), 1);
    expect(res.valid).toBe(false);
    expect(res.error).toContain('exceeds the limit');
  });

  it('REJECTS the font when the header cannot be read (FileReader failure)', async () => {
    vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementation(() => {
      throw new Error('read failure');
    });
    const file = makeFont('good.ttf', TTF);
    // Force the fallback path even if this jsdom version has native Blob readers.
    const originalSlice = file.slice.bind(file);
    file.slice = ((...args: Parameters<Blob['slice']>) => {
      const part = originalSlice(...args);
      Object.defineProperty(part, 'arrayBuffer', { value: undefined, configurable: true });
      return part;
    }) as Blob['slice'];

    const res = await validateFontFile(file);
    expect(res.valid).toBe(false);
    expect(res.error).toContain('Could not read the font file');
  });

  it('REJECTS the font when no reader API exists at all', async () => {
    vi.stubGlobal('FileReader', undefined);
    const file = makeFont('good.ttf', TTF);
    const originalSlice = file.slice.bind(file);
    file.slice = ((...args: Parameters<Blob['slice']>) => {
      const part = originalSlice(...args);
      Object.defineProperty(part, 'arrayBuffer', { value: undefined, configurable: true });
      return part;
    }) as Blob['slice'];

    const res = await validateFontFile(file);
    expect(res.valid).toBe(false);
    expect(res.error).toContain('Could not read the font file');
  });
});

describe('detectFontContainer', () => {
  it('identifies containers and returns null for short or unknown headers', () => {
    expect(detectFontContainer(new Uint8Array(TTF))).toBe('sfnt');
    expect(detectFontContainer(new Uint8Array(OTTO))).toBe('sfnt');
    expect(detectFontContainer(new Uint8Array(WOFF))).toBe('woff');
    expect(detectFontContainer(new Uint8Array(WOFF2))).toBe('woff2');
    expect(detectFontContainer(new Uint8Array(TTCF))).toBe('ttc');
    expect(detectFontContainer(new Uint8Array([0xde, 0xad, 0xbe, 0xef]))).toBeNull();
    expect(detectFontContainer(new Uint8Array([0, 1]))).toBeNull();
  });
});
