interface ImportMetaEnv {
  readonly VITE_ZENX_VERSION: string;
  readonly VITE_ZENX_DEV_SERVER: string;
  readonly VITE_ZENX_DEV_RELOAD_URL: string;
  readonly VITE_ZENX_DEV_LOADER: boolean;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
