<script setup lang="ts">
import { Plus, TriangleAlert } from '@lucide/vue'
import { refDebounced, useIntersectionObserver, useOnline } from '@vueuse/core'
import { computed, nextTick, ref, shallowRef, useTemplateRef, watch } from 'vue'

import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { MARKETS } from '@tickside/core/domain/market'
import { LISTING_VENUES, type ListingVenue } from '@tickside/core/domain/market-day'
import type { RankingMarket } from '@tickside/core/domain/ranking'
import { formatYi, shortDate } from '@/features/instrument-detail/chips/chips-format'
import { CHIPS_MORE } from '@/features/instrument-detail/chips/grid'
import HistoryFooter from '@/features/instrument-detail/chips/HistoryFooter.vue'
import { describeFailure } from '@/queries/errors'
import { useKnownNames } from '@/queries/known-names'
import { useMissingMarketDays } from '@/queries/market-days'
import { screenDaysOf, useScreen } from '@/queries/screen'
import { useUi } from '@/stores/ui'
import { Button } from '@/ui/button'
import ErrorState from '@/ui/loading/ErrorState.vue'
import RowsSkeleton from '@/ui/loading/RowsSkeleton.vue'
import { toast } from '@/ui/toast/toast'

import QuoteRows, { type QuoteRow } from './QuoteRows.vue'
import {
  asCondition,
  conditionText,
  furthestBack,
  isSame,
  restore,
  type ScreenCondition,
} from './screen-conditions'
import {
  downloadOf,
  emptyText,
  haltedText,
  LIST_STEP,
  listFooter,
  offerText,
  toAsk,
} from './screen-view'
import ScreenCatalogue from './ScreenCatalogue.vue'
import ScreenConditions from './ScreenConditions.vue'

/**
 * 排行〔選股〕: the common stocks that meet every condition picked, judged on this device on the
 * latest day whose closes are in (ADR 0027, 0025). Two states in one place: picking from the
 * whole catalogue, and the conditions with what they find. Nothing is fetched until there is a
 * condition, and minutes of downloading only start once agreed to.
 */
const props = defineProps<{ market: RankingMarket }>()
const emit = defineEmits<{ open: [id: InstrumentId] }>()

const ui = useUi()
// By value: judging the market again takes a moment, and `ui` changes for other reasons too.
const stored = computed(() => JSON.stringify(ui.state.value.screenConditions))
const conditions = computed(() => restore(JSON.parse(stored.value) as ScreenCondition[] | null))
const save = (next: readonly ScreenCondition[]) => ui.set('screenConditions', next)
const names = computed(() => conditions.value.map((one) => conditionText(one).name))

const picking = ref(false)
const choosing = computed(() => picking.value || conditions.value.length === 0)
function toggle(entry: ScreenCondition) {
  picking.value = true
  const others = conditions.value.filter((one) => !isSame(one, entry))
  save(others.length < conditions.value.length ? others : [...conditions.value, entry])
}
const change = (index: number, condition: ScreenCondition) =>
  save(conditions.value.map((one, i) => (i === index ? condition : one)))
// What was pressed goes away with its view or its row: the keyboard carries on from the first
// control of what is there instead.
const panel = useTemplateRef<HTMLElement>('panel')
const carryOn = () =>
  nextTick(() => panel.value?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }))
watch(choosing, carryOn)
function remove(index: number) {
  const removed = conditions.value[index]
  if (!removed) return
  void carryOn()
  save(conditions.value.filter((_, i) => i !== index))
  toast(`已移除「${conditionText(removed).name}」`, {
    action: {
      label: '復原',
      run: () => {
        if (!conditions.value.some((one) => isSame(one, removed)))
          save(conditions.value.toSpliced(index, 0, removed))
      },
    },
  })
}

// How long a download takes is said first; only then are the conditions handed to the query.
const venues = computed(() =>
  LISTING_VENUES.filter((venue) => props.market === 'all' || venue === props.market),
)
const agreedTo = (venue: ListingVenue) => ui.state.value.screenDays?.[venue] ?? 0
const need = computed(() => screenDaysOf(conditions.value.map(asCondition)))
const missing = { tse: useMissingMarketDays('tse'), otc: useMissingMarketDays('otc') }
const needsOf = (days: number) =>
  venues.value.map((venue) => ({
    venue,
    missing: missing[venue].value(days),
    agreed: agreedTo(venue),
  }))
const asking = computed(() => toAsk(need.value, needsOf(need.value)))
const offer = computed(() => {
  if (!asking.value) return null
  const longest = furthestBack(conditions.value)
  return offerText(asking.value, props.market, longest ? conditionText(longest).name : '')
})
const agree = () =>
  ui.set('screenDays', {
    ...ui.state.value.screenDays,
    // Never less than what was agreed to for another condition.
    ...Object.fromEntries(
      venues.value.map((venue) => [venue, Math.max(need.value, agreedTo(venue))]),
    ),
  })

