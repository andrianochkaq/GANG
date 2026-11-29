import { describe, expect, it } from 'vitest';

import { checkDigit, expandUpcE, isValidEan, toLookupCode } from './barcodeFormat';

describe('barcodeFormat', () => {
  it('computes the EAN check digit', () => {
    expect(checkDigit('400638133393')).toBe(1);
    expect(checkDigit('9638507')).toBe(4);
  });

  it('accepts EAN-13 and EAN-8 with a correct check digit only', () => {
    expect(isValidEan('4006381333931')).toBe(true);
    expect(isValidEan('96385074')).toBe(true);
    expect(isValidEan('4006381333932')).toBe(false);
    expect(isValidEan('123456789012')).toBe(false);
  });

  it('turns UPC-A into EAN-13 with a leading zero', () => {
    expect(toLookupCode('036000291452', 'upc_a')).toBe('0036000291452');
    expect(toLookupCode('036000291452')).toBe('0036000291452');
  });

  it('expands UPC-E to UPC-A, then to EAN-13', () => {
    expect(expandUpcE('04252614')).toBe('042100005264');
    expect(toLookupCode('04252614', 'upc_e')).toBe('0042100005264');
    // A typed 8-digit code that is no EAN-8 is tried as UPC-E.
    expect(toLookupCode('04252614')).toBe('0042100005264');
  });

  it('keeps EAN codes, ignores spaces and dashes, refuses the rest', () => {
    expect(toLookupCode(' 4006381 333931 ', 'ean_13')).toBe('4006381333931');
    expect(toLookupCode('9638-5074')).toBe('96385074');
    expect(toLookupCode('4006381333932')).toBeNull();
    expect(toLookupCode('abc')).toBeNull();
    expect(toLookupCode('12345')).toBeNull();
  });
});
