<script setup lang="ts">
import { Ellipsis, FolderCog, Pencil, Trash2 } from '@lucide/vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { ref, watch } from 'vue'

import Tooltip from '@/ui/tooltip/Tooltip'

/**
 * The current group's menu. Without `reference` it is the ⋯ button; with one it is the tab's
 * right-click menu, open while rendered and anchored at the pointer (or the tab, from the keyboard).
 *
 * `manage` means a different place in each: the right-click menu manages that tab's group (its
 * items page), the ⋯ button opens group management's list of all groups.
 */
const props = defineProps<{
  canDelete: boolean
  reference?: Element | { getBoundingClientRect: () => DOMRect }
  returnFocus?: HTMLElement | null
}>()
const emit = defineEmits<{ rename: []; delete: []; manage: []; close: [] }>()

// Rename is emitted only after the menu has closed and skipped returning focus to its trigger;
// otherwise the restored focus would immediately blur the rename input.
const renameRequested = ref(false)
// Delete too: a group with items asks in place (`useGroupDeletion`), and the question must get
// the focus after the menu has let it go, not lose it to the trigger.
const deleteRequested = ref(false)

// The right-click menu stays mounted until its close has finished, so the rename above still
// runs after it; a new right-click while it is closing reopens it at the new spot.
const contextOpen = ref(true)
watch(
  () => props.reference,
  () => (contextOpen.value = true),
)

function onCloseAutoFocus(event: Event) {
  if (renameRequested.value) {
    renameRequested.value = false
    event.preventDefault()
    emit('rename')
  } else if (props.reference) {
    event.preventDefault()
    // A deleted group's tab is gone; the parent focuses the current tab on `close` instead.
    if (props.returnFocus?.isConnected) props.returnFocus.focus()
  }
  if (deleteRequested.value) {
    deleteRequested.value = false
    emit('delete')
  }
  if (props.reference) emit('close')
}
</script>

<template>
  <DropdownMenuRoot
    :open="reference ? contextOpen : undefined"
    @update:open="reference && !$event && (contextOpen = false)"
  >
    <Tooltip v-if="!reference" text="群組選項">
      <DropdownMenuTrigger
        aria-label="群組選項"
        class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
      >
        <Ellipsis class="size-3.5" />
      </DropdownMenuTrigger>
    </Tooltip>
    <DropdownMenuPortal>
      <DropdownMenuContent
        :reference="reference"
        :align="reference ? 'start' : 'end'"
        :side-offset="reference ? 2 : 4"
        :collision-padding="8"
        class="scroll-y z-20 max-h-(--reka-dropdown-menu-content-available-height) min-w-40 rounded-lg border bg-surface-raised p-1 text-sm shadow-lg"
        @close-auto-focus="onCloseAutoFocus"
      >
        <DropdownMenuItem
          class="flex h-7 cursor-pointer items-center gap-2 rounded-md px-2 outline-none data-highlighted:bg-accent-raised"
          @select="renameRequested = true"
        >
          <Pencil class="size-3.5" />重新命名群組
        </DropdownMenuItem>
        <DropdownMenuItem
          :disabled="!canDelete"
          class="flex h-7 cursor-pointer items-center gap-2 rounded-md px-2 text-danger outline-none data-disabled:cursor-default data-disabled:opacity-50 data-highlighted:bg-danger-soft"
          @select="deleteRequested = true"
        >
          <Trash2 class="size-3.5" />刪除群組
        </DropdownMenuItem>
        <DropdownMenuSeparator class="my-1 h-px bg-border" />
        <DropdownMenuItem
          class="flex h-7 cursor-pointer items-center gap-2 rounded-md px-2 outline-none data-highlighted:bg-accent-raised"
          @select="emit('manage')"
        >
          <FolderCog class="size-3.5" />{{ reference ? '管理這個群組…' : '管理所有群組…' }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
