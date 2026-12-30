<script setup lang="ts">
import { computed } from 'vue'

import { Button } from '@/ui/button'

import { industryGroups, shortIndustry } from './industries'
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
}>()
const groups = computed(() => {
  const count = new Map(props.counts?.map((one) => [one.name, one.count]))
  const on = new Set(picked.value)
  return industryGroups(new Set([...props.names, ...on])).map(({ title, names }) => ({
    title,
    names,
    whole: names.every((name) => on.has(name)),
    industries: names.map((name) => ({
      name,
      short: shortIndustry(name),
      picked: on.has(name),
      count: props.counts ? (count.get(name) ?? 0).toLocaleString('en-US') : '',
    })),
  }))
})
function set(names: readonly string[], on: boolean) {
  const others = picked.value.filter((one) => !names.includes(one))
  picked.value = on ? [...others, ...names] : others
}
</script>

<template>
  <div class="space-y-3">
    <p class="flex h-6 items-center justify-between gap-2 px-3 text-2xs text-subtle-foreground">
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
      <ul class="grid grid-cols-2 gap-x-2 gap-y-0.5 px-1.5 @[34rem]:grid-cols-3">
        <li v-for="one in group.industries" :key="one.name" class="min-w-0">
          <PickCell
            :name="one.short"
            :picked="one.picked"
            :count="one.count"
            @toggle="set([one.name], !one.picked)"
          />
        </li>
      </ul>
    </section>
  </div>
</template>
