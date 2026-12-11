/** The base path of the processed files, relative to the page (the plugin's `output`). */
export const DEFAULT_ASSETS_BASE = 'assets';

/** `base` and `path` joined with one slash; `path` alone when `base` is empty. */
export const joinPath = (base: string, path: string): string => (base ? `${base.replace(/\/$/, '')}/${path}` : path);
