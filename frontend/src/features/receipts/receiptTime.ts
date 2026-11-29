import type { TFunction } from 'i18next';

// "today, 18:05" (receipt.today) for a receipt sent today, "27 November, 18:05" otherwise.
export function formatReceiptTime(
  t: TFunction,
  language: string,
  isoDateTime: string,
  now = new Date(),
): string {
  const date = new Date(isoDateTime);
  const time = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' }).format(
    date,
  );
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const day = isToday
    ? t('receipt.today')
    : new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long' }).format(date);
  return `${day}, ${time}`;
}
