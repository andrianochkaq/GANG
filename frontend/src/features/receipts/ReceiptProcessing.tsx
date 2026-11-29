import { useTranslation } from 'react-i18next';

// While the AI reads the photo: a short note and the outline of the rows to come.
export default function ReceiptProcessing() {
  const { t } = useTranslation();

  return (
    <div className="fc-receipt__processing">
      <div className="fc-card fc-receipt__waitcard" role="status">
        <span className="fc-auth__spinner" aria-hidden="true" />
        <div className="fc-receipt__waittext">
          <p className="fc-receipt__uploadtitle">{t('receipt.processingTitle')}</p>
          <p className="fc-receipt__uploadtext">{t('receipt.processingText')}</p>
        </div>
      </div>
      <div className="fc-receipt__skeletons" aria-hidden="true">
        <span className="fc-skeleton fc-skeleton--row" />
        <span className="fc-skeleton fc-skeleton--row" />
        <span className="fc-skeleton fc-skeleton--row" />
      </div>
    </div>
  );
}
