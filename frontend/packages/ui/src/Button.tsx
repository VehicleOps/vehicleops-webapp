import { forwardRef } from 'react';
import type { ButtonHTMLAttributes } from 'react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  kind?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'lg' | 'md';
  /** Đang xử lý: nút tắt và đổi sang nhãn tiến trình, không bấm lại được (Mục 6.9). */
  loading?: boolean;
  loadingLabel?: string;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({
  kind = 'primary',
  size = 'md',
  loading = false,
  loadingLabel,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}, ref) {
  const classes = ['btn', `btn--${kind}`, `btn--${size}`, className].filter(Boolean).join(' ');
  return (
    <button ref={ref} {...rest} type={type} className={classes} disabled={disabled || loading} aria-busy={loading || undefined}>
      {loading && loadingLabel ? loadingLabel : children}
    </button>
  );
});
