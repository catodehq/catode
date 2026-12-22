/// <reference types="vite/client" />

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- module augmentation requires interface
interface ImportMetaEnv {
  readonly VITE_CATODE_API_URL?: string;
}

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- module augmentation requires interface
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
