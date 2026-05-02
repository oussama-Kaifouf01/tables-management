import type { Receipt } from '../format/receipt';
import type { PrinterAdapter } from './index';

type Listener = (receipt: Receipt) => void;
const listeners = new Set<Listener>();

export const printPreviewBus = {
  emit(receipt: Receipt) {
    for (const l of listeners) l(receipt);
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export const previewAdapter: PrinterAdapter = {
  name: 'preview',
  async print(receipt: Receipt) {
    printPreviewBus.emit(receipt);
  },
};
