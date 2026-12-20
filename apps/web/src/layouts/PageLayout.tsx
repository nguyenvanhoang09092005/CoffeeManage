import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/utils';

export interface PageContainerProps extends HTMLAttributes<HTMLDivElement> {
  /**
   * 'wide' (default): full remaining width after sidebar, capped at 1760px on ultrawide screens.
   * 'full': edge-to-edge full width (KDS / Cashier rapid-operation screens).
   * 'narrow': centered focused width for compact account/form views.
   */
  size?: 'wide' | 'full' | 'narrow';
  as?: 'div' | 'section';
}

const SIZE_CLASSES: Record<NonNullable<PageContainerProps['size']>, string> = {
  wide: 'mx-auto flex w-full max-w-[1760px] min-w-0 flex-col gap-5',
  full: 'flex w-full min-w-0 flex-col gap-4',
  narrow: 'mx-auto flex w-full max-w-4xl min-w-0 flex-col gap-5',
};

export function PageContainer({
  size = 'wide',
  as = 'div',
  className,
  children,
  ...props
}: PageContainerProps) {
  const Tag = as;
  return (
    <Tag className={cn(SIZE_CLASSES[size], className)} {...props}>
      {children}
    </Tag>
  );
}

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  badge,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        'flex flex-col gap-3 border-b border-border/70 pb-4 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">{title}</h1>
          {badge}
        </div>
        {description ? (
          <p className="text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </header>
  );
}

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card/60 px-6 py-10 text-center',
        className,
      )}
    >
      {icon ? (
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          {icon}
        </div>
      ) : null}
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {description ? (
        <p className="max-w-md text-xs text-muted-foreground">{description}</p>
      ) : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export interface ToggleSwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  label: string;
  className?: string;
}

export function ToggleSwitch({
  checked,
  onCheckedChange,
  disabled = false,
  label,
  className,
}: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-transparent transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50',
        checked ? 'bg-primary' : 'bg-muted-foreground/35',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none inline-block h-4 w-4 rounded-full bg-card shadow-sm transition-transform duration-150',
          checked ? 'translate-x-5' : 'translate-x-1',
        )}
      />
    </button>
  );
}
