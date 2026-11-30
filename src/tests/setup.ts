import '@testing-library/jest-dom';
import 'fake-indexeddb/auto';

// Mock URL.createObjectURL / revokeObjectURL for jsdom
if (typeof URL.createObjectURL === 'undefined') {
  URL.createObjectURL = () => `blob:mock-${Math.random().toString(36).slice(2)}`;
}
if (typeof URL.revokeObjectURL === 'undefined') {
  URL.revokeObjectURL = () => undefined;
}

// Mock FontFace API for jsdom tests
if (typeof globalThis.FontFace === 'undefined') {
  class MockFontFace {
    family: string;
    loaded: Promise<MockFontFace>;
    constructor(family: string, _source: ArrayBuffer | string) {
      this.family = family;
      this.loaded = Promise.resolve(this);
    }
    async load() {
      return this;
    }
  }
  (globalThis as unknown as { FontFace: typeof MockFontFace }).FontFace = MockFontFace;
}

if (typeof document !== 'undefined' && !document.fonts) {
  const set = new Set<unknown>();
  Object.defineProperty(document, 'fonts', {
    value: {
      add: (f: unknown) => set.add(f),
      delete: (f: unknown) => set.delete(f),
      load: async () => [],
      ready: Promise.resolve(),
    },
    configurable: true,
  });
}

// ---------------------------------------------------------------------------------------------
// Canvas 2D mock for jsdom (TEST ONLY — never imported by application code).
// jsdom does not implement HTMLCanvasElement.getContext and logs "Not implemented" errors.
// This stub implements only the CanvasRenderingContext2D members used by VideoPreview and
// subtitleRenderer; it does not draw anything. Real browsers are unaffected.
// ---------------------------------------------------------------------------------------------
if (typeof HTMLCanvasElement !== 'undefined') {
  const noop = () => undefined;

  const createMock2DContext = (canvas: HTMLCanvasElement) => ({
    canvas,
    // state properties
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineJoin: 'miter',
    miterLimit: 10,
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    shadowBlur: 0,
    shadowColor: 'rgba(0,0,0,0)',
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    // methods
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arcTo: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    fillText: noop,
    strokeText: noop,
    drawImage: noop,
    measureText: (text: string) => ({ width: String(text).length * 8 }),
    createLinearGradient: () => ({ addColorStop: noop }),
  });

  const mockGetContext = function (this: HTMLCanvasElement, contextId: string) {
    return contextId === '2d' ? createMock2DContext(this) : null;
  };

  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    value: mockGetContext,
    configurable: true,
    writable: true,
  });
}