/** Until agreed to, only those that would not have to ask by themselves: their counts stay. */
const judging = computed(() => {
  if (asking.value === undefined) return []
  if (asking.value === null) return conditions.value
  return conditions.value.filter((one) => {
    const days = screenDaysOf([asCondition(one)])
    return toAsk(days, needsOf(days)) === null
  })
})
const judged = computed(() => judging.value.map(asCondition))
const { result, filling, complete, behind, awaiting, failed, retry } = useScreen(
  () => props.market,
  judged,
)

// Our own download reports within moments; still nothing after that is another page's turn.
const silent = computed(
  () => filling.value.length > 0 && filling.value.every(({ progress }) => progress === null),
)
const silentFor = refDebounced(silent, 600)
const has = computed(() => judging.value.length > 0 && result.value.date !== null)
const enough = computed(() => has.value && result.value.days >= screenDaysOf(judged.value))
const download = computed(() =>
  downloadOf(need.value, filling.value, {
    enough: enough.value,
    waiting: silent.value && silentFor.value,
  }),
)
const online = useOnline()

const date = computed(() => (result.value.date ? shortDate(result.value.date) : null))
/** While days are missing, a stock not found may only be waiting for them. */
const settled = computed(
  // Not while weeks are being caught up on either: enough days, but up to a day long past.
  () => has.value && (complete.value || (enough.value && !download.value?.long)),
)
const alone = computed(() =>
  conditions.value.map((one) => {
    const at = judging.value.indexOf(one)
    const count = result.value.alone[at] ?? 0
    return at >= 0 && (settled.value || count > 0) ? count : null
  }),
)
const found = computed(() => result.value.rows.length)
const total = computed(() =>
  !offer.value && (settled.value || found.value > 0)
    ? `${found.value.toLocaleString('en-US')} 檔`
    : null,
)
const failures = computed(() =>
  failed.value.map(({ venue, error }) => ({
    venue,
    text: `${MARKETS[venue].label}的收盤沒有更新（${describeFailure(error)}）`,
  })),
)

/** Days are missing and none are coming. */
const halted = computed(() =>
  has.value && !settled.value && (!online.value || (!download.value && failures.value.length > 0))
    ? haltedText(
        { days: result.value.days, need: need.value, online: online.value },
        failed.value.map(({ error }) => describeFailure(error)),
      )
    : null,
)

const { nameOf, directory } = useKnownNames(() => found.value > 0)
const naming = computed(() => directory.isPlaceholderData.value && directory.isFetching.value)

const list = computed(() => JSON.stringify([props.market, conditions.value]))
const grown = shallowRef({ list: '', count: LIST_STEP })
const count = computed(() => (grown.value.list === list.value ? grown.value.count : LIST_STEP))
const rows = computed<QuoteRow[]>(() =>
  result.value.rows.slice(0, count.value).map(({ id, close, change: ratio, turnover }) => ({
    id,
    name: nameOf(id) ?? id.slice(id.indexOf(':') + 1),
    price: close,
    // From the reference price: on an ex-dividend day that is not the last close. Rounded, as the
    // ratio leaves float dust.
    change: ratio === null ? null : Number((close - close / (1 + ratio)).toFixed(2)),
    changeRatio: ratio,
    extra: turnover < 1e7 ? '<0.1' : formatYi(turnover),
    note: props.market === 'all' ? MARKETS[venueOf(id)].label : undefined,
  })),
)
const footer = computed(() => listFooter(rows.value.length, found.value))
const more = () => (grown.value = { list: list.value, count: rows.value.length + LIST_STEP })
// Every row is on hand, so the list goes on by itself; the button is for the keyboard.
useIntersectionObserver(useTemplateRef<HTMLElement>('end'), (entries) => {
  if (entries.some((entry) => entry.isIntersecting) && footer.value.state === 'load') more()
})

/** For screen readers: the state, not every day that comes in. */
const announcement = computed(() => {
  if (offer.value) return offer.value.title
  if (download.value?.long) return '正在下載收盤資料'
  return settled.value ? `${found.value} 檔符合` : ''
})
</script>

