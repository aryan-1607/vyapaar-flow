import { forwardRef, useId } from 'react';

export const FormField = forwardRef(function FormField(
  { label, error, hint, as = 'input', id, className = '', children, ...rest },
  ref
) {
  const autoId = useId();
  const fieldId = id || autoId;
  const controlClass = `input ${error ? 'input-error' : ''} ${className}`;

  return (
    <div>
      {label && (
        <label htmlFor={fieldId} className="mb-1.5 block text-sm font-medium text-slate-700">
          {label}
        </label>
      )}
      {as === 'select' ? (
        <select id={fieldId} ref={ref} className={controlClass} {...rest}>
          {children}
        </select>
      ) : as === 'textarea' ? (
        <textarea id={fieldId} ref={ref} className={controlClass} {...rest} />
      ) : (
        <input id={fieldId} ref={ref} className={controlClass} {...rest} />
      )}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {!error && hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
});
