/**
 * Shared, environment-tolerant Blob/File readers.
 *
 * Modern browsers expose Blob.prototype.arrayBuffer()/text(), but some environments
 * (older mobile WebViews, jsdom used by Vitest) only provide FileReader. These helpers
 * prefer the native method and fall back to FileReader when it is available.
 *
 * They NEVER fabricate data: if the blob cannot be read, a BlobReadError is thrown so
 * callers can reject the file instead of treating it as valid.
 */

export class BlobReadError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = 'BlobReadError';
    if (options && 'cause' in options) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }
}

type MaybeReadableBlob = Blob & {
  arrayBuffer?: () => Promise<ArrayBuffer>;
  text?: () => Promise<string>;
};

function isBlobLike(value: unknown): value is Blob {
  if (!value || typeof value !== 'object') return false;
  const tag = Object.prototype.toString.call(value);
  return tag === '[object Blob]' || tag === '[object File]';
}

function hasFileReader(): boolean {
  return typeof FileReader !== 'undefined';
}

function readWithFileReader<T extends string | ArrayBuffer>(
  blob: Blob,
  mode: 'arrayBuffer' | 'text'
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    try {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result;
        if (result === null || result === undefined) {
          reject(new BlobReadError('FileReader returned no data.'));
          return;
        }
        resolve(result as T);
      };
      reader.onerror = () => {
        reject(new BlobReadError('FileReader failed to read the file.', { cause: reader.error }));
      };
      reader.onabort = () => {
        reject(new BlobReadError('Reading the file was aborted.'));
      };
      if (mode === 'arrayBuffer') reader.readAsArrayBuffer(blob);
      else reader.readAsText(blob);
    } catch (err) {
      reject(new BlobReadError('FileReader could not start reading the file.', { cause: err }));
    }
  });
}

/**
 * Copies bytes into an ArrayBuffer owned by the CURRENT JavaScript realm.
 * jsdom's FileReader creates buffers in its own realm, which makes `instanceof ArrayBuffer`
 * (used by libraries such as JSZip) fail. Only used on the FileReader fallback path.
 */
function toLocalArrayBuffer(source: ArrayBuffer): ArrayBuffer {
  const view = new Uint8Array(source);
  const copy = new ArrayBuffer(view.byteLength);
  new Uint8Array(copy).set(view);
  return copy;
}

export async function readBlobAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (!isBlobLike(blob)) {
    throw new BlobReadError('Expected a Blob or File, but received something else.');
  }

  const candidate = blob as MaybeReadableBlob;
  let nativeError: unknown;

  if (typeof candidate.arrayBuffer === 'function') {
    try {
      return await candidate.arrayBuffer();
    } catch (err) {
      nativeError = err;
      if (!hasFileReader()) {
        throw new BlobReadError('Could not read the file contents.', { cause: err });
      }
    }
  }

  if (!hasFileReader()) {
    throw new BlobReadError(
      'This environment cannot read file contents (no Blob.arrayBuffer or FileReader).'
    );
  }

  try {
    const buffer = await readWithFileReader<ArrayBuffer>(blob, 'arrayBuffer');
    return toLocalArrayBuffer(buffer);
  } catch (err) {
    throw err instanceof BlobReadError
      ? err
      : new BlobReadError('Could not read the file contents.', { cause: nativeError ?? err });
  }
}

export async function readBlobAsText(blob: Blob): Promise<string> {
  if (!isBlobLike(blob)) {
    throw new BlobReadError('Expected a Blob or File, but received something else.');
  }

  const candidate = blob as MaybeReadableBlob;

  if (typeof candidate.text === 'function') {
    try {
      return await candidate.text();
    } catch (err) {
      if (!hasFileReader()) {
        throw new BlobReadError('Could not read the file as text.', { cause: err });
      }
    }
  }

  if (!hasFileReader()) {
    throw new BlobReadError(
      'This environment cannot read file contents (no Blob.text or FileReader).'
    );
  }

  const text = await readWithFileReader<string>(blob, 'text');
  if (typeof text !== 'string') {
    throw new BlobReadError('FileReader did not return text.');
  }
  return text;
}

/** Reads only the first `length` bytes (e.g. a binary signature) of a Blob/File. */
export async function readBlobHeader(blob: Blob, length: number): Promise<Uint8Array> {
  if (typeof blob.slice !== 'function') {
    throw new BlobReadError('This file object does not support slicing.');
  }
  const buffer = await readBlobAsArrayBuffer(blob.slice(0, length));
  return new Uint8Array(buffer);
}
