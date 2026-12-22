<script setup lang="ts">
import { Pin } from '@lucide/vue'
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { togglePinned } from '@/features/market-overview/pinned-actions'
import { usePinned } from '@/stores/pinned'
import { cn } from '@/ui/cn'
import Tooltip from '@/ui/tooltip/Tooltip'

/** The detail page's 釘選, beside the star: one click puts the instrument on the strip or takes it off. */
const props = defineProps<{ instrumentId: InstrumentId; label: string }>()

const pinned = usePinned()
const on = computed(() => pinned.has(props.instrumentId))
</script>

<template>
  <Tooltip :text="on ? '已釘選，點一下取消' : '釘選：切到哪一頁，都會在上方的釘選區看到它'">
    <button
      type="button"
      :aria-pressed="on"
      aria-label="釘選"
      class="grid size-7 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
      data-onboarding="pin"
      @click="togglePinned(instrumentId, label)"
    >
      <Pin :class="cn('size-4', on && 'fill-current text-primary')" />
    </button>
  </Tooltip>
</template>
