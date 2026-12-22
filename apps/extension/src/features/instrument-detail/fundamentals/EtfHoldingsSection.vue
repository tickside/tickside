<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { computed, ref } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useEtfProfile } from '@/queries/company-history'
import Tooltip from '@/ui/tooltip/Tooltip'

import { shortDate } from '../chips/chips-format'
import ChipsState from '../chips/ChipsState.vue'
import { CHIPS_MORE } from '../chips/grid'
import PostCloseHeading from '../chips/PostCloseHeading.vue'
import { formatWeight, totalWeight, weightRows } from './etf-format'

/**
 * ETF 〔成分〕: the ten largest holdings, the industry weights and the asset mix, as the issuer
 * disclosed them (Yahoo's ETF card, data-sources §16). Each list has its own date and none is
 * today's: the top ten is disclosed about once a quarter, so the heading and the note say which
 * day it describes. A Taiwan holding opens its own page.
 */
const props = defineProps<{ instrumentId: InstrumentId }>()
const emit = defineEmits<{ open: [id: InstrumentId] }>()

const query = useEtfProfile(() => props.instrumentId)
const profile = computed(() => query.data.value ?? null)

const dated = (iso: string | null | undefined) =>
  iso ? { date: shortDate(iso), note: null, late: false } : null

const holdings = computed(() => weightRows(profile.value?.topHoldings.items ?? []))
const holdingsTotal = computed(() => totalWeight(profile.value?.topHoldings.items ?? []))
const holdingsDate = computed(() => profile.value?.topHoldings.date ?? null)
const opensAny = computed(() => holdings.value.some((h) => h.item.id !== null))

const INDUSTRIES_FIRST = 5
const allIndustries = ref(false)
const industries = computed(() => weightRows(profile.value?.industries.items ?? []))
const shownIndustries = computed(() =>
  allIndustries.value ? industries.value : industries.value.slice(0, INDUSTRIES_FIRST),
)

const allocation = computed(() => {
  const a = profile.value?.allocation
  if (!a) return []
  return [
    { label: '股票', value: a.stock },
    { label: '債券', value: a.bond },
    { label: '現金', value: a.cash },
    { label: '其他', value: a.other },
  ].map((part) => ({ ...part, text: part.value === null ? '—' : formatWeight(part.value) }))
})

/** A gold or futures ETF (00635U) has none of the three: one empty line, not three. */
const anything = computed(
  () => holdings.value.length > 0 || industries.value.length > 0 || allocation.value.length > 0,
)

const notToday = computed(() => {
  const date = holdingsDate.value
  return date
    ? `前十大持股是投信 ${shortDate(date)} 揭露的，不是今天的持股；約每季更新一次。`
    : '前十大持股是投信定期揭露的，不是今天的持股。'
})

const row =
  'grid grid-cols-[minmax(4rem,1fr)_minmax(2rem,5rem)_3.5rem_0.875rem] items-center gap-x-2'
</script>

