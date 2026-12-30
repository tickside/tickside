<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'
import { computed, nextTick, shallowRef, useId, useTemplateRef } from 'vue'

import { Button } from '@/ui/button'

import CheckMark from './CheckMark.vue'
import { questionOf } from './condition-options'
import { conditionText, fieldsOf, withSlot, type ScreenCondition } from './screen-conditions'
import SlotFields from './SlotFields.vue'

/**
 * What can be changed of one condition: its numbers, each by itself, whether stocks that do not
 * meet it are left out at all, and behind 更多設定 the numbers rarely changed. One without any says
 * what it asks: there is no question to tell it by.
 */
const props = defineProps<{
  condition: ScreenCondition
  /** What the list goes by where it is not how many of these a stock meets. */
  order: string | null
}>()
const emit = defineEmits<{ change: [condition: ScreenCondition] }>()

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
const numberless = computed(
  () => !more.value && parts.value.first.asked.length === 0 && parts.value.first.typed.length === 0,
)
const set = (key: string, typed: string) => emit('change', withSlot(props.condition, key, typed))
const lesser = useTemplateRef<HTMLElement>('lesser')
async function expand() {
  open.value = !open.value
  if (!open.value) return
  await nextTick()
  lesser.value?.scrollIntoView({ block: 'nearest' })
}
const bonus = computed(() => !!props.condition.bonus)
</script>

<template>
  <div
    role="group"
    :aria-label="`${conditionText(condition).name}的設定`"
    class="flex flex-col gap-2.5 px-3 pt-1 pb-3"
  >
    <p v-if="numberless" class="text-xs text-muted-foreground">
      {{ conditionText(condition).detail }}
    </p>
    <SlotFields v-else v-bind="parts.first" @change="set" />
    <div class="flex items-center justify-between gap-2">
      <button
        type="button"
        role="checkbox"
        :aria-checked="bonus"
        class="-ml-1 flex h-6 min-w-0 items-center gap-1.5 rounded-md px-1 text-xs transition-colors hover:bg-accent"
        @click="emit('change', { ...condition, bonus: !bonus })"
      >
        <CheckMark :checked="bonus" />
        加分：不符合也列出，{{ order ? `照${order}排` : '只是排後面' }}
      </button>
      <Button
        v-if="more"
        variant="ghost"
        size="sm"
        class="-mr-1.5 gap-0.5 px-1.5"
        :aria-expanded="open"
        :aria-controls="open ? id : undefined"
        @click="expand"
      >
        更多設定
        <ChevronDown class="size-3.5 transition-transform" :class="open && 'rotate-180'" />
      </Button>
    </div>
    <!-- After the button, which stays under the pointer as they come and go. -->
    <div v-if="open" :id="id" ref="lesser" class="-mb-3 pb-3">
      <SlotFields v-bind="parts.more" @change="set" />
    </div>
  </div>
</template>
