export interface DesktopPdfPayload {
  name: string;
  bytes: Uint8Array;
}

declare global {
  interface Window {
    launchQueue?: {
      setConsumer: (
        consumer: (launchParams: {
          files?: Array<{ getFile: () => Promise<File> }>;
        }) => void | Promise<void>
      ) => void;
    };
    desktopPdf?: {
      onOpenPdf: (callback: (payload: DesktopPdfPayload) => void) => () => void;
      signalReady: () => void;
    };
  }
}

/**
 * Registers handlers for OS "Open With -> PDF Local Studio" launches:
 * 1) PWA File Handling API (Chrome / Edge installed desktop app)
 * 2) Electron desktop shell IPC (when packaged/run as a native .exe)
 */
export function registerOpenWithHandlers(
  onOpen: (payload: DesktopPdfPayload) => void
): () => void {
  const cleanups: Array<() => void> = [];

  // 1. PWA File Handling API (Windows/macOS "Open with" for installed web apps)
  if (typeof window !== 'undefined' && window.launchQueue?.setConsumer) {
    window.launchQueue.setConsumer(async (launchParams) => {
      const fileHandle = launchParams.files?.[0];
      if (!fileHandle) return;
      try {
        const file = await fileHandle.getFile();
        if (!file) return;
        const buf = await file.arrayBuffer();
        onOpen({ name: file.name, bytes: new Uint8Array(buf) });
      } catch (err) {
        console.error('Failed to open launched PDF file:', err);
      }
    });
  }

  // 2. Electron desktop bridge
  if (typeof window !== 'undefined' && window.desktopPdf) {
    const unsub = window.desktopPdf.onOpenPdf((payload) => {
      if (payload?.bytes && payload?.name) {
        onOpen({ name: payload.name, bytes: new Uint8Array(payload.bytes) });
      }
    });
    cleanups.push(unsub);
    window.desktopPdf.signalReady();
  }

  return () => {
    for (const fn of cleanups) fn();
  };
}
