import NavIcon from '../layout/NavIcon';

type BaseStepperProps = {
  // The value as text, with its unit and decimal comma.
  valueText: string;
  decreaseLabel: string;
  increaseLabel: string;
  isDecreaseDisabled?: boolean;
  isIncreaseDisabled?: boolean;
  onDecrease: () => void;
  onIncrease: () => void;
};

// The design-system Stepper: − and + around a value. The labels name the
// step and the thing ("50 ml more").
export default function BaseStepper({
  valueText,
  decreaseLabel,
  increaseLabel,
  isDecreaseDisabled = false,
  isIncreaseDisabled = false,
  onDecrease,
  onIncrease,
}: BaseStepperProps) {
  return (
    <div className="fc-stepper">
      <button
        type="button"
        aria-label={decreaseLabel}
        disabled={isDecreaseDisabled}
        onClick={onDecrease}
      >
        <NavIcon name="minus" />
      </button>
      <span className="fc-stepper__value" aria-live="polite">
        {valueText}
      </span>
      <button
        type="button"
        aria-label={increaseLabel}
        disabled={isIncreaseDisabled}
        onClick={onIncrease}
      >
        <NavIcon name="plus" />
      </button>
    </div>
  );
}
