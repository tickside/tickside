<script setup lang="ts">
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useEtfProfile } from '@/queries/company-history'
import { formatCompact } from '@/ui/format'
import Tooltip from '@/ui/tooltip/Tooltip'

import { formatSignedRatio, shortDate } from '../chips/chips-format'
import ChipsState from '../chips/ChipsState.vue'
import { CHIPS_GRID } from '../chips/grid'
import PostCloseHeading from '../chips/PostCloseHeading.vue'
import { distributionLabel, fullDate, fundLineage, returnRows } from './etf-format'

/**
 * ETF 〔概況〕 under the live 淨值: what the fund is (its name, what it tracks, who runs it, size,
 * fee, payout) and its returns to the previous trading day, by market price and by NAV. From
 * Yahoo's ETF card (data-sources §16); the same request feeds 〔成分〕.
 */
const props = defineProps<{ instrumentId: InstrumentId }>()

const query = useEtfProfile(() => props.instrumentId)
const profile = computed(() => query.data.value ?? null)

/** One line under the fund's name: the kind, what it tracks (or is measured against), the issuer. */
const lineage = computed(() => (profile.value ? fundLineage(profile.value) : []))
const lineageHint = computed(() => {
  const p = profile.value
  if (!p) return undefined
  const active = p.category?.includes('主動') ?? false
  return [
    active && p.benchmark
      ? `主動型 ETF 不追蹤指數；${p.benchmark}是公開說明書寫的績效比較指標`
      : null,
    p.issuer,
  ]
    .filter(Boolean)
    .join('。')
})

const facts = computed(() => {
  const p = profile.value
  if (!p) return []
  const premium = p.premiumDiscount
  const word = !premium || premium.ratio === 0 ? '' : premium.ratio > 0 ? '溢價' : '折價'
  return [
    {
      label: '規模',
      value: p.totalAssets === null ? '—' : `${formatCompact(p.totalAssets)}元`,
      note: '',
      hint: `基金的資產規模${p.totalAssetsDate ? `（${shortDate(p.totalAssetsDate)}）` : ''}`,
    },
    {
      label: '經理費',
      value: p.managementFee === null ? '—' : `${(p.managementFee * 100).toFixed(2)}%`,
      note: '',
      hint: '每年的經理費率，從基金資產中扣除，已反映在淨值裡；不含保管費等其他費用',
    },
    {
      label: '配息',
      value: distributionLabel(p.distribution),
      note: '',
      hint: p.distribution
        ? '配息頻率。每次的金額在「配息」'
        : 'Yahoo 沒有列出配息頻率（不配息的 ETF 是這樣）；配息紀錄在「配息」',
    },
    { label: '成立', value: fullDate(p.inception), note: '', hint: '基金成立日' },
    ...(premium
      ? [
          {
            // The day in the label: 「前日」 reads wrong on a weekend or after the close.
            label: premium.date ? `${shortDate(premium.date)} 折溢價` : '前日折溢價',
            value: formatSignedRatio(premium.ratio),
            note: word,
            hint: `${premium.date ? `${shortDate(premium.date)} ` : '前一個交易日'}收盤價對淨值的折溢價。正數是溢價（市價高於淨值），負數是折價；即時的在上方「淨值」`,
          },
        ]
      : []),
  ]
})

/** The card's figures (size, fee, payout) are Yahoo's of the day it names for the size. */
const sizeAsOf = computed(() => {
  const date = profile.value?.totalAssetsDate
  return date ? { date: shortDate(date), note: null, late: false } : null
})

const returns = computed(() => (profile.value ? returnRows(profile.value.returns.periods) : []))
const returnsAsOf = computed(() => {
  const asOf = profile.value?.returns.asOf
  return asOf ? { date: shortDate(asOf), note: null, late: false } : null
})
const anyAnnualized = computed(() => returns.value.some((row) => row.annualized))

const PRICE_HINT = '市價的總報酬：含配息再投入，已調整分割（Yahoo）'
const NAV_HINT = '淨值的報酬。和市價報酬的差距來自折溢價的變化'
</script>

<template>
  <div>
    <section aria-labelledby="fund-etf-profile">
      <PostCloseHeading id="fund-etf-profile" title="基金資料" :note="sizeAsOf" />
      <div v-if="profile" class="px-3 pb-3">
        <p v-if="profile.fundName" class="text-xs">{{ profile.fundName }}</p>
        <Tooltip v-if="lineage.length > 0" :text="lineageHint">
          <p class="mt-0.5 text-2xs text-muted-foreground">
            {{ lineage.join(' · ') }}
          </p>
        </Tooltip>
        <dl
          class="mt-2 grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs @[30rem]:grid-cols-4 @[30rem]:gap-x-4"
        >
          <Tooltip v-for="fact in facts" :key="fact.label" :text="fact.hint">
            <div class="flex justify-between gap-2">
              <dt class="shrink-0 text-muted-foreground">{{ fact.label }}</dt>
              <dd class="whitespace-nowrap">
                {{ fact.value }}
                <span
                  v-if="fact.note"
                  class="hidden text-2xs text-subtle-foreground @[22rem]:inline"
                  >{{ fact.note }}</span
                >
              </dd>
            </div>
          </Tooltip>
        </dl>
      </div>
      <ChipsState
        v-else
        :pending="query.isPending.value"
        :error="query.error.value"
        error-title="無法取得基金資料"
        empty="Yahoo 沒有這檔的基金資料"
        :rows="3"
        @retry="query.refetch()"
      />
    </section>

    <section v-if="returns.length > 0" aria-labelledby="fund-etf-returns" class="mt-3 border-t">
      <PostCloseHeading id="fund-etf-returns" title="報酬" :note="returnsAsOf" />
      <div :class="[CHIPS_GRID, 'h-6 text-2xs text-subtle-foreground']" role="presentation">
        <span class="col-span-3">期間</span>
        <Tooltip :text="PRICE_HINT">
          <span class="text-right">市價</span>
        </Tooltip>
        <Tooltip :text="NAV_HINT">
          <span class="text-right">淨值</span>
        </Tooltip>
      </div>
      <ul class="text-xs">
        <li v-for="row in returns" :key="row.key" :class="[CHIPS_GRID, 'h-6']">
          <span class="col-span-3 truncate text-muted-foreground"
            >{{ row.label
            }}<span v-if="row.annualized" class="ml-1 text-2xs text-subtle-foreground"
              >年化</span
            ></span
          >
          <span class="text-right" :class="row.price.tone"
            ><span class="sr-only">市價</span>{{ row.price.text }}</span
          >
          <span class="text-right" :class="row.nav.tone"
            ><span class="sr-only">淨值</span>{{ row.nav.text }}</span
          >
        </li>
      </ul>
      <p class="px-3 pt-2 pb-3 text-2xs text-subtle-foreground">
        市價報酬含配息、已調整分割；淨值報酬是淨值的變化，兩者的差距來自折溢價。<template
          v-if="anyAnnualized"
          >兩年以上是每年的平均（年化），依數字推算，Yahoo 沒有標明。</template
        >來自 Yahoo 股市。
      </p>
    </section>
  </div>
</template>
