<script setup lang="ts">
import { computed } from 'vue'

import { basis } from '@tickside/core/compute/quote-metrics'
import { displayLabel, tileLabel } from '@tickside/core/domain/directory'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'
import { monthPairOf, spotIndexOf } from '@tickside/core/domain/futures'
import { basisLabel } from '@/queries/futures-basis'
import { useMarketPhases } from '@/queries/market-phase'
import { formatChangeOf, formatSigned } from '@/ui/format'
import HelpTip from '@/ui/help/HelpTip.vue'
import Spinner from '@/ui/loading/Spinner.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import { BASIS_HELP } from './chart-help'

/**
 * 價差 of a futures contract: against its index (期現價差, TAIEX family only) and between the near
 * and next months. Spreads are not price moves, so they carry signs and words, not trend colours
 * (DESIGN.md「The Price-Only Red/Green Rule」).
 */
const props = defineProps<{
  instrumentId: InstrumentId
  /** The page's quotes, which include this contract's spread peers (`spreadPeersOf`). */
  quotes: Readonly<Partial<Record<InstrumentId, Quote>>>
  /** The page's quote request is still on its first answer for these peers. */
  loading?: boolean
}>()

const spotId = computed(() => spotIndexOf(props.instrumentId))
const pair = computed(() => monthPairOf(props.instrumentId))
const phaseOf = useMarketPhases()
const selfName = computed(() => {
  const label = displayLabel(props.instrumentId)
  return `${label.name}${label.code}`
})

const rows = computed(() => {
  const data = props.quotes
  const self = data[props.instrumentId]
  const result: {
    label: string
    value: string
    note: string
    hint: string
    offSession?: boolean
  }[] = []
  const spot = spotId.value ? data[spotId.value] : undefined
  if (self && spot) {
    const points = basis(self, spot)
    if (points !== null) {
      const spotName = displayLabel(spotId.value!).name
      const phase = phaseOf.value(spotId.value!)
      // Off the spot session the difference is mostly the futures' move since the spot close
      // (core's `basis`), so it is not called 正價差／逆價差 then.
      result.push(
        phase.trading
          ? {
              label: '期現價差',
              value: formatSigned(points),
              note: basisLabel(points),
              hint: `${selfName.value} − ${spotName}，點。正數是正價差（期貨高於現貨），負數是逆價差`,
            }
          : {
              label: `對${tileLabel(spotId.value!)}收盤`,
              value: formatSigned(points),
              note: '',
              offSession: true,
              hint: `${selfName.value} − ${spotName}的收盤價，點。${spotName}${phase.label}，這個差大多是收盤後期貨的漲跌，不是期現價差`,
            },
      )
    }
  }
  const near = pair.value ? data[pair.value.near] : undefined
  const next = pair.value ? data[pair.value.next] : undefined
  if (near?.price != null && next?.price != null) {
    const points = next.price - near.price
    result.push({
      label: '近遠月價差',
      value: formatChangeOf(pair.value!.near, points, near.price),
      note: basisLabel(points),
      hint: '近二（次月）減近一（近月），點；正數是遠月較高。次月成交較少，價格可能是較早的成交',
    })
  }
  return result
})

/** With no spread to show, which prices are missing (the tab would otherwise be blank). */
const missing = computed(() => {
  const ids = [spotId.value, pair.value?.near ?? null, pair.value?.next ?? null]
  return [...new Set(ids)]
    .filter((id): id is InstrumentId => id !== null && props.quotes[id]?.price == null)
    .map((id) => tileLabel(id, props.quotes[id]?.name))
})

/** Shown under the figures while the index is not trading: what the first figure is instead. */
const spotClosed = computed(() => {
  const id = spotId.value
  if (id === null || !rows.value.some((row) => row.offSession)) return null
  const phase = phaseOf.value(id)
  return phase.trading
    ? null
    : `${displayLabel(id).name}${phase.label}，第一個數字是期貨和它收盤價的差，含收盤後的漲跌；開盤後才是期現價差`
})
</script>

<template>
  <section aria-labelledby="detail-spread" class="border-t">
    <h2 class="flex h-8 items-center gap-0.5 px-3 text-2xs font-medium text-muted-foreground">
      <span id="detail-spread">價差</span>
      <HelpTip :help="BASIS_HELP" />
    </h2>
    <Spinner v-if="rows.length === 0 && loading" class="h-24" />
    <p v-else-if="rows.length === 0" class="px-3 pb-3 text-xs text-muted-foreground">
      目前算不出價差：{{
        missing.length > 0 ? `${missing.join('、')}沒有價格` : '缺少報價'
      }}。報價更新後會自動補上。
    </p>
    <div v-else class="@container px-3 pb-3">
      <dl class="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs @[30rem]:grid-cols-4 @[30rem]:gap-x-4">
        <Tooltip v-for="row in rows" :key="row.label" :text="row.hint">
          <div class="flex justify-between gap-2">
            <dt class="shrink-0 text-muted-foreground">{{ row.label }}</dt>
            <dd class="whitespace-nowrap">
              {{ row.value }}
              <!-- The figure's name never truncates; the word after it waits for room (and the
                 title says it). -->
              <span
                v-if="row.note"
                class="hidden text-2xs text-subtle-foreground @[22rem]:inline"
                >{{ row.note }}</span
              >
            </dd>
          </div>
        </Tooltip>
      </dl>
      <p v-if="spotClosed" class="mt-2 text-2xs text-subtle-foreground">{{ spotClosed }}</p>
    </div>
  </section>
</template>
