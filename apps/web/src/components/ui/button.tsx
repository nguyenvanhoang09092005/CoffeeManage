import { cva, type VariantProps } from 'class-variance-authority';
import { useEffect, useState, type ButtonHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';
import { useGuardedAction } from '../../lib/guarded-action';

const buttonVariants = cva(
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-primary text-on-primary hover:bg-secondary',
        secondary: 'bg-secondary text-on-secondary hover:bg-secondary/90',
        accent: 'bg-accent text-on-accent hover:bg-accent/90',
        outline: 'border border-border bg-card text-foreground hover:bg-muted',
        ghost: 'bg-transparent text-foreground hover:bg-muted',
        destructive: 'bg-destructive text-on-destructive hover:bg-destructive/90',
      },
      size: {
        default: 'min-h-11 px-4',
        sm: 'min-h-11 px-3 text-xs',
        lg: 'min-h-12 px-5 text-base',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export function Button({ className, variant, size, type = 'button', disabled, onClick, children, ...props }: ButtonProps) {
  const { pending } = useGuardedAction();
  const [clicked,setClicked] = useState(false);
  const busy=clicked && pending>0;
  useEffect(()=>{if(!pending && clicked)setClicked(false);},[clicked,pending]);
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      onClick={event=>{setClicked(true);onClick?.(event);}}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >{busy ? <span aria-hidden="true" className="inline-block h-3 w-3 animate-spin rounded-full border border-current border-r-transparent" /> : null}{children}</button>
  );
}
