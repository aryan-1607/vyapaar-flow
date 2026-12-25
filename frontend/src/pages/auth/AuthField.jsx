import { forwardRef, useId, useState } from 'react';
import { Eye, EyeOff, LockKeyhole } from 'lucide-react';

export const AuthField = forwardRef(function AuthField(
  { label, icon: Icon, error, hint, labelRight, prefix, trailing, className = '', inputClassName = '', id, ...rest },
  ref
) {
  const autoId = useId();
  const fieldId = id || autoId;
  const errorId = `${fieldId}-error`;
  const hintId = `${fieldId}-hint`;

  return (
    <div className={`auth-field ${className}`}>
      <div className="auth-label-row">
        <label htmlFor={fieldId} className="auth-label">
          {label}
        </label>
        {labelRight}
      </div>
      <div className={`auth-input-wrap${error ? ' has-error' : ''}`}>
        {Icon ? <Icon className="auth-input-icon" aria-hidden="true" /> : null}
        {prefix}
        <input
          id={fieldId}
          ref={ref}
          className={`auth-input ${inputClassName}`}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          {...rest}
        />
        {trailing}
      </div>
      {error ? (
        <p id={errorId} className="auth-field-error" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="auth-field-hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
});

export const PasswordField = forwardRef(function PasswordField(
  { label, labelRight, error, hint, ...rest },
  ref
) {
  const [visible, setVisible] = useState(false);

  return (
    <AuthField
      ref={ref}
      label={label}
      labelRight={labelRight}
      error={error}
      hint={hint}
      icon={LockKeyhole}
      type={visible ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          className="auth-eye-btn"
          onClick={() => setVisible((v) => !v)}
          onMouseDown={(e) => e.preventDefault()}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      }
      {...rest}
    />
  );
});
