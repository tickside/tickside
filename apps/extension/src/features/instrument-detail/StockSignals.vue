<script setup lang="ts">
import { ChevronDown, TriangleAlert } from '@lucide/vue'
import { useElementSize, useTimeoutFn } from '@vueuse/core'
import { computed, ref, useTemplateRef, watch } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { latestSessionDate } from '@tickside/core/domain/market'
import { previousTaiwanTradingDate } from '@tickside/core/domain/publication'
import type { Quote } from '@tickside/core/domain/quote'
import { useMonthlyRevenue } from '@/queries/company-history'
import { useMarketPhases } from '@/queries/market-phase'
import { listingVenueOf, useStockChanges } from '@/queries/stock-changes'
import { changesView } from '@/features/watchlist/changes'
import { cn } from '@/ui/cn'
import Tooltip from '@/ui/tooltip/Tooltip'

import { shortDate } from './chips/chips-format'
import { detailKindOf } from './layout'
import { signalsOf, type Signal, type SignalTarget } from './signals'

/**
 * What is out of the ordinary with this security, in one line of tags under the header; nothing
 * at all on an ordinary day. A tag leads to the chart or table it comes from, the arrow opens
 * them all with what each is compared with. The page mounts it anew for each security.
 */
const props = defineProps<{ instrumentId: InstrumentId; quote: Quote }>()
const emit = defineEmits<{ show: [target: SignalTarget] }>()

const data = useStockChanges(
  () => [props.instrumentId],
  () => true,
)
const revenue = useMonthlyRevenue(
  () => props.instrumentId,
  () => detailKindOf(props.instrumentId) === 'stock',
)
const phaseOf = useMarketPhases()
const open = ref(false)
const view = computed(() =>
  changesView({
    ids: [props.instrumentId],
    quotes: { [props.instrumentId]: props.quote },
    quotesPending: false,
    references: data.references.value,
    priceStates: data.priceStates.value,
    chips: data.chips.value,
    relatives: data.relatives.value,
    companions: data.companions.value,
    relativeStates: data.relativeStates.value,
    held: new Set(),
    isOpen: (id) => phaseOf.value(id).trading,
    isListed: (id) => listingVenueOf(id) !== null,
    now: data.now.value,
    calendars: data.calendars.value,
  }),
)
const found = computed(() => {
  const holidays = data.calendars.value.tse
  return signalsOf({
    id: props.instrumentId,
    view: view.value,
    chips: data.chips.value.find((chip) => chip.dataset === 'institutional')?.data ?? null,
    chipsFrom: previousTaiwanTradingDate(
      latestSessionDate('tse', data.now.value, holidays),
      holidays,
    ),
    revenue: revenue.data.value ?? [],
  })
})
/**
 * Held back until everything is checked, so the tags come once, in their order, instead of moving
 * under the pointer as each request answers; but not for long, when one of them is slow.
 */
const PATIENCE_MS = 8000
const ready = ref(false)
useTimeoutFn(() => (ready.value = true), PATIENCE_MS)
const checking = computed(() => view.value.checking || revenue.isLoading.value)
watch(checking, (busy) => !busy && (ready.value = true), { immediate: true })
const signals = computed(() => (ready.value ? found.value : []))
/** Something was asked for and did not come: no tags is then not the same as nothing unusual. */
const failed = computed(
  () =>
    ready.value &&
    (data.priceStates.value.some((state) => state.failed) ||
      data.relativeStates.value.some((state) => state.failed) ||
      data.chips.value.some((chip) => chip.failed) ||
      revenue.isLoadingError.value),
)
/** What could not be checked; the names in it are of the one security on the page. */
const gaps = computed(() => [
  ...(checking.value ? ['還在檢查其餘的資料…'] : []),
  ...view.value.notYet,
  ...view.value.gaps.map((gap) => gap.split('：')[0]!),
  ...(revenue.isLoadingError.value ? ['月營收沒讀到'] : []),
])

