import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';

import NavIcon from '../../components/layout/NavIcon';
import { APP_PATHS } from '../../routes/paths';
import { isPendingReceipt } from '../../api/receiptsTypes';
import { useCurrentFridge } from '../fridges/useFridges';
import ReceiptProcessing from './ReceiptProcessing';
import ReceiptReview from './ReceiptReview';
import ReceiptUpload from './ReceiptUpload';
import { useReceipt } from './useReceipt';

// The receipt id sits in the URL, so a reload while it is read keeps waiting for it.
export const RECEIPT_PARAM = 'receipt';

// Add from a receipt (board Receipt3): upload a photo, wait while the AI
// reads it, check the lines and confirm. Nothing reaches the fridge before
// the confirm button.
export default function ReceiptPage() {
  const { t } = useTranslation();
  const fridge = useCurrentFridge();
  const [searchParams, setSearchParams] = useSearchParams();
  const receiptId = searchParams.get(RECEIPT_PARAM);
  const receiptQuery = useReceipt(fridge?.id, receiptId);
  const receipt = receiptQuery.data;

  function showReceipt(id: string) {
    setSearchParams({ [RECEIPT_PARAM]: id });
  }

  function startOver() {
    setSearchParams({});
  }

  const isReady = receipt?.status === 'ready';

  return (
    <section className="fc-subscreen fc-receipt" aria-labelledby="receipt-title">
      <header className="fc-subscreen__head">
        <Link to={APP_PATHS.fridgeAdd} className="fc-iconbtn" aria-label={t('receipt.back')}>
          <NavIcon name="back" />
        </Link>
        <div className="fc-subscreen__heading">
          <h1 id="receipt-title" className="fc-subscreen__title">
            {t(isReady ? 'receipt.reviewTitle' : 'receipt.title')}
          </h1>
          <p className="fc-subscreen__meta">
            {isReady
              ? t('receipt.reviewSubtitle')
              : fridge && t('fridge.form.into', { name: fridge.name })}
          </p>
        </div>
      </header>

      {!fridge && <p className="fc-fridge__status">{t('fridge.loading')}</p>}

      {fridge && !receiptId && <ReceiptUpload fridgeId={fridge.id} onUploaded={showReceipt} />}

      {fridge && receiptId && receiptQuery.isError && (
        <div className="fc-card fc-receipt__problem" role="alert">
          <p className="fc-receipt__problemtext">{t('receipt.loadError')}</p>
          <button type="button" className="fc-btn fc-btn--secondary" onClick={startOver}>
            {t('receipt.again')}
          </button>
        </div>
      )}

      {fridge && receiptId && !receiptQuery.isError && (!receipt || isPendingReceipt(receipt)) && (
        <ReceiptProcessing />
      )}

      {receipt?.status === 'failed' && (
        <div className="fc-card fc-receipt__problem" role="alert">
          <p className="fc-receipt__problemtitle">{t('receipt.failedTitle')}</p>
          <p className="fc-receipt__problemtext">
            {receipt.errorMessage || t('receipt.failedText')}
          </p>
          <button type="button" className="fc-btn fc-btn--primary" onClick={startOver}>
            {t('receipt.again')}
          </button>
        </div>
      )}

      {fridge && receipt && isReady && (
        <ReceiptReview
          key={receipt.id}
          fridgeId={fridge.id}
          receipt={receipt}
          onRetake={startOver}
        />
      )}
    </section>
  );
}
