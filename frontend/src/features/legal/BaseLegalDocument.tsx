import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import TheAuthLayout from '../auth/TheAuthLayout';

type LegalDocumentKind = 'terms' | 'privacy';

type LegalDocumentSection = {
  title: string;
  body: string;
};

type BaseLegalDocumentProps = {
  kind: LegalDocumentKind;
};

// A text screen on the login frame (Login3 / Forgot3 recipe): back link,
// h1, then one card per section. Words come from the `legal.<kind>` keys.
export default function BaseLegalDocument({ kind }: BaseLegalDocumentProps) {
  const { t } = useTranslation();
  const sections = t(`legal.${kind}.sections`, {
    returnObjects: true,
  }) as LegalDocumentSection[];

  return (
    <TheAuthLayout
      brandTitle={t('auth.login.brandTitle')}
      brandText={t('auth.login.brandText')}
    >
      <Link to="/login" className="fc-link">
        {t('auth.back.toLogin')}
      </Link>
      <div className="fc-auth__intro">
        <h1 className="fc-auth__title">{t(`legal.${kind}.title`)}</h1>
        <p className="fc-auth__text">{t('legal.updated')}</p>
      </div>
      {sections.map((section) => (
        <section key={section.title} className="fc-card">
          <h2 className="fc-card__title">{section.title}</h2>
          <p className="fc-auth__text">{section.body}</p>
        </section>
      ))}
    </TheAuthLayout>
  );
}
