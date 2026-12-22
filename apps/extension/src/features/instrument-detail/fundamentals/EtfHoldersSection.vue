<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { computed, ref } from 'vue'

import { parseInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import { useEtfHolders } from '@/queries/company-history'
import Tooltip from '@/ui/tooltip/Tooltip'

import ChipsState from '../chips/ChipsState.vue'
import { CHIPS_MORE } from '../chips/grid'
import PostCloseHeading from '../chips/PostCloseHeading.vue'
import { formatWeight, formatYiColumn, holdersDate } from './etf-format'

/**
 * 基本〔公司〕's 持有這檔的 ETF (Yahoo `relatedETFs`, data-sources §16): every ETF holding the
 * stock, by the stock's weight in it, with the ETF's size. Month-end data, so the heading carries
 * its date. Five first; 2330 is in 70. Each row opens the ETF.
 */
const props = defineProps<{ instrumentId: InstrumentId }>()
const emit = defineEmits<{ open: [id: InstrumentId] }>()

const query = useEtfHolders(() => props.instrumentId)
const holders = computed(() => query.data.value ?? [])
const date = computed(() => holdersDate(holders.value))

const FIRST = 5
const all = ref(false)
const shown = computed(() => (all.value ? holders.value : holders.value.slice(0, FIRST)))

const WEIGHT_HINT = '這檔股票占那檔 ETF 的比重'
const SIZE_HINT = 'ETF 的規模（基金資產），單位億元'
const row = 'grid grid-cols-[minmax(0,1fr)_3.5rem_4rem_0.875rem] items-center gap-x-2 px-3'
</script>

<template>
  <section aria-labelledby="fund-etf-holders">
    <PostCloseHeading
      id="fund-etf-holders"
      title="持有這檔的 ETF"
      :note="date ? { date, note: null, late: false } : null"
      :cadence="holders.length > 0 ? `共 ${holders.length} 檔` : undefined"
    />
    <template v-if="holders.length > 0">
      <div :class="[row, 'h-6 border-t text-2xs text-subtle-foreground']" aria-hidden="true">
        <span>ETF</span>
        <Tooltip :text="WEIGHT_HINT">
          <span class="text-right">比重</span>
        </Tooltip>
        <Tooltip :text="SIZE_HINT">
          <span class="text-right">規模 億元</span>
        </Tooltip>
        <span />
      </div>
      <ul class="divide-y border-y text-xs">
        <li v-for="h in shown" :key="h.etf">
          <Tooltip :text="`打開 ${h.name}；${formatWeight(h.weight)} 是這檔在它裡面的比重`">
            <button
              type="button"
              :class="[
                row,
                'h-7 w-full text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]',
              ]"
              @click="emit('open', h.etf)"
            >
              <span class="flex min-w-0 items-baseline gap-1.5">
                <span class="truncate">{{ h.name }}</span>
                <span class="shrink-0 text-2xs text-subtle-foreground">{{
                  parseInstrumentId(h.etf).code
                }}</span>
              </span>
              <span class="text-right"
                ><span class="sr-only">比重</span>{{ formatWeight(h.weight) }}</span
              >
              <span class="text-right"
                ><span class="sr-only">規模</span>{{ formatYiColumn(h.totalAssets) }}</span
              >
              <ChevronRight class="size-3.5 text-subtle-foreground" aria-hidden="true" />
            </button>
          </Tooltip>
        </li>
      </ul>
      <button
        v-if="holders.length > FIRST"
        type="button"
        :class="CHIPS_MORE"
        :aria-expanded="all"
        @click="all = !all"
      >
        {{ all ? `只看前 ${FIRST} 檔` : `顯示全部 ${holders.length} 檔` }}
      </button>
      <p class="px-3 pt-2 pb-3 text-2xs text-subtle-foreground">
        比重是這檔股票占各 ETF 的權重，依比重排序；Yahoo 約每月底更新，不是今天的持股。來自 Yahoo
        股市。
      </p>
    </template>
    <ChipsState
      v-else
      :pending="query.isPending.value"
      :error="query.error.value"
      error-title="無法取得持有的 ETF"
      empty="Yahoo 沒有列出持有這檔的 ETF"
      :rows="3"
      @retry="query.refetch()"
    />
  </section>
</template>