const row = useTemplateRef<HTMLElement>('row')
const { width } = useElementSize(row)
const shown = computed(() =>
  signals.value.slice(0, width.value >= 440 ? 5 : width.value >= 280 ? 3 : 2),
)
const more = computed(() => signals.value.length - shown.value.length)
/** The last session's day while its market is shut: said once, before the tags. */
const session = computed(() => (view.value.isToday ? null : shortDate(view.value.day)))
const ofEarlier = ({ date }: Signal) => (date ? `${shortDate(date)} ` : '')
const dated = (signal: Signal) =>
  signal.target === 'revenue'
    ? ''
    : ofEarlier(signal) || (session.value === null ? '' : `${session.value} `)
const TONES = {
  // Lighter than `up-soft`, on which these words miss 4.5:1.
  up: 'bg-up/8 text-up',
  down: 'bg-down/8 text-down',
  none: 'bg-accent text-foreground',
} as const
</script>

<template>
  <section v-if="signals.length > 0 || failed" aria-label="這檔的異常">
    <div ref="row" class="flex h-7 items-center gap-1 px-3 pb-1">
      <span v-if="signals.length === 0" class="truncate text-2xs text-subtle-foreground"
        >有些資料沒讀到，還不知道有沒有異常</span
      >
      <span
        v-else-if="session && shown.some((signal) => !signal.date && signal.target !== 'revenue')"
        class="shrink-0 text-2xs text-subtle-foreground"
        >{{ session }}</span
      >
      <Tooltip
        v-for="signal in shown"
        :key="signal.key"
        :text="`${dated(signal)}${signal.title}\n${signal.detail}`"
      >
        <button
          type="button"
          class="group flex h-6 min-w-0 items-center"
          @click="emit('show', signal.target)"
        >
          <span
            :class="
              cn(
                'truncate rounded-sm px-1.5 py-0.5 text-2xs font-medium group-hover:underline',
                TONES[signal.tone],
              )
            "
            ><span v-if="signal.date" class="font-normal">{{ ofEarlier(signal) }}</span
            >{{ signal.text }}</span
          >
        </button>
      </Tooltip>
      <Tooltip :text="open ? '收合' : signals.length > 0 ? '看全部異常與說明' : '看哪些資料沒讀到'">
        <button
          type="button"
          class="ml-auto flex h-6 min-w-6 shrink-0 items-center justify-center gap-0.5 rounded-sm px-1 text-2xs text-subtle-foreground hover:bg-accent"
          :aria-expanded="open"
          :aria-label="
            open
              ? '收合異常'
              : signals.length > 0
                ? `看全部 ${signals.length} 項異常`
                : '看哪些資料沒讀到'
          "
          @click="open = !open"
        >
          <TriangleAlert
            v-if="failed && signals.length > 0"
            class="size-3 text-warning"
            aria-label="有些資料沒讀到"
          />
          <span v-if="more > 0">+{{ more }}</span>
          <ChevronDown aria-hidden="true" :class="cn('size-3.5', open && 'rotate-180')" />
        </button>
      </Tooltip>
    </div>
    <div v-if="open" class="scroll-y max-h-44 border-t">
      <ul class="divide-y">
        <li v-for="signal in signals" :key="signal.key">
          <button
            type="button"
            class="w-full px-3 py-1 text-left text-xs transition-colors hover:bg-accent focus-visible:outline-offset-[-2px]"
            @click="emit('show', signal.target)"
          >
            <span v-if="dated(signal)" class="mr-1 text-subtle-foreground">{{
              dated(signal).trim()
            }}</span
            >{{ signal.title }}
            <span class="block text-2xs whitespace-pre-line text-subtle-foreground">{{
              signal.detail
            }}</span>
          </button>
        </li>
      </ul>
      <div class="space-y-0.5 border-t px-3 py-1.5 text-2xs text-subtle-foreground">
        <p v-for="gap in gaps" :key="gap">{{ gap }}</p>
        <p>和這檔自己的過去比，少見的才列出來。不代表之後會漲或跌。</p>
      </div>
    </div>
  </section>
</template>
