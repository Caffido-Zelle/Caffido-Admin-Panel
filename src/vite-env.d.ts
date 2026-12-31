/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The API's origin, e.g. https://api.caffido.pk (no trailing slash, no path). */
  readonly VITE_API_URL: string;
  /** The public website, for "Open page" links. */
  readonly VITE_SITE_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
