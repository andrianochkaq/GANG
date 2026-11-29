import i18n from '../i18n';
import type { Receipt, ReceiptLine, ReceiptsApi } from './receiptsTypes';

// In-memory stand-in for /api/fridges/<id>/receipts/, switched on with
// VITE_AUTH_MOCK=true. An upload is "processing" until the first poll, which
// finds it ready with the lines below (or failed, when set so).
const RESPONSE_DELAY_MS = 600;

type SampleLine = Omit<ReceiptLine, 'name'> & { nameKey: string };

const SAMPLE: SampleLine[] = [
  {
    nameKey: 'milk',
    quantity: 1,
    unit: 'l',
    category: 'dairy',
    confidence: 0.96,
    catalogProduct: null,
  },
  {
    nameKey: 'eggs',
    quantity: 10,
    unit: 'pcs',
    category: 'meat-fish',
    confidence: 0.93,
    catalogProduct: null,
  },
  {
    nameKey: 'cheese',
    quantity: 200,
    unit: 'g',
    category: 'dairy',
    confidence: 0.42,
    catalogProduct: null,
  },
  {
    nameKey: 'tomatoes',
    quantity: 500,
    unit: 'g',
    category: 'vegetables',
    confidence: 0.9,
    catalogProduct: null,
  },
  {
    nameKey: 'chicken',
    quantity: 600,
    unit: 'g',
    category: 'meat-fish',
    confidence: 0.88,
    catalogProduct: null,
  },
];

// Names come from uk.json (receipt.mock), read when the mock is used.
function sampleLines(): ReceiptLine[] {
  return SAMPLE.map(({ nameKey, ...line }) => ({
    ...line,
    name: i18n.t(`receipt.mock.${nameKey}`),
  }));
}

type MockOutcome = { lines: ReceiptLine[] } | { error: string } | { sample: true };

let outcome: MockOutcome = { sample: true };
let receipts = new Map<string, Receipt>();
let nextId = 1;

function wait(delayMs: number): Promise<void> {
  return delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve();
}

function newId(): string {
  return `00000000-0000-4000-a000-${String(nextId++).padStart(12, '0')}`;
}

// What the next uploaded receipt turns into.
export function resetReceiptsMock(next: MockOutcome = { sample: true }): void {
  outcome = 'lines' in next ? { lines: next.lines.map((line) => ({ ...line })) } : next;
  receipts = new Map();
}

export function createMockReceiptsApi(delayMs = RESPONSE_DELAY_MS): ReceiptsApi {
  return {
    async uploadReceipt() {
      await wait(delayMs);
      const receipt: Receipt = {
        id: newId(),
        status: 'processing',
        lines: [],
        errorMessage: '',
        createdAt: new Date().toISOString(),
      };
      receipts.set(receipt.id, receipt);
      return { ...receipt };
    },
    async getReceipt(_fridgeId: string, receiptId: string) {
      await wait(delayMs);
      const receipt = receipts.get(receiptId);
      if (!receipt) {
        throw new Error(`No receipt ${receiptId}`);
      }
      const done: Receipt =
        'error' in outcome
          ? { ...receipt, status: 'failed', errorMessage: outcome.error }
          : {
              ...receipt,
              status: 'ready',
              lines:
                'lines' in outcome ? outcome.lines.map((line) => ({ ...line })) : sampleLines(),
            };
      receipts.set(receiptId, done);
      return { ...done, lines: done.lines.map((line) => ({ ...line })) };
    },
  };
}
