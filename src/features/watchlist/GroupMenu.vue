<script setup lang="ts">
import { Ellipsis, Pencil, Trash2 } from '@lucide/vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { ref } from 'vue'

defineProps<{ canDelete: boolean }>()
const emit = defineEmits<{ rename: []; delete: [] }>()

// Deleting a group (and its list) asks for a second click instead of a modal dialog.
const confirming = ref(false)
// Rename is emitted only after the menu has closed and skipped returning focus to its trigger;
// otherwise the restored focus would immediately blur the rename input.
const renameRequested = ref(false)

function onCloseAutoFocus(event: Event) {
  if (!renameRequested.value) return
  renameRequested.value = false
  event.preventDefault()
  emit('rename')
}

function onDelete(event: Event) {
  if (!confirming.value) {
    event.preventDefault()
    confirming.value = true
    return
  }
  emit('delete')
}
</script>

<template>
  <DropdownMenuRoot @update:open="confirming = false">
    <DropdownMenuTrigger
      aria-label="群組選項"
      class="shrink-0 rounded p-1 text-muted-foreground hover:bg-accent"
    >
      <Ellipsis class="size-3.5" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="end"
        :side-offset="4"
        class="z-20 min-w-36 rounded-md border bg-surface-raised p-1 text-sm shadow-lg"
        @close-auto-focus="onCloseAutoFocus"
      >
        <DropdownMenuItem
          class="flex cursor-pointer items-center gap-2 rounded px-2 py-1 outline-none data-highlighted:bg-accent"
          @select="renameRequested = true"
        >
          <Pencil class="size-3.5" />重新命名群組
        </DropdownMenuItem>
        <DropdownMenuItem
          :disabled="!canDelete"
          class="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-danger outline-none data-disabled:cursor-default data-disabled:opacity-50 data-highlighted:bg-danger-soft"
          @select="onDelete"
        >
          <Trash2 class="size-3.5" />{{ confirming ? '再按一次確認刪除' : '刪除群組' }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
