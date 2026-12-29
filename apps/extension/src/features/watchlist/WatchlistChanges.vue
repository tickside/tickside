<script lang="ts">
import { ref } from 'vue'

import Tooltip from '@/ui/tooltip/Tooltip'

/** Kept while the page lives, so coming back from a security finds the list as it was left. */
const open = ref(false)
</script>

<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'
import { computed } from 'vue'

import { replayPosition } from '@tickside/core/compute/positions'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'
import { useMarketPhases } from '@/queries/market-phase'
import { listingVenueOf } from '@tickside/core/domain/market-day'
import { useStockChanges } from '@/queries/stock-changes'
import { useHoldings } from '@/stores/holdings'
import { useUi } from '@/stores/ui'
import { cn } from '@/ui/cn'
import { shortDate } from '@/features/instrument-detail/chips/chips-format'
import { detailKindOf, remember } from '@/features/instrument-detail/layout'

import type { FeatureTarget } from '@/features/stock-features/shown'

import { changesView } from './changes'

/**
 * 今日焦點: which of the group to look at first today, in one line above the rows; pressed, all
 * that is new with each, leading to the chart or table that shows it (ADR 0026, 0027).
 */
const props = defineProps<{
  items: readonly InstrumentId[]
  quotes: Partial<Record<InstrumentId, Quote>>
  /** The quotes of exactly these items are still on their way. */
  quotesPending: boolean
}>()
const emit = defineEmits<{ open: [id: InstrumentId] }>()

const data = useStockChanges(
  () => props.items,
  () => true,
)
const phaseOf = useMarketPhases()
const holdings = useHoldings()
// By the trades alone: a stock dividend only ever adds shares.
const held = computed(
  () =>
    new Set(
      (holdings.holdings.value ?? [])
        .filter(({ trades }) => replayPosition(trades, { payouts: [] }).shares > 0)
        .map(({ id }) => id),
    ),
)
const view = computed(() =>
  changesView({
    ids: props.items,
    quotes: props.quotes,
    quotesPending: props.quotesPending,
    histories: data.histories.value,
    priceStates: data.priceStates.value,
    chips: data.chips.value,
    relatives: data.relatives.value,
    companions: data.companions.value,
    relativeStates: data.relativeStates.value,
    held: held.value,
    isOpen: (id) => phaseOf.value(id).trading,
    isListed: (id) => listingVenueOf(id) !== null,
    now: data.now.value,
    calendars: data.calendars.value,
  }),
)
const dated = (date: string | null) => (date ? `${shortDate(date)} ` : '')
/** 今日, or the day of the last session while its market is shut. */
const title = computed(() =>
  view.value.isToday ? '今日焦點' : `${shortDate(view.value.day)} 焦點`,
)
/** Each stock's most telling change, its day said when it is not the line's. */
const briefs = computed(() =>
  view.value.stocks
    .map(({ name, brief }) => `${name} ${dated(brief.date)}${brief.brief}`)
    .join('、'),
)
const followers = computed(() => view.value.following.map(({ name }) => name).join('、'))
/** The line itself: never 「沒有」 above a list that has something. */
const line = computed(() => {
  const { stocks, following, checking, gaps } = view.value
  if (stocks.length > 0) {
    return {
      count: stocks.length,
      text: briefs.value,
      rest: following.length > 0 ? `另 ${following.length} 檔跟著盤勢` : null,
    }
  }
  if (following.length > 0) {
    return { count: following.length, text: `${followers.value} 跟著盤勢變動`, rest: null }
  }
  const none = checking
    ? '檢查中…'
    : gaps.length > 0
      ? '目前沒有，但有些資料沒讀到'
      : '這組沒有特別的變化'
  return { count: 0, text: none, rest: null }
})
/** The open list: what is each security's own, then what mostly came with the market. */
const sections = computed(() =>
  [
    { title: null, stocks: view.value.stocks },
    { title: '主要是跟著大盤或同族群漲跌', stocks: view.value.following },
  ].filter(({ stocks }) => stocks.length > 0),
)

