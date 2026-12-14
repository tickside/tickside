<script setup lang="ts">
import {
  ArrowDownToLine,
  ArrowUpToLine,
  BetweenHorizontalStart,
  ClipboardCopy,
  Trash2,
} from '@lucide/vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
} from 'reka-ui'

import TransferItems from './TransferItems.vue'
import { MENU_CONTENT, MENU_ITEM, type ItemAction } from './group-item-menu'

/**
 * A managed row's menu (its ⋯ button, a right-click, the menu key): one instance for every row,
 * anchored to whatever opened it, rendered only while open. It acts on `what` (the row, or the
 * selection the row is part of); the page carries out the choice, so focus and selection stay
 * with it.
 */
const props = defineProps<{
  /** "台積電" or "已選 3 檔": the menu's title line, saying what it acts on. */
  title: string
  groupId: string
  /** The row's name, when the selection (not this row) would move in front of it. */
  insertBefore?: string
  reference: Element | { getBoundingClientRect: () => DOMRect }
  align: 'start' | 'end'
  returnFocus?: HTMLElement | null
}>()
const emit = defineEmits<{
  action: [action: ItemAction]
  close: []
  /** Closed after an action, its focus scope gone: the page may now place focus. */
  settled: []
}>()

let chosen = false
function choose(action: ItemAction) {
  chosen = true
  emit('action', action)
}

function onCloseAutoFocus(event: Event) {
  event.preventDefault()
  // After an action the page decides where focus goes (the row may have moved away), but only
  // now: while the menu was open its focus scope took focus straight back, and its unmounting
  // then dropped it on the body (seen in Chromium 2026-12-15).
  if (chosen) emit('settled')
  else props.returnFocus?.focus()
}
</script>

<template>
  <DropdownMenuRoot :open="true" @update:open="!$event && emit('close')">
    <DropdownMenuPortal>
      <DropdownMenuContent
        :reference="reference"
        :align="align"
        :side-offset="align === 'start' ? 2 : 4"
        :collision-padding="8"
        :class="MENU_CONTENT"
        @close-auto-focus="onCloseAutoFocus"
      >
        <p class="truncate px-2 py-1 text-2xs text-subtle-foreground">{{ title }}</p>
        <DropdownMenuItem
          v-if="insertBefore"
          :class="MENU_ITEM"
          @select="choose({ kind: 'before' })"
        >
          <BetweenHorizontalStart class="size-3.5 shrink-0" />
          <span class="truncate">移到{{ insertBefore }}前面</span>
        </DropdownMenuItem>
        <DropdownMenuItem :class="MENU_ITEM" @select="choose({ kind: 'top' })">
          <ArrowUpToLine class="size-3.5" />
          <span class="flex-1">移到最上</span>
          <kbd class="font-sans text-2xs text-subtle-foreground">Alt+Home</kbd>
        </DropdownMenuItem>
        <DropdownMenuItem :class="MENU_ITEM" @select="choose({ kind: 'bottom' })">
          <ArrowDownToLine class="size-3.5" />
          <span class="flex-1">移到最下</span>
          <kbd class="font-sans text-2xs text-subtle-foreground">Alt+End</kbd>
        </DropdownMenuItem>
        <DropdownMenuSeparator class="my-1 h-px bg-border" />
        <TransferItems :group-id="groupId" @transfer="choose({ kind: 'transfer', ...$event })" />
        <DropdownMenuItem :class="MENU_ITEM" @select="choose({ kind: 'copy-codes' })">
          <ClipboardCopy class="size-3.5" />複製代號
        </DropdownMenuItem>
        <DropdownMenuSeparator class="my-1 h-px bg-border" />
        <DropdownMenuItem
          :class="[MENU_ITEM, 'text-danger data-highlighted:bg-danger-soft']"
          @select="choose({ kind: 'remove' })"
        >
          <Trash2 class="size-3.5" />
          <span class="flex-1">移出群組</span>
          <kbd class="font-sans text-2xs text-subtle-foreground">Delete</kbd>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
