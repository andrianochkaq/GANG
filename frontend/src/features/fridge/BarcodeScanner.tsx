import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { getAuthErrorMessageKey } from '../../api/authErrors';
import { productsApi } from '../../api/products';
import type { BarcodeProduct } from '../../api/productsTypes';
import NavIcon from '../../components/layout/NavIcon';
import { useModalFocus } from '../shopping/useModalFocus';
import type { ScannedFormat } from './barcodeFormat';
import { toLookupCode } from './barcodeFormat';
import { useBarcodeScanner } from './useBarcodeScanner';

type BarcodeScannerProps = {
  onFound: (product: BarcodeProduct) => void;
  onNotFound: (barcode: string) => void;
  onClose: () => void;
};

// The barcode scan (board AddProduct): the back camera reads EAN / UPC
// codes, and the code can be typed too, which is the way in when the camera
// is refused or missing. A found code fills the form; an unknown one goes
// back to the form with the code kept.
export default function BarcodeScanner({ onFound, onNotFound, onClose }: BarcodeScannerProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const codeId = useId();
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [isLooking, setIsLooking] = useState(false);
  // One lookup at a time: the camera keeps reading the same code meanwhile.
  const lookingRef = useRef(false);

  useModalFocus(dialogRef, onClose);

  async function lookUp(text: string, format: ScannedFormat, isTyped: boolean) {
    if (lookingRef.current) return;
    const barcode = toLookupCode(text, format);
    if (!barcode) {
      // A misread frame is ignored; only a typed code is worth a message.
      if (isTyped) setProblem(t('barcode.invalid'));
      return;
    }
    lookingRef.current = true;
    setIsLooking(true);
    setProblem(null);
    try {
      const product = await productsApi.lookupBarcode(barcode);
      if (product) onFound(product);
      else onNotFound(barcode);
    } catch (error) {
      const message = getAuthErrorMessageKey(error);
      setProblem(t(message.key, { detail: message.detail }));
      lookingRef.current = false;
      setIsLooking(false);
    }
  }

  const camera = useBarcodeScanner(videoRef, true, (hit) => {
    void lookUp(hit.text, hit.format, false);
  });
  const hasCamera = camera === 'starting' || camera === 'scanning';

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void lookUp(code, 'unknown', true);
  }

  return (
    <div className="fc-modal">
      <div className="fc-modal__scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="barcode-title"
        className="fc-modal__sheet fc-scanner"
      >
        <span className="fc-modal__handle" aria-hidden="true" />
        <div className="fc-scanner__head">
          <h2 id="barcode-title" className="fc-modal__title">
            {t('barcode.title')}
          </h2>
          <button
            type="button"
            className="fc-iconbtn fc-iconbtn--ghost"
            aria-label={t('barcode.close')}
            onClick={onClose}
          >
            <NavIcon name="close" />
          </button>
        </div>

        <div className="fc-scanner__view" hidden={!hasCamera}>
          <video
            ref={videoRef}
            className="fc-scanner__video"
            muted
            playsInline
            aria-hidden="true"
          />
          <span className="fc-scanner__frame" aria-hidden="true" />
        </div>

        <p className="fc-scanner__status" role="status">
          {isLooking
            ? t('barcode.looking')
            : camera === 'starting'
              ? t('barcode.starting')
              : camera === 'scanning'
                ? t('barcode.aim')
                : null}
        </p>

        {!hasCamera && (
          <div className="fc-banner fc-banner--info fc-scanner__nocamera" role="alert">
            <span>{t(camera === 'denied' ? 'barcode.denied' : 'barcode.unavailable')}</span>
          </div>
        )}

        <form className="fc-scanner__manual" onSubmit={handleSubmit} noValidate>
          <label htmlFor={codeId} className="fc-field__label">
            {t('barcode.codeLabel')}
          </label>
          <div className="fc-inputrow">
            <input
              id={codeId}
              className="fc-input fc-input--md"
              inputMode="numeric"
              autoComplete="off"
              placeholder={t('barcode.codePlaceholder')}
              value={code}
              maxLength={16}
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? `${codeId}-error` : undefined}
              onChange={(event) => setCode(event.target.value)}
            />
            <button
              type="submit"
              className="fc-btn fc-btn--secondary fc-btn--md"
              disabled={isLooking || code.trim() === ''}
            >
              {t('barcode.find')}
            </button>
          </div>
          {problem && (
            <p id={`${codeId}-error`} className="fc-field__error" role="alert">
              {problem}
            </p>
          )}
        </form>

        <button type="button" className="fc-btn fc-btn--text fc-btn--block" onClick={onClose}>
          {t('barcode.manual')}
        </button>
      </div>
    </div>
  );
}
