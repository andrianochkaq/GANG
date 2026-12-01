type BaseTextFieldProps = {
  id: string;
  // The visible label, with the unit after a comma.
  label: string;
  value: string;
  inputMode: 'numeric' | 'decimal';
  placeholder?: string;
  // A sentence under the field in danger text; null when the value is fine.
  errorText?: string | null;
  onChange: (value: string) => void;
};

// The design-system TextField in its compact form (fc-input--md) for number
// fields inside cards. The error goes right under the input.
export default function BaseTextField({
  id,
  label,
  value,
  inputMode,
  placeholder,
  errorText = null,
  onChange,
}: BaseTextFieldProps) {
  const errorId = `${id}-error`;
  return (
    <div className="fc-field">
      <label htmlFor={id} className="fc-field__label">
        {label}
      </label>
      <input
        id={id}
        className="fc-input fc-input--md"
        type="text"
        inputMode={inputMode}
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        aria-invalid={errorText ? true : undefined}
        aria-describedby={errorText ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {errorText ? (
        <span id={errorId} className="fc-field__error">
          {errorText}
        </span>
      ) : null}
    </div>
  );
}
