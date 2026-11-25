// Auto-discovers lightweight document_start hooks (e.g. `window.Worker`, `window.fetch`) before React and feature modules load.
import.meta.glob('./**/earlyHooks.ts', { eager: true });
