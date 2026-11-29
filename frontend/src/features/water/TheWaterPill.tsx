import { useTranslation } from 'react-i18next';

import NavIcon from '../../components/layout/NavIcon';
import { HEADER_ADD_ML, formatLiters } from './waterFormat';

type TheWaterPillProps = {
  totalMl: number;
  goalMl: number;
  onAdd: () => void;
};

// The header water button (WaterPill.md): total / goal in litres; one tap
// adds a glass. From 1024 px the label also says what the tap does.
export default function TheWaterPill({ totalMl, goalMl, onAdd }: TheWaterPillProps) {
  const { t } = useTranslation();
  const total = formatLiters(totalMl);
  const goal = formatLiters(goalMl);

  return (
    <button
      type="button"
      className="fc-waterpill"
      aria-label={t('water.pill.aria', { total, goal, amount: HEADER_ADD_ML })}
      onClick={onAdd}
    >
      <NavIcon name="water" />
      <span>{t('water.pill.value', { total, goal })}</span>
      <span className="fc-waterpill__wide" aria-hidden="true">
        {` · ${t('water.pill.add', { amount: HEADER_ADD_ML })}`}
      </span>
    </button>
  );
}
