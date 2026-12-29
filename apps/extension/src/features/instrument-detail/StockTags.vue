<script setup lang="ts">
import { ChevronDown, TriangleAlert } from '@lucide/vue'
import { useElementSize, useTimeoutFn } from '@vueuse/core'
import { computed, ref, useTemplateRef, watch } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import { useMonthlyRevenue } from '@/queries/company-history'
import { useMarketPhases } from '@/queries/market-phase'
import { listingVenueOf } from '@tickside/core/domain/market-day'
import { useStockChanges } from '@/queries/stock-changes'
import { TAGS, type FeatureTarget } from '@/features/stock-features/shown'
import { changesView } from '@/features/watchlist/changes'
import { cn } from '@/ui/cn'
import Tooltip from '@/ui/tooltip/Tooltip'

import { shortDate } from './chips/chips-format'
import { detailKindOf } from './layout'
import { bySide, onePerFamily, tagsOf, type Tag } from './tags'

/**
 * How this security stands, in one line of tags under the header; nothing at all when there is
 * nothing to say. A tag is a name alone and leads to the chart or table it comes from; the arrow
 * opens them all with their figures. The page mounts it anew for each security.
 */
const props = defineProps<{ instrumentId: InstrumentId; quote: Quote }>()
const emit = defineEmits<{ show: [target: FeatureTarget] }>()

const data = useStockChanges(
  () => [props.instrumentId],
  () => true,
  { atOnce: true },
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
    wanted: TAGS,
    quotes: { [props.instrumentId]: props.quote },
    quotesPending: false,
    histories: data.histories.value,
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
const found = computed(() =>
  tagsOf({
    id: props.instrumentId,
    view: view.value,
    revenue: revenue.data.value ?? [],
    today: taipeiDate(data.now.value),
  }),
)
const checking = computed(() => view.value.checking || revenue.isLoading.value)
/**
 * Held back until the stock's own data is in, so that its tags come together; but not for long,
 * when a part is slow. The comparison with the market can take half a minute the first time a
 * sector is met: it joins at the end, and nothing already there moves under the pointer.
 */
const PATIENCE_MS = 3000
const ready = ref(false)
useTimeoutFn(() => (ready.value = true), PATIENCE_MS)
const waiting = computed(
  () =>
    revenue.isLoading.value ||
    data.priceStates.value.some((state) => state.pending) ||
    data.chips.value.some((chip) => chip.data === undefined && !chip.failed),
)
watch(waiting, (busy) => !busy && (ready.value = true), { immediate: true })
/** The keys in the order they came; one that is gone keeps its place, for a price that wavers. */
const order = ref<string[]>([])
watch(
  [ready, found],
  ([isReady, all]) => {
    if (!isReady) return
    const came = all.map(({ key }) => key).filter((key) => !order.value.includes(key))
    if (came.length > 0) order.value = [...order.value, ...came]
  },
  { immediate: true },
)
const tags = computed(() =>
  order.value.flatMap((key) => found.value.find((tag) => tag.key === key) ?? []),
)
/** Something was asked for and did not come: no tags is then not the same as nothing to say. */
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
const shown = computed(() => onePerFamily(tags.value).slice(0, width.value >= 280 ? 3 : 2))
const more = computed(() => tags.value.length - shown.value.length)
/** The day it is of, unless today's: said where the figures are, not on the tag. */
const dayOf = ({ date, target }: Tag) => {
  if (target === 'revenue') return ''
  const day = date ?? (view.value.isToday ? null : view.value.day)
  return day === null ? '' : `${shortDate(day)} `
}
const TONES = {
  // Lighter than `up-soft`, on which these words miss 4.5:1.
  up: 'bg-up/8 text-up',
  down: 'bg-down/8 text-down',
  none: 'bg-accent text-foreground',
} as const
</script>

<template>
  <!-- The row's height while its tags are on their way: most stocks have some. -->
  <div v-if="!ready" class="h-7" aria-hidden="true" />
  <p v-else-if="tags.length === 0 && waiting" class="h-7 px-3 text-2xs text-subtle-foreground">
    檢查中…
  </p>
  <section v-else-if="tags.length > 0 || failed" aria-label="這檔的特徵">
    <div ref="row" class="flex h-7 items-center gap-1 px-3 pb-1">
      <span v-if="tags.length === 0" class="truncate text-2xs text-subtle-foreground"
        >有些資料沒讀到，標籤可能不完整</span
      >
      <Tooltip
        v-for="tag in shown"
        :key="tag.key"
        :text="`${dayOf(tag)}${tag.title}\n${tag.detail}`"
      >
        <button
          type="button"
          class="group flex h-6 min-w-0 items-center"
          @click="emit('show', tag.target)"
        >
          <span
            :class="
              cn(
                'truncate rounded-sm px-1.5 py-0.5 text-2xs font-medium group-hover:underline',
                TONES[tag.side],
              )
            "
            >{{ tag.text }}</span
          >
        </button>
      </Tooltip>
      <Tooltip :text="open ? '收合' : tags.length > 0 ? '看全部與說明' : '看哪些資料沒讀到'">
        <button
          type="button"
          class="ml-auto flex h-6 min-w-6 shrink-0 items-center justify-center gap-0.5 rounded-sm px-1 text-2xs text-subtle-foreground hover:bg-accent"
          :aria-expanded="open"
          :aria-label="
            open
              ? '收合特徵'
              : tags.length > 0
                ? `看全部 ${tags.length} 項特徵`
                : '看哪些資料沒讀到'
          "
          @click="open = !open"
        >
          <TriangleAlert
            v-if="failed && tags.length > 0"
            class="size-3 text-warning"
            aria-label="有些資料沒讀到"
          />
          <span v-if="more > 0">+{{ more }}</span>
          <ChevronDown aria-hidden="true" :class="cn('size-3.5', open && 'rotate-180')" />
        </button>
      </Tooltip>
    </div>
    <div v-if="open" class="scroll-y max-h-44 border-t">
      <section v-for="group in bySide(tags)" :key="group.title" class="not-first:border-t">
        <h3 class="px-3 pt-1.5 text-2xs text-subtle-foreground">{{ group.title }}</h3>
        <ul>
          <li v-for="tag in group.tags" :key="tag.key">
            <button
              type="button"
              class="w-full px-3 py-1 text-left text-xs transition-colors hover:bg-accent focus-visible:outline-offset-[-2px]"
              @click="emit('show', tag.target)"
            >
              <span v-if="dayOf(tag)" class="mr-1 text-subtle-foreground">{{
                dayOf(tag).trim()
              }}</span
              >{{ tag.title }}
              <span class="block text-2xs whitespace-pre-line text-subtle-foreground">{{
                tag.detail
              }}</span>
            </button>
          </li>
        </ul>
      </section>
      <div class="space-y-0.5 border-t px-3 py-1.5 text-2xs text-subtle-foreground">
        <p v-for="gap in gaps" :key="gap">{{ gap }}</p>
        <p>偏多、偏空是一般的看法，不代表之後會漲或跌。</p>
      </div>
    </div>
  </section>
</template>
