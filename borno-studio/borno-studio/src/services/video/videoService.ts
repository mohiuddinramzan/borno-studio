import type { AspectRatioOption, VideoMetadata } from '@/types';
import { generateId } from '@/utils/id';

export function resolveCanvasDimensions(
  aspectRatio: AspectRatioOption,
  sourceWidth = 1280,
  sourceHeight = 720,
  targetHeight?: number
): { width: number; height: number } {
  let ratio = sourceWidth > 0 && sourceHeight > 0 ? sourceWidth / sourceHeight : 16 / 9;
  if (aspectRatio === '9:16') ratio = 9 / 16;
  else if (aspectRatio === '16:9') ratio = 16 / 9;
  else if (aspectRatio === '1:1') ratio = 1;
  else if (aspectRatio === '4:5') ratio = 4 / 5;

  const baseH = targetHeight ?? (sourceHeight > 0 ? sourceHeight : 720);
  // Ensure even dimensions for H.264 compatibility
  const height = Math.max(240, Math.round(baseH / 2) * 2);
  const width = Math.max(240, Math.round((height * ratio) / 2) * 2);
  return { width, height };
}

export async function probeVideoFile(file: File): Promise<{
  meta: VideoMetadata;
  thumbnailDataUrl?: string;
}> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    const tempUrl = URL.createObjectURL(file);
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      URL.revokeObjectURL(tempUrl);
      video.removeAttribute('src');
      video.load();
    };

    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;
      const meta: VideoMetadata = {
        id: generateId('vid'),
        fileName: file.name,
        mimeType: file.type || 'video/mp4',
        fileSize: file.size,
        duration,
        width,
        height,
        aspectRatio: width / height,
      };

      // Capture a lightweight thumbnail frame
      const captureThumb = () => {
        try {
          const canvas = document.createElement('canvas');
          const thumbW = 240;
          const thumbH = Math.max(120, Math.round((thumbW * height) / width));
          canvas.width = thumbW;
          canvas.height = thumbH;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, thumbW, thumbH);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
            cleanup();
            resolve({ meta, thumbnailDataUrl: dataUrl });
            return;
          }
        } catch {
          // Ignore thumbnail errors
        }
        cleanup();
        resolve({ meta });
      };

      video.onseeked = captureThumb;
      try {
        video.currentTime = Math.min(0.5, duration / 3);
      } catch {
        captureThumb();
      }
    };

    video.onerror = () => {
      cleanup();
      reject(
        new Error(
          'Your browser cannot decode this video format or codec. Try converting to H.264 MP4 or WebM.'
        )
      );
    };

    video.src = tempUrl;
  });
}
