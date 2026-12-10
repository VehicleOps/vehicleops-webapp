import { forwardRef, useId, useState } from 'react';
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export interface FieldProps {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  required?: boolean | undefined;
  /** Hàm nhận `id` và các thuộc tính mô tả để gắn vào điều khiển bên trong. */
  children: (control: { id: string; 'aria-describedby': string | undefined; 'aria-invalid': true | undefined }) => ReactNode;
}

/** Nhãn, gợi ý và thông báo lỗi dưới ô; lỗi gắn vào điều khiển qua `aria-describedby` (Mục 11.6). */
export function Field({ label, error, hint, required, children }: FieldProps) {
  const id = useId();
  const noteId = error || hint ? `${id}-note` : undefined;
  return (
    <div className="field">
      <label htmlFor={id} className="field__label">
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      {children({ id, 'aria-describedby': noteId, 'aria-invalid': error ? true : undefined })}
      {error ? (
        <p id={noteId} className="field__note field__note--error">{error}</p>
      ) : hint ? (
        <p id={noteId} className="field__note">{hint}</p>
      ) : null}
    </div>
  );
}

interface BaseProps {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
}

export type TextInputProps = BaseProps & Omit<InputHTMLAttributes<HTMLInputElement>, 'className'>;

export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(function TextInput(
  { label, error, hint, required, ...rest },
  ref,
) {
  return (
    <Field label={label} error={error} hint={hint} required={required}>
      {(control) => <input ref={ref} className="input" required={required} {...control} {...rest} />}
    </Field>
  );
});

/** Ô mật khẩu có nút hiện, ẩn; cho phép dán (CLAUDE.md Mục 7.1 KH-01). */
export const PasswordInput = forwardRef<HTMLInputElement, TextInputProps>(function PasswordInput(
  { label, error, hint, required, ...rest },
  ref,
) {
  const [visible, setVisible] = useState(false);
  return (
    <Field label={label} error={error} hint={hint} required={required}>
      {(control) => (
        <div className="input-group">
          <input
            ref={ref}
            className="input"
            required={required}
            {...control}
            {...rest}
            type={visible ? 'text' : 'password'}
          />
          <button
            type="button"
            className="input-group__toggle"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            aria-pressed={visible}
          >
            {visible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
          </button>
        </div>
      )}
    </Field>
  );
});

export type SelectProps = BaseProps & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'>;

export function Select({ label, error, hint, required, children, ...rest }: SelectProps) {
  return (
    <Field label={label} error={error} hint={hint} required={required}>
      {(control) => (
        <select className="input" required={required} {...control} {...rest}>
          {children}
        </select>
      )}
    </Field>
  );
}

export type TextAreaProps = BaseProps & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'>;

export function TextArea({ label, error, hint, required, ...rest }: TextAreaProps) {
  return (
    <Field label={label} error={error} hint={hint} required={required}>
      {(control) => <textarea className="input input--area" required={required} {...control} {...rest} />}
    </Field>
  );
}

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> {
  label: ReactNode;
  error?: string | undefined;
}

export function Checkbox({ label, error, ...rest }: CheckboxProps) {
  const id = useId();
  return (
    <div className="field">
      <div className="checkbox">
        <input id={id} type="checkbox" aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-note` : undefined} {...rest} />
        <label htmlFor={id}>{label}</label>
      </div>
      {error ? <p id={`${id}-note`} className="field__note field__note--error">{error}</p> : null}
    </div>
  );
}
