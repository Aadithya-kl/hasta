import { useId } from 'react';

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  /** Text shown for the value, also read by screen readers. */
  format?: (value: number) => string;
  hint?: string;
  minLabel?: string;
  maxLabel?: string;
}

/** A large, labelled range input that announces its value in words. */
export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
  hint,
  minLabel,
  maxLabel,
}: SliderProps) {
  const id = useId();
  const text = format ? format(value) : String(value);
  return (
    <div className="field slider">
      <label htmlFor={id}>
        {label}: <output htmlFor={id}>{text}</output>
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={text}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
      />
      {(minLabel || maxLabel) && (
        <div className="slider-ends" aria-hidden="true">
          <span>{minLabel}</span>
          <span>{maxLabel}</span>
        </div>
      )}
      {hint && (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}
