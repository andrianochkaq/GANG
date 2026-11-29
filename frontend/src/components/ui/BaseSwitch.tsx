type BaseSwitchProps = {
  isChecked: boolean;
  // Names the setting; read out with the state (Switch.md).
  label: string;
  onToggle: (isChecked: boolean) => void;
};

// The design-system Switch: only inside a list row, saves at once.
export default function BaseSwitch({ isChecked, label, onToggle }: BaseSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isChecked}
      aria-label={label}
      className="fc-switch"
      onClick={() => onToggle(!isChecked)}
    />
  );
}
