import React, { useState } from 'react';

// Slide to the end to submit the surrounding form. Keyboard: End key, or Enter in any field.
export const SlideSubmit: React.FC<{ label: string; disabled?: boolean }> = ({ label, disabled }) => {
  const [value, setValue] = useState(0);
  const release = (el: HTMLInputElement) => {
    if (Number(el.value) >= 95) el.form?.requestSubmit();
    setValue(0);
  };
  return (
    <div className="relative">
      <span className={`absolute inset-0 flex items-center justify-center pl-8 text-sm font-semibold pointer-events-none ${disabled ? 'text-slate-950' : 'text-slate-200'}`}>
        {label}
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={disabled ? 100 : value}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => setValue(Number(e.target.value))}
        onPointerUp={(e) => release(e.currentTarget)}
        onPointerCancel={() => setValue(0)}
        onKeyUp={(e) => release(e.currentTarget)}
        className="slide-submit"
      />
      <button type="submit" disabled={disabled} tabIndex={-1} aria-hidden="true" className="sr-only">
        {label}
      </button>
    </div>
  );
};
