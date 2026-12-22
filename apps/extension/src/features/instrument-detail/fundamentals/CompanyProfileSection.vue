<script setup lang="ts">
import { ExternalLink } from '@lucide/vue'
import { useResizeObserver } from '@vueuse/core'
import { computed, ref, useTemplateRef } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useCompanyProfile } from '@/queries/company-profile'
import { formatCompact } from '@/ui/format'
import Tooltip from '@/ui/tooltip/Tooltip'

import { formatRatio } from '../chips/chips-format'
import ChipsState from '../chips/ChipsState.vue'
import { CHIPS_MORE, CHIPS_SUBHEADING } from '../chips/grid'
import { dayLabel } from '../stamps'
import {
  businessParagraphs,
  companyText,
  fullDate,
  hasCompanyFacts,
  websiteHref,
} from './etf-format'

/**
 * 基本〔公司〕's 公司資料 (Yahoo `fundamental`, data-sources §13.1): who runs it, when it was
 * founded and listed, its capital and shares, the directors' holding, and what it does. The
 * business text is cut to three lines and the contact details folded away; one row opens both.
 * The same request gives the quote figures their share count (市值、週轉率).
 */
const props = defineProps<{ instrumentId: InstrumentId }>()

const query = useCompanyProfile(() => props.instrumentId)
const profile = computed(() => query.data.value ?? null)
/** Facts to show; a preferred share, warrant or ETN has none and gets the empty line instead. */
const shown = computed(() =>
  profile.value && hasCompanyFacts(profile.value) ? profile.value : null,
)
const open = ref(false)

const facts = computed(() => {
  const p = shown.value
  if (!p) return []
  return [
    { label: '董事長', value: companyText(p.chairman) ?? '—' },
    { label: '總經理', value: companyText(p.president) ?? '—' },
    { label: '發言人', value: companyText(p.spokesperson) ?? '—' },
    { label: '成立', value: fullDate(p.founded) },
    // Yahoo's date is the first listing, 上市 or 上櫃 (a company may have moved since).
    { label: '掛牌', value: fullDate(p.listed), hint: '第一次上市或上櫃的日期' },
    {
      label: '資本額',
      value: p.capital === null ? '—' : `${formatCompact(p.capital)}元`,
      hint: '實收資本額',
    },
    {
      label: '已發行',
      value: p.shares === null ? '—' : `${formatCompact(p.shares)}股`,
      hint:
        p.shares === null
          ? undefined
          : `已發行股數 ${p.shares.toLocaleString('zh-TW')} 股；報價的市值與週轉率用這個數字`,
    },
    {
      label: '董監持股',
      value: formatRatio(p.directorsHolding),
      hint: '董事與監察人合計的持股比例',
    },
  ]
})

const paragraphs = computed(() => businessParagraphs(companyText(profile.value?.business)))
const website = computed(() => websiteHref(companyText(profile.value?.website)))

const contacts = computed(() => {
  const p = profile.value
  if (!p) return []
  return [
    { label: '英文名', value: p.nameEn },
    { label: '電話', value: p.phone },
    { label: '地址', value: p.address },
    { label: '會計師', value: p.auditor },
    { label: '股務代理', value: p.transferAgent },
  ]
    .map((row) => ({ ...row, value: companyText(row.value) }))
    .filter((row): row is { label: string; value: string } => row.value !== null)
})

// The expand row only when it opens something: contacts, or a business text cut at three lines.
const business = useTemplateRef<HTMLElement>('business')
const clamped = ref(false)
useResizeObserver(business, () => {
  const el = business.value
  if (el && !open.value) clamped.value = el.scrollHeight > el.clientHeight + 1
})
const hasContacts = computed(() => contacts.value.length > 0 || website.value !== null)
const moreLabel = computed(() => {
  if (!hasContacts.value) return '顯示主要業務全文'
  return clamped.value ? '顯示全部：主要業務全文、網址與聯絡資料' : '顯示網址與聯絡資料'
})

const updated = computed(() => {
  const time = shown.value?.updated
  return time ? `${dayLabel(time)} 更新` : null
})
</script>

<template>
  <section aria-labelledby="fund-company-profile">
    <h2
      id="fund-company-profile"
      class="flex h-8 items-center justify-between gap-2 px-3 text-2xs font-medium text-muted-foreground"
    >
      <span class="shrink-0">公司資料</span>
      <span v-if="updated" class="truncate font-normal text-subtle-foreground">{{ updated }}</span>
    </h2>
    <template v-if="shown">
      <div class="@container px-3">
        <dl
          class="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs @[30rem]:grid-cols-4 @[30rem]:gap-x-4"
        >
          <Tooltip v-for="fact in facts" :key="fact.label" :text="fact.hint">
            <div class="flex justify-between gap-2">
              <dt class="shrink-0 text-muted-foreground">{{ fact.label }}</dt>
              <dd class="truncate">{{ fact.value }}</dd>
            </div>
          </Tooltip>
        </dl>
      </div>
      <template v-if="paragraphs.length > 0">
        <h3 :class="[CHIPS_SUBHEADING, 'mt-1']">主要業務</h3>
        <div ref="business" class="px-3 text-xs" :class="!open && 'line-clamp-3'">
          <p v-for="(text, i) in paragraphs" :key="i">{{ text }}</p>
        </div>
      </template>
      <dl v-if="open && (contacts.length > 0 || website)" class="mt-2 space-y-1 px-3 text-xs">
        <div v-if="website" class="flex gap-3">
          <dt class="w-14 shrink-0 text-muted-foreground">網址</dt>
          <dd class="min-w-0">
            <a
              :href="website"
              target="_blank"
              rel="noreferrer"
              class="inline-flex max-w-full items-center gap-1 hover:underline"
              ><span class="truncate">{{ shown.website }}</span
              ><ExternalLink class="size-3 shrink-0 text-subtle-foreground" aria-hidden="true"
            /></a>
          </dd>
        </div>
        <div v-for="row in contacts" :key="row.label" class="flex gap-3">
          <dt class="w-14 shrink-0 text-muted-foreground">{{ row.label }}</dt>
          <dd class="min-w-0">{{ row.value }}</dd>
        </div>
      </dl>
      <button
        v-if="hasContacts || clamped"
        type="button"
        :class="[CHIPS_MORE, 'mt-1']"
        :aria-expanded="open"
        @click="open = !open"
      >
        {{ open ? '收合' : moreLabel }}
      </button>
      <div v-else class="h-3" />
    </template>
    <ChipsState
      v-else
      :pending="query.isPending.value"
      :error="query.error.value"
      error-title="無法取得公司資料"
      empty="Yahoo 沒有這檔的公司資料"
      :rows="4"
      @retry="query.refetch()"
    />
  </section>
</template>
