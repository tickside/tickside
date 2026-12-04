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
import { ref } from 'vue'

defineProps<{ canDelete: boolean }>()
const emit = defineEmits<{ rename: []; delete: []; manage: [] }>()

// Rename is emitted only after the menu has closed and skipped returning focus to its trigger;
// otherwise the restored focus would immediately blur the rename input.
const renameRequested = ref(false)

function onCloseAutoFocus(event: Event) {
  if (!renameRequested.value) return
  renameRequested.value = false
  event.preventDefault()
  emit('rename')
}
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      aria-label="群組選項"
      class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
    >
      <Ellipsis class="size-3.5" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="end"
        :side-offset="4"
        :collision-padding="8"
        class="z-20 max-h-(--reka-dropdown-menu-content-available-height) min-w-40 overflow-y-auto rounded-lg border bg-surface-raised p-1 text-sm shadow-lg"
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
          @select="emit('delete')"
        >
          <Trash2 class="size-3.5" />刪除群組
        </DropdownMenuItem>
        <DropdownMenuSeparator class="my-1 h-px bg-border" />
        <DropdownMenuItem
          class="flex h-7 cursor-pointer items-center gap-2 rounded-md px-2 outline-none data-highlighted:bg-accent-raised"
          @select="emit('manage')"
        >
          <FolderCog class="size-3.5" />管理群組…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
