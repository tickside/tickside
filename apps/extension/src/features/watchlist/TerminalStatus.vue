<script setup lang="ts">
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import { displayLabel } from '@tickside/core/domain/directory'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { changeRatio } from '@tickside/core/domain/quote'
import { useQuotes } from '@/queries/quotes'
import { useDataStatus } from '@/queries/status'
import { usePinned } from '@/stores/pinned'
import { formatPercent } from '@/ui/format'
import Tooltip from '@/ui/tooltip/Tooltip'

import { signedPercent } from './terminal-text'

// Work mode's stand-in for the pinned strip (DESIGN.md 低調模式): a `top`-style first line whose
// figures are the pinned instruments' moves, each naming itself only in its hover.

const emit = defineEmits<{ open: [id: InstrumentId] }>()

const pinned = usePinned()
const { data } = useQuotes(pinned.list)
const status = useDataStatus()
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })

const time = new Intl.DateTimeFormat('zh-TW', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})
// `updatedAt` is 0 until a quote arrives: the clock then shows the time instead.
const clock = computed(() => time.format(status.value.updatedAt || now.value))

const figures = computed(() =>
  pinned.list.value.map((id) => {
    const quote = data.value[id]
    const { name } = displayLabel(id, quote?.name)
    return {
      id,
      text: quote ? signedPercent(changeRatio(quote)) : '-',
      hint: quote ? `${name} ${formatPercent(changeRatio(quote))}` : name,
    }
  }),
)
</script>

<template>
  <div class="px-3 pt-3 pb-1 text-xs leading-5 text-muted-foreground">
    <div>
      <span class="text-foreground">top</span> - {{ clock }} <span>load</span
      ><template v-for="figure in figures" :key="figure.id"
        >{{ ' '
        }}<Tooltip :text="figure.hint">
          <button
            type="button"
            class="text-foreground hover:underline"
            @click="emit('open', figure.id)"
          >
            {{ figure.text }}
          </button>
        </Tooltip></template
      >
    </div>
  </div>
</template>
