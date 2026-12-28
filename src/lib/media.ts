/**
 * Human-readable size and timestamp formatting helper class.
 */
export class DisplayFormatter {
  formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  formatLastSeen(iso?: string | null, online?: boolean): string {
    if (online) return 'Online';
    if (!iso) return 'Offline';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return 'Offline';

    const diffMs = Date.now() - date.getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'Last seen just now';
    if (mins < 60) return `Last seen ${mins}m ago`;

    const now = new Date();
    const sameDay =
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate();

    const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (sameDay) return `Last seen today at ${timeStr}`;

    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday =
      date.getFullYear() === yesterday.getFullYear() &&
      date.getMonth() === yesterday.getMonth() &&
      date.getDate() === yesterday.getDate();
    if (isYesterday) return `Last seen yesterday at ${timeStr}`;

    return `Last seen ${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${timeStr}`;
  }

  formatChatListTime(iso?: string | null): string {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const now = new Date();
    const sameDay =
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate();
    if (sameDay) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays < 7) {
      return date.toLocaleDateString([], { weekday: 'short' });
    }
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
}

/**
 * Client-side media compression and encrypted attachment encoding service class.
 */
export class MediaProcessor {
  constructor(private readonly formatter = displayFormatter) {}

  async toOptimizedWebp(
    file: File,
    options: { maxDimension?: number; quality?: number; maxBytes?: number } = {}
  ): Promise<{ dataUrl: string; size: number; width: number; height: number; mimeType: string }> {
    const maxDimension = options.maxDimension ?? 960;
    const initialQuality = options.quality ?? 0.82;
    const maxBytes = options.maxBytes ?? 450 * 1024;

    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not decode selected image file.'));
        el.src = imgUrl;
      });

      const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Browser canvas unavailable for image optimization.');
      }
      ctx.drawImage(img, 0, 0, width, height);

      let quality = initialQuality;
      let dataUrl = canvas.toDataURL('image/webp', quality);
      while (dataUrl.length * 0.75 > maxBytes && quality > 0.35) {
        quality = Math.max(0.35, quality - 0.12);
        dataUrl = canvas.toDataURL('image/webp', quality);
      }

      if (!dataUrl.startsWith('data:image/webp')) {
        throw new Error('Browser could not encode WebP image.');
      }

      const approxBytes = Math.round(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4);
      if (approxBytes > maxBytes) {
        throw new Error(
          `Image remains larger than ${this.formatter.formatBytes(maxBytes)} after compression.`
        );
      }

      return { dataUrl, size: approxBytes, width, height, mimeType: 'image/webp' };
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }

  async toEncryptedDataUrl(
    file: File,
    maxBytes = 768 * 1024
  ): Promise<{ dataUrl: string; size: number; mimeType: string; name: string }> {
    if (file.size > maxBytes) {
      throw new Error(
        `Attachments are limited to ${this.formatter.formatBytes(maxBytes)} for encrypted delivery.`
      );
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Failed to read attachment.'));
        }
      };
      reader.onerror = () => reject(new Error('Failed to read attachment.'));
      reader.readAsDataURL(file);
    });

    return {
      dataUrl,
      size: file.size,
      mimeType: file.type || 'application/octet-stream',
      name: file.name,
    };
  }
}

export const displayFormatter = new DisplayFormatter();
export const mediaProcessor = new MediaProcessor(displayFormatter);

export const formatBytes = (bytes: number) => displayFormatter.formatBytes(bytes);
export const formatLastSeen = (iso?: string | null, online?: boolean) =>
  displayFormatter.formatLastSeen(iso, online);
export const formatChatListTime = (iso?: string | null) => displayFormatter.formatChatListTime(iso);
export const fileToOptimizedWebp = (
  file: File,
  options: { maxDimension?: number; quality?: number; maxBytes?: number } = {}
) => mediaProcessor.toOptimizedWebp(file, options);
export const fileToEncryptedDataUrl = (file: File, maxBytes = 768 * 1024) =>
  mediaProcessor.toEncryptedDataUrl(file, maxBytes);
