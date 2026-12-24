// Types of check-thumbnails.mjs, for the test that imports it.

export interface ThumbnailSpec {
  name: string;
  width: number;
  height: number;
  formats: Array<'jpeg' | 'png'>;
  /** The limit in units of 1024 bytes; none for the 56×56. */
  maxKB?: number;
  /** A source PSD is asked beside the image. */
  psd: boolean;
}

export const THUMBNAILS: ThumbnailSpec[];
export function imageInfo(bytes: Uint8Array): { format: 'png' | 'jpeg' | 'psd'; width: number; height: number } | null;
export function checkImage(spec: ThumbnailSpec, bytes: Uint8Array, file?: string): string[];
export function checkPsd(spec: ThumbnailSpec, bytes: Uint8Array, file?: string): string[];
export function checkThumbnails(dir: string): { problems: string[]; files: string[] };
export function reportThumbnails(dir: string, log?: (line: string) => void, fail?: (line: string) => void): number;
