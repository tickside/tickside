<script setup lang="ts">
import { computed } from 'vue'

import { Button } from '@/ui/button'

import { industryCells, industryGroups } from './industries'
import PickCell from './PickCell.vue'

/**
 * Every industry at once, in groups, any number to pick, with how many of what is found are in
 * each. None picked is all of them.
 */
const picked = defineModel<readonly string[]>({ required: true })
const props = defineProps<{
  names: ReadonlySet<string>
  /** `null` until any are found. */
  counts: readonly { name: string; count: number }[] | null
  /** Closes to count in are on their way. */
  waiting: boolean
}>()
const groups = computed(() =>
  industryGroups(new Set([...props.names, ...picked.value])).map(({ title, names }) => {
    const industries = industryCells(names, picked.value, props.counts)
    return { title, names, industries, whole: industries.every((one) => one.picked) }
  }),
)
function set(names: readonly string[], on: boolean) {
  const others = picked.value.filter((one) => !names.includes(one))
  picked.value = on ? [...others, ...names] : others
}
</script>

<template>
  <div class="space-y-3">
    <p
      class="sticky top-0 z-[1] flex h-6 items-center justify-between gap-2 border-b bg-background px-3 text-2xs text-subtle-foreground"
    >
      <span>可以選好幾個</span><span>符合其他條件的檔數</span>
    </p>
    <section v-for="group in groups" :key="group.title" :aria-label="group.title">
      <div class="flex h-7 items-center justify-between pr-1 pl-3">
        <h2 class="text-xs font-medium text-muted-foreground">{{ group.title }}</h2>
        <Button
          variant="ghost"
          size="sm"
          :aria-label="`${group.title}${group.whole ? '取消全選' : '全選'}`"
          @click="set(group.names, !group.whole)"
        >
          {{ group.whole ? '取消全選' : '全選' }}
        </Button>
      </div>
      <ul
        class="grid grid-cols-2 gap-x-1 gap-y-0.5 px-2 @[22rem]:gap-x-2 @[22rem]:px-1.5 @[34rem]:grid-cols-3"
      >
        <li v-for="one in group.industries" :key="one.industry" class="min-w-0">
          <PickCell
            :name="one.name"
            :picked="one.picked"
            :count="one.count"
            :waiting="waiting"
            @toggle="set([one.industry], !one.picked)"
          />
        </li>
      </ul>
    </section>
  </div>
</template>
