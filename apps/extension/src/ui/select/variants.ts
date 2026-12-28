import { cva } from 'class-variance-authority'

/**
 * What a list is opened from. `field` is the form field, for pages that are saved; `tool` has no
 * ground until hovered, for what takes effect at once. Also for a menu that stands beside one.
 */
export const selectTrigger = cva('flex min-w-0 items-center rounded-md transition-colors', {
  variants: {
    look: {
      field:
        'h-8 gap-1 border border-transparent bg-surface-sunken pr-1.5 pl-2.5 text-left text-sm outline-none hover:bg-accent-hover focus-visible:border-ring data-[state=open]:border-ring data-[state=open]:bg-surface',
      tool: 'h-6 gap-0.5 pr-1 pl-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground',
    },
  },
  defaultVariants: { look: 'field' },
})
