import { useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { getAuthErrorMessageKey } from '../../api/authErrors';
import { RECEIPT_IMAGE_TYPES } from '../../api/receiptsTypes';
import type { FileProblem } from './receiptFormat';
import { checkReceiptFile } from './receiptFormat';
import { canCompressReceipt, compressReceiptImage } from './receiptImage';
import { useUploadReceipt } from './useReceipt';

// The gallery picker lists HEIC photos only when the extension is named too.
const ACCEPT = [...RECEIPT_IMAGE_TYPES, '.heic'].join(',');

type ReceiptUploadProps = {
  fridgeId: string;
  onUploaded: (receiptId: string) => void;
};

// Two ways in: the camera (capture opens it straight away on a phone) or the
// gallery. Each is a label around its file input, so the whole button is the
// target and the keyboard reaches the input.
export default function ReceiptUpload({ fridgeId, onUploaded }: ReceiptUploadProps) {
  const { t } = useTranslation();
  const upload = useUploadReceipt(fridgeId);
  const [problem, setProblem] = useState<FileProblem | null>(null);
  const [isShrinking, setIsShrinking] = useState(false);
  const isBusy = upload.isPending || isShrinking;

  function startUpload(file: File) {
    const found = checkReceiptFile(file);
    setProblem(found);
    if (found) return;
    upload.mutate(file, { onSuccess: (receipt) => onUploaded(receipt.id) });
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // The same photo picked again must fire change again.
    event.target.value = '';
    if (!file) return;
    // A big photo is shrunk first, so only a wrong type stops it before that.
    const first = checkReceiptFile(file);
    if (first === 'wrongType') {
      setProblem(first);
      return;
    }
    if (!canCompressReceipt(file)) {
      startUpload(file);
      return;
    }
    setProblem(null);
    setIsShrinking(true);
    void compressReceiptImage(file)
      .then(startUpload)
      .finally(() => setIsShrinking(false));
  }

  const serverError = upload.isError ? getAuthErrorMessageKey(upload.error) : null;

  return (
    <div className="fc-card fc-receipt__upload">
      <div className="fc-receipt__paper fc-receipt__paper--lg" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
        <span />
      </div>
      <p className="fc-receipt__uploadtitle">{t('receipt.uploadTitle')}</p>
      <p className="fc-receipt__uploadtext">{t('receipt.uploadText')}</p>

      <div className="fc-receipt__picks">
        <label className="fc-btn fc-btn--primary fc-btn--block fc-receipt__pick">
          <input
            type="file"
            className="fc-sr"
            accept={ACCEPT}
            capture="environment"
            disabled={isBusy}
            onChange={handleFile}
          />
          {t('receipt.camera')}
        </label>
        <label className="fc-btn fc-btn--secondary fc-btn--block fc-receipt__pick">
          <input
            type="file"
            className="fc-sr"
            accept={ACCEPT}
            disabled={isBusy}
            onChange={handleFile}
          />
          {t('receipt.gallery')}
        </label>
      </div>

      {isBusy && (
        <p className="fc-receipt__uploadtext" role="status">
          {t('receipt.uploading')}
        </p>
      )}
      {problem && (
        <p className="fc-field__error" role="alert">
          {t(`receipt.fileErrors.${problem}`)}
        </p>
      )}
      {serverError && (
        <p className="fc-field__error" role="alert">
          {t(serverError.key, { detail: serverError.detail })}
        </p>
      )}
      <p className="fc-field__hint">{t('receipt.fileHint')}</p>
    </div>
  );
}