<template>
  <div v-if="profile && anything">
    <section aria-labelledby="fund-etf-top">
      <PostCloseHeading
        id="fund-etf-top"
        title="前十大持股"
        :note="dated(holdingsDate)"
        cadence="約每季揭露"
      />
      <template v-if="holdings.length > 0">
        <div :class="[row, 'h-6 border-t px-3 text-2xs text-subtle-foreground']" aria-hidden="true">
          <span>名稱</span>
          <span />
          <span class="text-right">比重</span>
          <span />
        </div>
        <ul class="divide-y border-y text-xs">
          <li v-for="h in holdings" :key="h.item.code">
            <Tooltip
              :text="
                h.item.id
                  ? `打開${h.item.name}（${h.item.code}）`
                  : `${h.item.name}（${h.item.code}）`
              "
            >
              <component
                :is="h.item.id ? 'button' : 'div'"
                :type="h.item.id ? 'button' : undefined"
                :class="[
                  row,
                  'h-7 w-full px-3 text-left',
                  h.item.id &&
                    'transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]',
                ]"
                @click="h.item.id && emit('open', h.item.id)"
              >
                <span class="flex min-w-0 items-baseline gap-1.5">
                  <span class="truncate">{{ h.item.name }}</span>
                  <span v-if="h.item.id" class="shrink-0 text-2xs text-subtle-foreground">{{
                    h.item.code
                  }}</span>
                </span>
                <span class="flex h-3 overflow-hidden rounded-xs bg-border" aria-hidden="true">
                  <span class="h-full bg-border-strong" :style="{ width: h.width }" />
                </span>
                <span class="text-right">{{ h.weight }}</span>
                <ChevronRight
                  v-if="h.item.id"
                  class="size-3.5 text-subtle-foreground"
                  aria-hidden="true"
                />
                <span v-else />
              </component>
            </Tooltip>
          </li>
          <li :class="[row, 'h-6 px-3']">
            <span class="font-medium">前十大合計</span>
            <span />
            <span class="text-right">{{ formatWeight(holdingsTotal) }}</span>
            <span />
          </li>
        </ul>
        <p class="px-3 pt-2 pb-3 text-2xs text-subtle-foreground">
          {{ notToday }}<template v-if="opensAny">點台股那一列打開它的頁面。</template>
        </p>
      </template>
      <p v-else class="px-3 pb-3 text-xs text-muted-foreground">Yahoo 沒有這檔的前十大持股</p>
    </section>

    <section
      v-if="industries.length > 0"
      aria-labelledby="fund-etf-industries"
      class="mt-3 border-t"
    >
      <PostCloseHeading
        id="fund-etf-industries"
        title="產業權重"
        :note="dated(profile.industries.date)"
      />
      <ul class="divide-y border-y text-xs">
        <li v-for="i in shownIndustries" :key="i.item.name" :class="[row, 'h-6 px-3']">
          <Tooltip :text="i.item.name">
            <span class="truncate">{{ i.item.name }}</span>
          </Tooltip>
          <span class="flex h-3 overflow-hidden rounded-xs bg-border" aria-hidden="true">
            <span class="h-full bg-border-strong" :style="{ width: i.width }" />
          </span>
          <span class="text-right">{{ i.weight }}</span>
          <span />
        </li>
      </ul>
      <button
        v-if="industries.length > INDUSTRIES_FIRST"
        type="button"
        :class="CHIPS_MORE"
        :aria-expanded="allIndustries"
        @click="allIndustries = !allIndustries"
      >
        {{
          allIndustries ? `只看前 ${INDUSTRIES_FIRST} 個` : `顯示全部 ${industries.length} 個產業`
        }}
      </button>
    </section>

    <section
      v-if="allocation.length > 0"
      aria-labelledby="fund-etf-allocation"
      class="mt-3 border-t"
    >
      <PostCloseHeading
        id="fund-etf-allocation"
        title="資產配置"
        :note="dated(profile.allocation?.date)"
      />
      <div class="@container px-3">
        <dl
          class="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs @[30rem]:grid-cols-4 @[30rem]:gap-x-4"
        >
          <div v-for="part in allocation" :key="part.label" class="flex justify-between gap-2">
            <dt class="text-muted-foreground">{{ part.label }}</dt>
            <dd>{{ part.text }}</dd>
          </div>
        </dl>
      </div>
    </section>
    <p
      v-if="industries.length > 0 || allocation.length > 0"
      class="px-3 pt-2 pb-3 text-2xs text-subtle-foreground"
    >
      {{
        industries.length > 0 && allocation.length > 0
          ? '產業權重與資產配置'
          : industries.length > 0
            ? '產業權重'
            : '資產配置'
      }}約每週更新。來自 Yahoo 股市。
    </p>
  </div>
  <ChipsState
    v-else
    :pending="query.isPending.value"
    :error="query.error.value"
    error-title="無法取得持股"
    empty="Yahoo 沒有這檔的持股、產業與資產配置資料"
    :rows="6"
    @retry="query.refetch()"
  />
</template>
