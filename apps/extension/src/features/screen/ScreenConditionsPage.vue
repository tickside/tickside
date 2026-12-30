<script setup lang="ts">
import { ChevronRight, Plus, X } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from 'vue'

import { Button } from '@/ui/button'
import { usePageMemory, usePageState } from '@/ui/page/page-memory'
import PageHeader from '@/ui/page/PageHeader.vue'
import SelectField from '@/ui/select/SelectField.vue'
import { toast } from '@/ui/toast/toast'
import Tooltip from '@/ui/tooltip/Tooltip'

import { takeAdjusting } from './catalogue-visit'
import { placeOf, putBack, withoutRepeats } from './condition-list'
import ConditionBar from './ConditionBar.vue'
import ConditionItem from './ConditionItem.vue'
import { shortIndustry } from './industries'
import { MARKET_OPTIONS, marketText } from './screen-choice'
import { conditionText, type ScreenCondition } from './screen-conditions'
import { useScreening } from './use-screening'

/**
 * What 選股 asks of a stock besides the shape: the conditions picked, one to a line and in words,
 * each opened to change it. More are picked on a page of their own (`ScreenCataloguePage`).
 */
const emit = defineEmits<{ back: []; add: [section?: string] }>()
const state = useScreening()
const { conditions, sort, market, industries } = state

const root = useTemplateRef<HTMLElement>('root')
const memory = usePageMemory()
/** Kept by what it is, as others may have come and gone meanwhile. */
const opened = usePageState<ScreenCondition | null>('opened', null)
const adjusting = takeAdjusting()
/** By place while the page is there: a number typed can rename a condition, and is not to close it. */
const open = shallowRef(placeOf(conditions.value, adjusting ?? opened.value))
/** Which button led to the page of all there are, to have the keyboard back. */
const left = usePageState<'add' | 'industries' | null>('left', null)

const find = (selector: string) => root.value?.querySelector<HTMLElement>(selector)
const rowAt = (i: number) => root.value?.querySelectorAll<HTMLElement>('[data-condition]')[i]
onMounted(async () => {
  const from = left.value
  left.value = null
  if (!adjusting || open.value === null) {
    if (from) find(`[data-${from}]`)?.focus({ preventScroll: true })
    return
  }
  // Once the bar at the bottom has said how much it covers.
  await nextTick()
  const row = rowAt(open.value)
  row?.querySelector<HTMLElement>('[data-open]')?.focus({ preventScroll: true })
  row?.scrollIntoView({ block: 'nearest' })
  // In place of where the page was left, which is gone back to with the next frame.
  memory.scroll = root.value?.closest('main')?.scrollTop ?? 0
})
onBeforeUnmount(() => {
  opened.value = open.value === null ? null : (conditions.value[open.value] ?? null)
  const once = withoutRepeats(conditions.value)
  if (once.length < conditions.value.length) conditions.value = once
})
function add(section?: string) {
  left.value = section ? 'industries' : 'add'
  emit('add', section)
}

const change = (i: number, condition: ScreenCondition) =>
  (conditions.value = conditions.value.with(i, condition))
const undoable = (text: string, undo: () => void) =>
  toast(text, { action: { label: '復原', run: undo } })
async function remove(i: number) {
  const one = conditions.value[i]!
  conditions.value = conditions.value.toSpliced(i, 1)
  if (open.value !== null && open.value >= i) open.value = open.value === i ? null : open.value - 1
  const stayed = conditions.value
  undoable(`已拿掉「${conditionText(one).name}」`, () => {
    if (open.value !== null && open.value >= i) open.value += 1
    conditions.value = putBack(conditions.value, [one], { stayed, at: i })
  })
  // Its row is gone: the keyboard goes on from the one that took its place.
  await nextTick()
  const next = rowAt(Math.min(i, conditions.value.length - 1))
  if (next) next.querySelector<HTMLElement>('[data-remove]')?.focus()
  else find('[data-add]')?.focus()
}
function clearAll() {
  const [before, own] = [conditions.value, industries.value]
  conditions.value = []
  industries.value = []
  open.value = null
  undoable('已拿掉全部條件', () => {
    conditions.value = putBack(conditions.value, before)
    industries.value = [...new Set([...own, ...industries.value])]
  })
  find('[data-add]')?.focus()
}

const markets = [
  { options: MARKET_OPTIONS.map(({ value }) => ({ value, label: marketText(value) })) },
]
const ORDERS = { turnover: '成交值', rise: '漲幅', fall: '跌幅' } as const
const order = computed(() => (sort.value === 'alike' ? null : ORDERS[sort.value]))
</script>

<template>
  <article ref="root" class="@container flex min-h-full flex-col">
    <PageHeader class="pt-2" title="選股條件" @back="emit('back')" />
    <div class="flex h-8 items-center gap-1 px-1">
      <SelectField v-model="market" :groups="markets" label="市場" look="tool" class="shrink-0" />
      <Button
        variant="ghost"
        size="sm"
        class="min-w-0 shrink gap-0.5 pr-1"
        :class="industries.length > 0 ? 'font-medium text-foreground' : ''"
        data-industries
        @click="add('產業')"
      >
        <span class="truncate">{{
          industries.length === 0 ? '全部產業' : industries.map(shortIndustry).join('、')
        }}</span
        ><ChevronRight class="size-3.5 shrink-0 text-subtle-foreground" />
      </Button>
      <Tooltip v-if="industries.length > 0" text="改回全部產業">
        <Button variant="ghost" size="icon" aria-label="改回全部產業" @click="industries = []">
          <X class="size-3.5" />
        </Button>
      </Tooltip>
    </div>

    <div class="flex-1 pb-3 [&_button]:scroll-my-20 [&_input]:scroll-my-20">
      <ul v-if="conditions.length > 0" aria-label="選股條件">
        <ConditionItem
          v-for="(condition, i) in conditions"
          :key="i"
          data-condition
          :condition="condition"
          :open="open === i"
          :order="order"
          @toggle="open = open === i ? null : i"
          @remove="remove(i)"
          @change="change(i, $event)"
        />
      </ul>
      <p v-else class="px-3 py-1.5 text-xs text-muted-foreground">還沒有條件</p>
      <div class="flex items-center justify-between px-1 pt-1">
        <Button
          variant="ghost"
          class="h-8 px-2 font-medium text-foreground"
          data-add
          @click="add()"
        >
          <Plus class="size-3.5" />加條件
        </Button>
        <Button
          v-if="conditions.length + Number(industries.length > 0) > 1"
          variant="ghost"
          size="sm"
          @click="clearAll"
          >全部拿掉</Button
        >
      </div>
    </div>

    <ConditionBar
      :state="state"
      action="看結果"
      @done="emit('back')"
      @let-go="remove(conditions.indexOf($event))"
    />
  </article>
</template>