<template>
  <div ref="panel">
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>

    <template v-if="choosing">
      <div
        class="sticky top-0 z-[1] flex h-8 items-center gap-2 border-b bg-background px-3 text-xs"
      >
        <span class="min-w-0 flex-1 truncate text-muted-foreground">
          <template v-if="conditions.length === 0">選條件，全部成立的股票才會列出</template>
          <template v-else>
            已選 {{ conditions.length }} 個<template v-if="offer"> · 要先下載收盤資料</template
            ><template v-else-if="total">
              · {{ settled ? '' : '目前' }}符合
              <span class="font-medium text-foreground">{{ total }}</span></template
            >
          </template>
        </span>
        <Button v-if="conditions.length > 0" size="sm" @click="picking = false">看結果</Button>
      </div>
      <ScreenCatalogue :chosen="conditions" @toggle="toggle" />
      <p class="border-t px-3 py-2 text-2xs text-subtle-foreground">
        天數和倍數選好後還能改。用收盤後的資料判斷，符合條件只是現況，不代表之後會漲或跌。
      </p>
    </template>

    <template v-else>
      <ScreenConditions :conditions="conditions" :alone="alone" @change="change" @remove="remove" />
      <div
        class="flex h-9 items-center justify-between gap-2 pl-1"
        :class="conditions.length > 1 ? 'pr-10' : 'pr-3'"
      >
        <Button variant="ghost" size="sm" @click="picking = true">
          <Plus class="size-3.5" />加條件
        </Button>
        <p v-if="total" class="text-xs text-muted-foreground">
          {{ settled ? '' : '目前' }}{{ conditions.length > 1 ? '同時符合' : '符合' }}
          <span class="ml-1 text-base font-semibold text-foreground">{{ total }}</span>
        </p>
      </div>

      <div v-if="offer" class="border-t px-3 py-4">
        <p class="text-sm font-medium">{{ offer.title }}</p>
        <p class="mt-1 text-xs text-muted-foreground">{{ offer.detail }}</p>
        <Button class="mt-3" @click="agree">開始下載</Button>
      </div>
      <p
        v-else-if="!online && !has"
        class="border-t px-3 py-4 text-center text-xs text-muted-foreground"
      >
        目前沒有網路，連上後會開始下載收盤資料。
      </p>
      <template v-else>
        <component
          :is="online ? 'button' : 'p'"
          v-if="halted"
          :type="online ? 'button' : undefined"
          class="w-full border-t px-3 py-2.5 text-left text-xs font-medium"
          :class="online && 'transition-colors hover:bg-accent'"
          @click="online && retry()"
        >
          {{ halted }}{{ online ? ' · 重試' : '' }}
        </component>
        <div v-else-if="download" class="border-t px-3 py-2.5">
          <p class="text-xs" :class="download.long ? 'font-medium' : 'text-muted-foreground'">
            {{ download.text }}
          </p>
          <template v-if="download.long">
            <div
              class="mt-1.5 h-1 overflow-hidden rounded-sm bg-border"
              role="progressbar"
              aria-label="下載收盤資料"
              :aria-valuenow="download.saved"
              :aria-valuemax="download.need"
            >
              <div
                class="h-full bg-muted-foreground"
                :style="{ width: `${(download.saved / download.need) * 100}%` }"
              />
            </div>
            <p class="mt-1.5 text-2xs text-subtle-foreground">
              離開這一頁會暫停，已下載的會留著，回來再接著下載。{{
                rows.length > 0 ? '下面是目前算得出來的。' : ''
              }}
            </p>
          </template>
        </div>
        <button
          v-for="failure in settled ? failures : []"
          :key="failure.venue"
          type="button"
          :class="CHIPS_MORE"
          class="h-auto min-h-7 border-t px-3 py-1"
          @click="retry"
        >
          {{ failure.text }} · 重試
        </button>
        <p v-if="settled && behind && !online" class="px-3 pb-2 text-2xs text-foreground">
          目前沒有網路，先用 {{ date }} 的收盤
        </p>
        <div
          v-if="settled && (awaiting || result.unknown > 0)"
          class="space-y-0.5 px-3 pb-2 text-2xs text-subtle-foreground"
        >
          <p v-if="awaiting" class="flex items-center gap-1 text-foreground">
            <TriangleAlert class="size-3 shrink-0 text-warning" aria-hidden="true" />
            {{ shortDate(awaiting) }} 的收盤還沒公布，先用 {{ date }} 的
          </p>
          <p v-if="result.unknown > 0">
            另有 {{ result.unknown.toLocaleString('en-US') }} 檔成交天數不夠或當天沒有成交，無法判斷
          </p>
        </div>

        <template v-if="rows.length > 0">
          <RowsSkeleton v-if="naming" extra-label="成交值 億" :price-label="`${date} 收盤`" />
          <template v-else>
            <QuoteRows
              :rows="rows"
              :price-label="`${date} 收盤`"
              extra-label="成交值 億"
              @open="emit('open', $event)"
            />
            <div v-if="found > LIST_STEP" ref="end">
              <HistoryFooter
                :state="footer.state"
                :status="footer.status"
                :load-label="footer.loadLabel"
                @load="more"
              />
            </div>
          </template>
        </template>
        <div v-else-if="settled" class="border-t px-3 py-6 text-center">
          <p class="text-xs">{{ emptyText(result, names).title }}</p>
          <p class="mt-1 text-2xs text-balance text-muted-foreground">
            {{ emptyText(result, names).detail }}
          </p>
        </div>
        <ErrorState
          v-else-if="!has && !download && failures.length > 0"
          title="無法取得每日收盤"
          :detail="failures.map(({ text }) => text).join('、')"
          @retry="retry"
        />
        <RowsSkeleton v-else-if="!download && !halted" extra-label="成交值 億" price-label="收盤" />
      </template>
    </template>
  </div>
</template>
