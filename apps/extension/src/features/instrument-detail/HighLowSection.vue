<script setup lang="ts">
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import { useHighLowCounts } from '@/queries/high-low'
import HelpTip from '@/ui/help/HelpTip.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import { HIGH_LOW_HELP } from './chart-help'
import ChipsState from './chips/ChipsState.vue'
import { fullStamp, stampLabel } from './stamps'

/**
 * 漲跌家數's new highs and lows: how many listed and OTC stocks together (about 2,000, Yahoo's
 * screener) are at a 20-, 60- or 240-day high, or a 240-day low, the only low the screener has
 * (data-sources §17). Market direction, so highs take the up colour and lows the down, like 漲停
 * and 跌停 above. The same counts under 加權 and 櫃買: the screener does not split the markets.
 */
const query = useHighLowCounts()
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const count = new Intl.NumberFormat('zh-TW')

const counts = computed(() => {
  const c = query.data.value
  if (!c) return []
  return [
    { label: '20日新高', value: c.high20, tone: 'text-up' },
    { label: '60日新高', value: c.high60, tone: 'text-up' },
    { label: '240日新高', value: c.high240, tone: 'text-up' },
    { label: '240日新低', value: c.low240, tone: 'text-down' },
  ]
})

const stamp = computed(() => {
  const time = query.data.value?.time ?? 0
  const label = stampLabel(time, now.value)
  return (
    label && {
      label: `上市櫃合計 · ${label}`,
      hint: `Yahoo 選股器 ${fullStamp(time)} 的結果（各條件各自更新，可能差十幾分鐘）`,
    }
  )
})

const HINT =
  '股價創近 20、60、240 個交易日新高或新低的家數（Yahoo 選股器的條件，盤中會變），上市、上櫃合計約 2,000 檔；選股器沒有 20 日、60 日新低'
</script>

<template>
  <section aria-labelledby="detail-high-low" class="mt-3 border-t">
    <h2
      class="flex h-8 items-center justify-between gap-2 px-3 text-2xs font-medium text-muted-foreground"
    >
      <span class="flex shrink-0 items-center gap-0.5">
        <Tooltip :text="HINT">
          <span id="detail-high-low">新高、新低家數</span>
        </Tooltip>
        <HelpTip :help="HIGH_LOW_HELP" />
      </span>
      <Tooltip v-if="stamp" :text="stamp.hint">
        <span class="min-w-0 truncate font-normal text-subtle-foreground">{{ stamp.label }}</span>
      </Tooltip>
    </h2>
    <div v-if="counts.length > 0" class="@container px-3 pb-3">
      <Tooltip :text="HINT">
        <dl
          class="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs @[30rem]:grid-cols-4 @[30rem]:gap-x-4"
        >
          <div v-for="item in counts" :key="item.label" class="flex justify-between gap-2">
            <dt class="text-muted-foreground">{{ item.label }}</dt>
            <dd class="font-medium" :class="item.tone">{{ count.format(item.value) }}</dd>
          </div>
        </dl>
      </Tooltip>
      <p class="mt-2 text-2xs text-subtle-foreground">
        上市、上櫃合計，加權與櫃買看到的是同一組數字。來自 Yahoo 選股器。
      </p>
    </div>
    <ChipsState
      v-else
      :pending="query.isPending.value"
      :error="query.error.value"
      error-title="無法取得新高、新低家數"
      empty="Yahoo 沒有回傳家數"
      :rows="2"
      @retry="query.refetch()"
    />
  </section>
</template>
