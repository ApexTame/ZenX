interface ImportMetaEnv {
  readonly VITE_ZENX_VERSION: string;
  readonly VITE_ZENX_DEV_SERVER: string;
  readonly VITE_ZENX_DEV_PORT: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
