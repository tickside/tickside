<script setup lang="ts">
import { onMounted, useId, useTemplateRef } from 'vue'

import { buttonVariants } from '../button/variants'
import { cn } from '../cn'

/**
 * An in-place confirmation, for the few deletions an undo toast cannot cover (DESIGN.md「刪除的
 * 確認」): it shows where the control that asked was, says what will be lost, and waits. Focus
 * starts on 取消, so Enter right after the first press does not delete; Esc cancels (and is
 * prevented, so it neither navigates back nor closes the popup). The caller puts focus back.
 */
defineProps<{
  /** The question with its consequence: what goes, how much, and that other devices lose it too. */
  message: string
  /** The destructive action's name, e.g. 「刪除群組」. */
  confirmLabel: string
  /** The action is running: both buttons wait. */
  busy?: boolean
}>()
const emit = defineEmits<{ confirm: []; cancel: [] }>()

const messageId = useId()
const cancelButton = useTemplateRef<HTMLButtonElement>('cancel')
onMounted(() => cancelButton.value?.focus())
</script>

<template>
  <div
    role="group"
    :aria-labelledby="messageId"
    class="rounded-md border p-2 text-xs"
    @keydown.esc.prevent="emit('cancel')"
    @click.stop
  >
    <p :id="messageId" class="text-pretty">{{ message }}</p>
    <div class="flex flex-wrap gap-2 pt-2">
      <button
        type="button"
        :class="
          cn(
            buttonVariants({ variant: 'outline', size: 'sm' }),
            'font-medium text-danger hover:bg-danger-soft hover:text-danger',
          )
        "
        :disabled="busy"
        @click="emit('confirm')"
      >
        {{ confirmLabel }}
      </button>
      <button
        ref="cancel"
        type="button"
        :class="buttonVariants({ variant: 'ghost', size: 'sm' })"
        :disabled="busy"
        @click="emit('cancel')"
      >
        取消
      </button>
    </div>
  </div>
</template>
