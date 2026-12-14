/** What a managed row's menu (or the toolbar) asked for; the page carries it out. */
export type ItemAction =
  | { kind: 'top' }
  | { kind: 'bottom' }
  /** The selection in front of the row the menu was opened on. */
  | { kind: 'before' }
  | { kind: 'transfer'; toId: string; move: boolean }
  | { kind: 'copy-codes' }
  | { kind: 'remove' }

// Same look as the watchlist's row menu (RowMenu.vue).
export const MENU_ITEM =
  'flex h-7 shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 outline-none data-disabled:cursor-default data-disabled:opacity-50 data-highlighted:bg-accent-raised data-[state=open]:bg-accent-raised'
export const MENU_CONTENT =
  'z-20 min-w-44 max-w-64 rounded-lg border bg-surface-raised p-1 text-sm shadow-lg max-h-(--reka-dropdown-menu-content-available-height) scroll-y'
