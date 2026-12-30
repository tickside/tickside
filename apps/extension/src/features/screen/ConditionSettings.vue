<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'
import { computed, shallowRef, useId } from 'vue'

import { Button } from '@/ui/button'

import CheckMark from './CheckMark.vue'
import { questionOf } from './condition-options'
import { conditionText, fieldsOf, withSlot, type ScreenCondition } from './screen-conditions'
import SlotInput from './SlotInput.vue'
import SlotOptions from './SlotOptions.vue'

/**
 * What can be changed of one condition: its numbers, each by itself, those rarely changed behind
 * 更多設定, and whether stocks that do not meet it are left out at all.
 */
const props = defineProps<{
  condition: ScreenCondition
  /** What the list goes by where it is not how many of these a stock meets. */
  order: string | null
}>()
const emit = defineEmits<{ change: [condition: ScreenCondition]; expand: [] }>()

const id = useId()
const open = shallowRef(false)
const parts = computed(() => {
  const all = fieldsOf(props.condition).map((field) => ({
    field,
    question: questionOf(props.condition, field.key, field.unit),
  }))
  const of = (more: boolean) => {
    const own = all.filter(({ field }) => field.more === more)
    // Those to type read as one sentence.
    return {
      asked: own.flatMap(({ field, question }) => (question ? [{ field, question }] : [])),
      typed: own.flatMap(({ field, question }) => (question ? [] : [field])),
    }
  }
  return { first: of(false), more: of(true) }
})
const more = computed(() => parts.value.more.asked.length + parts.value.more.typed.length > 0)
const shown = computed(() => [parts.value.first, ...(open.value ? [parts.value.more] : [])])
const set = (key: string, typed: string) => emit('change', withSlot(props.condition, key, typed))
function expand() {
  open.value = !open.value
  if (open.value) emit('expand')
}
const bonus = computed(() => !!props.condition.bonus)
</script>

<template>
  <div
    role="group"
    :aria-label="`${conditionText(condition).name}的設定`"
    class="flex flex-col gap-2.5 px-3 pt-0.5 pb-3"
  >
    <template v-for="(part, i) in shown" :key="i">
      <div :id="i === 1 ? id : undefined" class="flex flex-col gap-2.5 empty:hidden">
        <SlotOptions
          v-for="{ field, question } in part.asked"
          :key="field.key"
          :field="field"
          :question="question"
          @change="set(field.key, $event)"
        />
        <p
          v-if="part.typed.length > 0"
          class="flex flex-wrap items-center gap-1 text-xs text-muted-foreground"
        >
          <span v-for="field in part.typed" :key="field.key" class="flex items-center gap-1">
            <template v-if="field.before">{{ field.before }}</template>
            <SlotInput :field="field" :unit="field.after" @change="set(field.key, $event)" />
          </span>
        </p>
      </div>
    </template>
    <div class="flex items-center justify-between gap-2">
      <button
        type="button"
        role="checkbox"
        :aria-checked="bonus"
        class="-ml-1 flex h-6 min-w-0 items-center gap-1.5 rounded-md px-1 text-xs transition-colors hover:bg-accent-hover"
        @click="emit('change', { ...condition, bonus: !bonus })"
      >
        <CheckMark :checked="bonus" />
        加分：不符合也列出，{{ order ? `照${order}排` : '只是排後面' }}
      </button>
      <Button
        v-if="more"
        variant="ghost"
        size="sm"
        class="-mr-1.5 gap-0.5 px-1.5 hover:bg-accent-hover"
        :aria-expanded="open"
        :aria-controls="open ? id : undefined"
        @click="expand"
      >
        更多設定
        <ChevronDown class="size-3.5 transition-transform" :class="open && 'rotate-180'" />
      </Button>
    </div>
  </div>
</template>
