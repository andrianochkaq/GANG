// Barcodes the lookup takes: EAN-8 and EAN-13 (services/barcode.py). A UPC
// code is the same number written shorter, so it is turned into an EAN-13
// here: UPC-A gets a leading 0, UPC-E is first expanded to UPC-A.

export type ScannedFormat = 'ean_13' | 'ean_8' | 'upc_a' | 'upc_e' | 'unknown';

// The check digit of an EAN or UPC number (the digits before it).
export function checkDigit(body: string): number {
  let sum = 0;
  for (let index = 0; index < body.length; index += 1) {
    const digit = Number(body[body.length - 1 - index]);
    sum += index % 2 === 0 ? digit * 3 : digit;
  }
  return (10 - (sum % 10)) % 10;
}

function hasValidCheck(code: string): boolean {
  return checkDigit(code.slice(0, -1)) === Number(code[code.length - 1]);
}

export function isValidEan(code: string): boolean {
  return /^(\d{8}|\d{13})$/.test(code) && hasValidCheck(code);
}

// UPC-E (8 digits: number system 0 or 1, six digits, check) to UPC-A.
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const system = code[0];
  const [d1, d2, d3, d4, d5, d6] = code.slice(1, 7);
  const check = code[7];
  let body: string;
  if (d6 === '0' || d6 === '1' || d6 === '2') body = `${d1}${d2}${d6}0000${d3}${d4}${d5}`;
  else if (d6 === '3') body = `${d1}${d2}${d3}00000${d4}${d5}`;
  else if (d6 === '4') body = `${d1}${d2}${d3}${d4}00000${d5}`;
  else body = `${d1}${d2}${d3}${d4}${d5}0000${d6}`;
  const upcA = `${system}${body}${check}`;
  return hasValidCheck(upcA) ? upcA : null;
}

// The EAN to look up, or null when the text is no valid code.
export function toLookupCode(text: string, format: ScannedFormat = 'unknown'): string | null {
  const digits = text.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  if (format === 'upc_e' || (format === 'unknown' && digits.length === 8 && !isValidEan(digits))) {
    const upcA = expandUpcE(digits);
    return upcA ? `0${upcA}` : null;
  }
  if (digits.length === 12) {
    const ean = `0${digits}`;
    return isValidEan(ean) ? ean : null;
  }
  return isValidEan(digits) ? digits : null;
}
