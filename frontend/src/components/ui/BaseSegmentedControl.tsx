export type BaseSegmentedControlOption<Value extends string> = {
  value: Value;
  label: string;
};

type BaseSegmentedControlProps<Value extends string> = {
  // Names the setting for the radio group.
  label: string;
  options: BaseSegmentedControlOption<Value>[];
  value: Value;
  onSelect: (value: Value) => void;
};

// The design-system SegmentedControl as a setting choice (role radiogroup)
// on a neutral track, for cards that sit on white.
export default function BaseSegmentedControl<Value extends string>({
  label,
  options,
  value,
  onSelect,
}: BaseSegmentedControlProps<Value>) {
  return (
    <div role="radiogroup" aria-label={label} className="fc-seg fc-seg--neutral">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={() => onSelect(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
