import type { APIRequestContext } from '@playwright/test';

import { MAILPIT_URL } from './stack';

const CODE_PATTERN = /\b(\d{6})\b/;
const POLL_ATTEMPTS = 20;
const POLL_PAUSE_MS = 500;

type MailpitMessage = { ID: string };

// Waits for the email sent to `address` and returns its 6-digit code.
export async function readEmailCode(request: APIRequestContext, address: string): Promise<string> {
  for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt += 1) {
    const search = await request.get(`${MAILPIT_URL}/api/v1/search`, {
      params: { query: `to:${address}` },
    });
    const found = (await search.json()) as { messages?: MailpitMessage[] };
    const newest = found.messages?.[0];
    if (newest) {
      const message = await request.get(`${MAILPIT_URL}/api/v1/message/${newest.ID}`);
      const body = (await message.json()) as { Text?: string };
      const match = CODE_PATTERN.exec(body.Text ?? '');
      if (match) return match[1];
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_PAUSE_MS));
  }
  throw new Error(`No email with a code arrived for ${address}.`);
}
