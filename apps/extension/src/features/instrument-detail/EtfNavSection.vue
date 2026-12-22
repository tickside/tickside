<script setup lang="ts">
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'
import { describeFailure } from '@/queries/errors'
import { navPremium } from '@tickside/core/compute/quote-metrics'
import { useEtfNav } from '@/queries/etf-nav'
import { formatCompact, formatPercent, formatPriceOf } from '@/ui/format'
import HelpTip from '@/ui/help/HelpTip.vue'
import ErrorState from '@/ui/loading/ErrorState.vue'
import Skeleton from '@/ui/loading/Skeleton.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import { ETF_NAV_HELP } from './chart-help'
import { fullStamp, stampLabel } from './stamps'

/**
 * 淨值: an ETF's estimated NAV as its issuer publishes it, and the premium or discount of the live
 * price over it. A premium is a ratio, not a price move, so like 期現價差 it carries a sign and a
 * word, not trend colours (DESIGN.md「The Price-Only Red/Green Rule」).
 */
const props = defineProps<{ instrumentId: InstrumentId; quote?: Quote }>()

const nav = useEtfNav(() => props.instrumentId)
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const price = (value: number | null) => formatPriceOf(props.instrumentId, value)

const data = computed(() => nav.data.value ?? null)
const stamp = computed(() => {
  const time = data.value?.time ?? 0
  const label = stampLabel(time, now.value)
  return (
    label && {
      label: `${label} 更新`,
      hint: `發行商最後一次更新預估淨值：${fullStamp(time)}。各家發行商自己估算、自己決定更新頻率`,
    }
  )
})

const rows = computed(() => {
  const n = data.value
  if (!n) return []
  const premium = navPremium(n, props.quote)
  const word =
    premium.value === null || premium.value === 0 ? '' : premium.value > 0 ? '溢價' : '折價'
  return [
    {
      label: '預估淨值',
      value: price(n.estimatedNav),
      note: '',
      hint: '發行商依成分股即時價格估算的每單位淨值',
    },
    {
      label: '折溢價',
      value: formatPercent(premium.value),
      note: word,
      hint: premium.live
        ? `成交價 ÷ 預估淨值 − 1，用即時成交價計算，比發行商公布的數字新。正數是溢價（市價高於淨值），負數是折價`
        : `發行商公布的折溢價，用發行商當時取得的成交價計算。正數是溢價（市價高於淨值），負數是折價`,
    },
    {
      label: '公告淨值',
      value: price(n.prevNav),
      note: '',
      hint: '發行商最近一次正式公告的淨值。來源沒有寫是哪一天：盤中多半是前一個交易日的，收盤後可能已換成當天的',
    },
    {
      label: '單位數',
      value: n.units === null ? '—' : formatCompact(n.units),
      // U+2212 like every other signed figure (`formatSigned`), not Intl's hyphen.
      note: n.unitsChange
        ? `${n.unitsChange > 0 ? '+' : '−'}${formatCompact(Math.abs(n.unitsChange))}`
        : '',
      hint: [
        `發行商公告的已發行受益權單位總數${n.units === null ? '' : `：${n.units.toLocaleString('zh-TW')} 單位`}`,
        n.unitsChange
          ? `和前一日差異 ${n.unitsChange > 0 ? '+' : '−'}${Math.abs(n.unitsChange).toLocaleString('zh-TW')} 單位`
          : '',
        '增加代表申購（資金流入），減少代表買回',
      ]
        .filter(Boolean)
        .join('。'),
    },
  ]
})
</script>

<template>
  <section aria-labelledby="detail-etf-nav" class="border-t">
    <h2
      class="flex h-8 items-center justify-between gap-2 px-3 text-2xs font-medium text-muted-foreground"
    >
      <span class="flex shrink-0 items-center gap-0.5">
        <span id="detail-etf-nav">淨值</span>
        <HelpTip :help="ETF_NAV_HELP" />
      </span>
      <Tooltip v-if="stamp" :text="stamp.hint">
        <span class="truncate font-normal text-subtle-foreground">{{ stamp.label }}</span>
      </Tooltip>
    </h2>
    <div class="@container px-3 pb-3">
      <dl
        v-if="rows.length > 0"
        class="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs @[30rem]:grid-cols-4 @[30rem]:gap-x-4"
      >
        <Tooltip v-for="row in rows" :key="row.label" :text="row.hint">
          <div class="flex justify-between gap-2">
            <dt class="shrink-0 text-muted-foreground">{{ row.label }}</dt>
            <dd class="whitespace-nowrap">
              {{ row.value }}
              <!-- Same as 價差: the word waits for room, the hover says it anyway. -->
              <span
                v-if="row.note"
                class="hidden text-2xs text-subtle-foreground @[22rem]:inline"
                >{{ row.note }}</span
              >
            </dd>
          </div>
        </Tooltip>
      </dl>
      <ErrorState
        v-else-if="nav.isError.value"
        class="h-auto"
        title="無法取得預估淨值"
        :detail="describeFailure(nav.error.value, nav.dataUpdatedAt.value)"
        @retry="nav.refetch()"
      />
      <p v-else-if="nav.isSuccess.value" class="text-2xs text-subtle-foreground">
        發行商還沒有公布這檔的預估淨值
      </p>
      <div v-else class="grid grid-cols-2 gap-x-6 gap-y-2.5 py-0.5" aria-label="載入中">
        <div v-for="n in 4" :key="n" class="flex justify-between gap-2">
          <Skeleton class="h-3 w-12" />
          <Skeleton class="h-3 w-12" />
        </div>
      </div>
    </div>
  </section>
</template>