const ui = useUi()
function show(id: InstrumentId, target: FeatureTarget) {
  const kind = detailKindOf(id)
  const tab = target === 'candles' ? 'technical' : 'chips'
  let layout = remember(ui.state.value.detailLayout, kind, { zone: 'upper', tab })
  if (target !== 'candles') layout = remember(layout, kind, { sub: target, of: tab })
  ui.set('detailLayout', layout)
  // The changes are of daily bars: five-minute ones would not show them.
  if (target === 'candles') ui.set('chartPeriod', 'd')
  emit('open', id)
}
</script>

<template>
  <section :aria-label="title" class="border-t">
    <Tooltip :text="open ? '收合' : '看每一檔發生了什麼'">
      <button
        type="button"
        class="flex h-7 w-full items-center gap-2 px-3 text-left text-2xs transition-colors hover:bg-accent focus-visible:outline-offset-[-2px]"
        :aria-expanded="open"
        @click="open = !open"
      >
        <span class="shrink-0 font-medium">{{
          line.count > 0 ? `${title} ${line.count} 檔` : title
        }}</span>
        <span
          class="min-w-0 flex-1 truncate"
          :class="line.count > 0 ? 'text-muted-foreground' : 'text-subtle-foreground'"
          >{{ line.text }}</span
        >
        <span
          v-if="line.count > 0 && (view.checking || view.gaps.length > 0)"
          class="shrink-0 text-subtle-foreground"
          >{{ view.checking ? '檢查中' : '有缺漏' }}</span
        >
        <span v-if="line.rest" class="shrink-0 text-subtle-foreground">{{ line.rest }}</span>
        <ChevronDown
          aria-hidden="true"
          :class="cn('size-3.5 shrink-0 text-subtle-foreground', open && 'rotate-180')"
        />
      </button>
    </Tooltip>
    <div v-if="open" class="border-t">
      <section v-for="(section, i) in sections" :key="i" :class="i > 0 && 'border-t'">
        <h3 v-if="section.title" class="px-3 pt-1.5 text-2xs text-subtle-foreground">
          {{ section.title }}
        </h3>
        <ul class="divide-y">
          <li v-for="stock in section.stocks" :key="stock.id" class="flex text-xs">
            <Tooltip :text="stock.name">
              <button
                type="button"
                class="w-24 shrink-0 self-start truncate py-1 pr-2 pl-3 text-left font-medium hover:underline focus-visible:outline-offset-[-2px]"
                @click="emit('open', stock.id)"
              >
                {{ stock.name }}
                <span v-if="stock.held" class="block text-2xs font-normal text-subtle-foreground"
                  >持有</span
                >
              </button>
            </Tooltip>
            <ul class="min-w-0 flex-1">
              <li v-for="row in stock.rows" :key="`${row.date}|${row.title}`">
                <Tooltip :text="row.target === 'candles' ? '看日 K 線' : '看每天的買賣與餘額'">
                  <button
                    type="button"
                    :class="
                      cn(
                        'min-h-6 w-full py-1 pr-3 text-left transition-colors hover:bg-accent focus-visible:outline-offset-[-2px]',
                        section.title && 'text-muted-foreground',
                      )
                    "
                    @click="show(stock.id, row.target)"
                  >
                    <span v-if="row.date" class="mr-1 text-subtle-foreground">{{
                      shortDate(row.date)
                    }}</span
                    >{{ row.title }}
                    <span class="block text-2xs whitespace-pre-line text-subtle-foreground">{{
                      row.detail
                    }}</span>
                  </button>
                </Tooltip>
              </li>
            </ul>
          </li>
        </ul>
      </section>
      <div
        class="space-y-0.5 px-3 py-1.5 text-2xs text-subtle-foreground"
        :class="sections.length > 0 && 'border-t'"
      >
        <p v-if="view.checking">還在檢查其餘的資料…</p>
        <p v-for="note in view.notYet" :key="note">{{ note }}</p>
        <p v-for="gap in view.gaps" :key="gap">{{ gap }}</p>
        <p>
          列出最新一天才出現的變化（法人與融資是最近公布的那一天）：漲跌和平常的反應差很多、站上或跌破均線、創新高新低、爆量、法人轉買或轉賣、法人或融資大進大出。不代表之後會漲或跌。
        </p>
        <p>
          只是跟著大盤或同族群漲跌的台股另外列。<template v-if="view.priceOnly"
            >美股、期貨、指數只看價格，沒有扣掉大盤的影響。</template
          >
        </p>
      </div>
    </div>
  </section>
</template>
