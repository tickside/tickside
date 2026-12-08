<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { computed, ref, watch } from 'vue'

import type { ShareholderDistribution } from '@tickside/core/domain/chips'
import { parseInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import { markRequested, wasRequested } from '@/platform/user-data/tdcc-weeks-storage'
import {
  DISTRIBUTION_FIRST,
  DISTRIBUTION_MORE,
  SECONDS_PER_WEEK,
  useDistributionHistory,
  useMajorHolderHistory,
  useTdccAccess,
  type DistributionRow,
} from '@/queries/holder-history'
import { describeFailure } from '@/queries/errors'
import { Button } from '@/ui/button'
import { cn } from '@/ui/cn'
import ErrorState from '@/ui/loading/ErrorState.vue'
import Skeleton from '@/ui/loading/Skeleton.vue'

import {
  bracketLabel,
  formatCount,
  formatPointChange,
  formatRatio,
  formatRemaining,
  shortDate,
  slashDate,
} from './chips-format'
import { CHIPS_GRID as grid, CHIPS_MORE } from './grid'
import HistoryFooter from './HistoryFooter.vue'
import PostCloseHeading from './PostCloseHeading.vue'

/**
 * TDCC's full 15 levels week by week, from its query form (ADR 0014: an optional permission).
 * Nothing is sent until the user asks for this code: first the section says what will be asked
 * of TDCC and why the browser will ask for access, then the weeks arrive one every three seconds.
 * A code asked for before loads its first page again on its own (stored weeks cost nothing; only
 * the weeks since are asked). Each row opens the week's 15 levels with the change on the week
 * before.
 */
const props = defineProps<{ instrumentId: InstrumentId }>()
const code = computed(() => parseInstrumentId(props.instrumentId).code)

const access = useTdccAccess()
/** The user asked for this code's history, now or on an earlier visit (weeks are stored). */
const requested = ref(false)
const declined = ref(false)
const count = ref(DISTRIBUTION_FIRST)
// Progress counts the weeks asked for by the last 「載入更早」 (all of them on the first page).
const batchStart = ref(0)
const open = ref<string | null>(null)
watch(
  code,
  async (c) => {
    requested.value = false
    declined.value = false
    count.value = DISTRIBUTION_FIRST
    batchStart.value = 0
    open.value = null
    if ((await wasRequested(c)) && c === code.value) requested.value = true
  },
  { immediate: true },
)

const enabled = computed(() => requested.value && access.granted.value)
const { history, retry, refetchList, retryEnd } = useDistributionHistory({
  id: () => props.instrumentId,
  count,
  enabled,
})
const rows = computed(() => history.value.rows)

// Whether Yahoo has major holders here: an ETF's weeks before TDCC's range have no source at all.
const major = useMajorHolderHistory(() => props.instrumentId, 0)
const hasMajor = computed(() => major.history.value.metrics.includes('majorRatio'))

/** No await before `access.request()`: the browser needs this click's gesture. */
async function start() {
  declined.value = false
  const c = code.value
  // Not awaited: Chrome's prompt takes the popup's focus and closes it, so the request is kept
  // before the prompt opens, and the next visit loads without another click.
  void markRequested(c, true)
  if (!access.granted.value) {
    const granted = await access.request()
    if (!granted) {
      void markRequested(c, false)
      declined.value = true
      return
    }
  }
  requested.value = true
}

const progress = computed(() => {
  const batch = rows.value.slice(batchStart.value)
  return { done: batch.filter((r) => r.state !== 'pending').length, total: batch.length }
})
const why = '集保要一週一週查'
const loadingText = computed(() => {
  const { done, total } = progress.value
  return `載入中 ${done}／${total}，${formatRemaining((total - done) * SECONDS_PER_WEEK)}（${why}）`
})
/** Past TDCC's list an empty week is tried Friday back to Monday before the end is taken. */
const checkingText = '集保沒有這週的資料，正在確認是不是已經到最早的一週，約 35 秒'

const footer = computed(() => {
  const h = history.value
  if (h.checkingEnd) return { state: 'loading' as const, status: checkingText }
  if (h.pending > 0) return { state: 'loading' as const, status: loadingText.value }
  if (h.atStart) {
    const reach = h.start ? `集保最早只到 ${slashDate(h.start)}` : '集保沒有更早的資料'
    return {
      state: 'start' as const,
      status: hasMajor.value ? `${reach}，更早只看得到上方的千張大戶` : `${reach}，更早的查不到`,
    }
  }
  return { state: 'load' as const, status: '' }
})
const loadMore = () => {
  batchStart.value = rows.value.length
  count.value += DISTRIBUTION_MORE
}

const toggle = (row: DistributionRow) => {
  if (row.state === 'ready') open.value = open.value === row.monday ? null : row.monday
}

const SUMMARY = [
  { key: 'over1000Lots', label: '千張以上' },
  { key: 'over400Lots', label: '400張以上' },
  { key: 'upTo10Lots', label: '10張以下' },
] as const
/**
 * 千張以上 is the major holders' figure the section above already charts week by week, further
 * back: shown here only where Yahoo has none (an ETF). Until Yahoo answers, a stock is assumed.
 */
const summary = computed(() =>
  major.history.value.weeks.length > 0 && !hasMajor.value ? SUMMARY : SUMMARY.slice(1),
)
/** The label column spans the number columns the summary leaves empty. */
const labelSpan = computed(() => `span ${4 - summary.value.length}`)
const figureSpan = computed(() => `span ${summary.value.length + 1}`)

const yearOf = (iso: string) => iso.slice(0, 4)
const currentYear = computed(() => yearOf(rows.value[0]?.date ?? ''))
/** The year heading before a row: the first row of each year after the newest. */
const yearBreak = (i: number) => {
  const year = yearOf(rows.value[i]!.date)
  const before = i === 0 ? currentYear.value : yearOf(rows.value[i - 1]!.date)
  return year !== before ? year : null
}

const levelsOf = (d: ShareholderDistribution, previous: ShareholderDistribution | null) =>
  d.levels
    .toSorted((a, b) => b.level - a.level)
    .map((l) => {
      const before = previous?.levels.find((p) => p.level === l.level)
      return { ...l, change: before ? l.ratio - before.ratio : null }
    })

const newest = computed(() => rows.value.find((r) => r.state === 'ready') ?? null)
</script>

<template>
  <section aria-labelledby="chips-distribution-history">
    <PostCloseHeading
      id="chips-distribution-history"
      title="完整分級歷史"
      :note="newest ? { date: shortDate(newest.date), note: null, late: false } : null"
      :cadence="newest ? '每週更新' : undefined"
    />

    <!-- Asked for nothing yet, or the permission is missing: say what happens before it does. -->
    <div v-if="access.known.value && !enabled" class="px-3">
      <p class="text-xs text-muted-foreground">
        <template v-if="requested">
          這檔之前載入過完整分級，但連到 www.tdcc.com.tw
          的授權已經取消。重新允許後繼續；查過的週還在這台電腦。
        </template>
        <template v-else>
          15 個持股級距（例如 400 張以上、10
          張以下）每週的人數與比例，要向集保結算所的查詢頁一週一週查，可以回溯約三年。
        </template>
      </p>
      <p v-if="!access.granted.value" class="pt-1.5 text-xs text-muted-foreground">
        這需要你允許 tickside 連到 www.tdcc.com.tw。Chrome 的視窗會寫「讀取以及變更你在
        www.tdcc.com.tw 的資料」；tickside 只用它查這檔的股權分散表。
      </p>
      <Button variant="outline" size="sm" class="mt-2" @click="start">
        {{
          access.granted.value
            ? `載入近 ${DISTRIBUTION_FIRST} 週`
            : requested
              ? '重新允許並繼續'
              : `允許並載入近 ${DISTRIBUTION_FIRST} 週`
        }}
      </Button>
      <p class="pt-2 text-2xs text-subtle-foreground" aria-live="polite">
        <template v-if="declined">沒有取得授權，所以沒有向集保查詢。想看時再按一次。</template>
        <template v-else>
          {{ DISTRIBUTION_FIRST }} 週{{
            formatRemaining(DISTRIBUTION_FIRST * SECONDS_PER_WEEK)
          }}（{{ why }}）。<template v-if="!access.granted.value"
            >不授權也能看上方的最新一週與大戶歷史。</template
          >
        </template>
      </p>
    </div>

    <template v-else-if="enabled">
      <ErrorState
        v-if="history.listError && !history.accessLost"
        title="無法連到集保查詢頁"
        :detail="describeFailure(history.listError)"
        @retry="refetchList()"
      />
      <template v-else-if="rows.length > 0">
        <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
          <span :style="{ gridColumn: labelSpan }">週</span>
          <span v-for="s in summary" :key="s.key" class="text-right">{{ s.label }}</span>
          <span class="text-right">股東人數</span>
        </div>
        <template v-for="(row, i) in rows" :key="row.monday">
          <div
            v-if="yearBreak(i)"
            class="flex h-6 items-end px-3 pb-0.5 text-2xs font-medium text-subtle-foreground"
          >
            {{ yearBreak(i) }}
          </div>
          <button
            v-if="row.state === 'ready' && row.concentration"
            type="button"
            :class="
              cn(
                grid,
                'h-6 w-full text-left text-xs transition-colors hover:bg-accent',
                open === row.monday && 'bg-accent',
              )
            "
            :aria-expanded="open === row.monday"
            @click="toggle(row)"
          >
            <span
              class="flex min-w-0 items-center gap-0.5 text-muted-foreground"
              :style="{ gridColumn: labelSpan }"
            >
              <ChevronRight
                class="-ml-1 size-3 shrink-0 text-subtle-foreground transition-transform motion-reduce:transition-none"
                :class="open === row.monday && 'rotate-90'"
                aria-hidden="true"
              />
              <span class="truncate">{{ shortDate(row.date) }}</span>
            </span>
            <span v-for="s in summary" :key="s.key" class="text-right">
              {{ formatRatio(row.concentration[s.key].ratio) }}
            </span>
            <span class="text-right">{{ formatCount(row.concentration.totalHolders) }}</span>
          </button>
          <div v-else :class="grid" class="h-6 text-xs">
            <span
              class="truncate pl-2.5 text-muted-foreground"
              :style="{ gridColumn: labelSpan }"
              >{{ shortDate(row.date) }}</span
            >
            <template v-if="row.state === 'pending'">
              <Skeleton v-for="n in summary.length + 1" :key="n" class="ml-auto h-3 w-9" />
            </template>
            <span
              v-else-if="row.state === 'empty'"
              class="text-right text-2xs text-subtle-foreground"
              :style="{ gridColumn: figureSpan }"
            >
              集保查無這週的資料
            </span>
            <button
              v-else
              type="button"
              class="justify-self-end text-2xs text-subtle-foreground transition-colors hover:text-foreground"
              :style="{ gridColumn: figureSpan }"
              @click="retry(row.monday)"
            >
              無法取得 · 重試
            </button>
          </div>
          <div v-if="open === row.monday && row.distribution" class="bg-accent/50 pb-1">
            <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
              <span class="col-span-2 pl-2.5">持股</span>
              <span class="text-right">人數</span>
              <span class="text-right">占集保</span>
              <span class="text-right">較上週</span>
            </div>
            <div
              v-for="level in levelsOf(row.distribution, row.previous)"
              :key="level.level"
              :class="grid"
              class="h-6 text-xs"
            >
              <span class="col-span-2 pl-2.5 text-muted-foreground">{{
                bracketLabel(level.level)
              }}</span>
              <span class="text-right">{{ formatCount(level.holders) }}</span>
              <span class="text-right">{{ formatRatio(level.ratio) }}</span>
              <span class="text-right" :class="level.change === null && 'text-subtle-foreground'">{{
                formatPointChange(level.change)
              }}</span>
            </div>
            <div :class="grid" class="h-6 border-t text-xs">
              <span class="col-span-2 pl-2.5 font-medium">合計</span>
              <span class="text-right">{{ formatCount(row.distribution.totalHolders) }}</span>
            </div>
            <p v-if="!row.previous" class="px-3 pt-1 pl-5.5 text-2xs text-subtle-foreground">
              前一週還沒載入或集保查無，所以沒有較上週。
            </p>
          </div>
        </template>
        <button
          v-if="history.endError"
          type="button"
          :class="CHIPS_MORE"
          class="w-full"
          @click="retryEnd()"
        >
          無法確認是否已到集保的起點 · 重試
        </button>
        <HistoryFooter
          v-else
          :state="footer.state"
          :status="footer.status"
          :load-label="`載入更早 ${DISTRIBUTION_MORE} 週`"
          @load="loadMore"
        />
        <p class="px-3 pt-2 text-2xs text-subtle-foreground">
          占集保是占集保庫存的比例，較上週是百分點；點一週看 15
          個級距。查過的週存在這台電腦，下次直接顯示。
        </p>
      </template>
      <template v-else>
        <div class="space-y-2.5 px-3 py-1" aria-label="載入中">
          <div v-for="n in 3" :key="n" class="flex justify-between gap-3">
            <Skeleton class="h-3 w-10" />
            <Skeleton class="h-3 w-40" />
          </div>
        </div>
        <p class="px-3 pt-2 text-2xs text-subtle-foreground" aria-live="polite">
          正在連到集保查詢頁
        </p>
      </template>
    </template>
  </section>
</template>
