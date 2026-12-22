<script setup lang="ts">
import { X } from '@lucide/vue'

import { cn } from '../cn'
import Tooltip from '../tooltip/Tooltip'
import { currentToast, dismissToast } from './toast'

function runAction() {
  const action = currentToast.value?.action
  dismissToast()
  action?.run()
}
</script>

<template>
  <!-- Floats over the bottom of the content, just above the status bar, or above a page's sticky
       action bar (`ui/page/footer-offset.ts`). -->
  <div
    aria-live="polite"
    class="pointer-events-none absolute inset-x-3 bottom-[calc(var(--page-footer-height,0px)+0.5rem)] z-30 flex justify-center"
  >
    <div
      v-if="currentToast"
      :key="currentToast.id"
      role="status"
      :class="
        cn(
          'pointer-events-auto flex min-h-8 max-w-full items-center gap-2 rounded-lg border py-1 pr-1 pl-3 text-xs shadow-lg',
          currentToast.tone === 'warning'
            ? 'border-transparent bg-warning-soft text-foreground'
            : 'bg-surface-raised text-foreground',
        )
      "
    >
      <span class="min-w-0 flex-1 truncate">{{ currentToast.message }}</span>
      <button
        v-if="currentToast.action"
        type="button"
        class="h-6 shrink-0 rounded-md px-2 font-medium text-primary hover:bg-accent-raised"
        @click="runAction"
      >
        {{ currentToast.action.label }}
      </button>
      <Tooltip text="關閉">
        <button
          type="button"
          aria-label="關閉"
          class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent-raised hover:text-foreground"
          @click="dismissToast"
        >
          <X class="size-3.5" />
        </button>
      </Tooltip>
    </div>
  </div>
</template>
