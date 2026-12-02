import { useTranslation } from 'react-i18next';

import NavIcon from '../../components/layout/NavIcon';
import type { StepRowState } from './recipeForm';

type RecipeEditorStepRowProps = {
  row: StepRowState;
  position: number;
  isFirst: boolean;
  isLast: boolean;
  onChange: (text: string) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
};

// One step of the editor: its number, the text and the tools to move it up
// or down or to remove it. The numbers follow the order.
export default function RecipeEditorStepRow({
  row,
  position,
  isFirst,
  isLast,
  onChange,
  onMove,
  onRemove,
}: RecipeEditorStepRowProps) {
  const { t } = useTranslation();
  return (
    <li className="fc-recipeeditor__row">
      <div className="fc-recipeeditor__step">
        <span className="fc-recipeeditor__number" aria-hidden="true">
          {position}
        </span>
        <textarea
          className="fc-recipeeditor__text"
          aria-label={t('recipes.editor.stepText', { position })}
          placeholder={t('recipes.editor.stepPlaceholder')}
          value={row.text}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      <div className="fc-recipeeditor__tools">
        <button
          type="button"
          className="fc-iconbtn fc-iconbtn--ghost fc-recipeeditor__up"
          aria-label={t('recipes.editor.moveStepUp', { position })}
          disabled={isFirst}
          onClick={() => onMove(-1)}
        >
          <NavIcon name="chevron" />
        </button>
        <button
          type="button"
          className="fc-iconbtn fc-iconbtn--ghost fc-recipeeditor__down"
          aria-label={t('recipes.editor.moveStepDown', { position })}
          disabled={isLast}
          onClick={() => onMove(1)}
        >
          <NavIcon name="chevron" />
        </button>
        <button
          type="button"
          className="fc-iconbtn fc-iconbtn--danger"
          aria-label={t('recipes.editor.removeStep', { position })}
          onClick={onRemove}
        >
          <NavIcon name="trash" />
        </button>
      </div>
    </li>
  );
}
