<script setup lang="ts">
import { computed } from 'vue'

import PickButton from './PickButton.vue'
import { industryGroups, shortIndustry } from './industries'

/** Every industry at once, in groups, one to pick, with how many of what is found are in it. */
const picked = defineModel<string | null>({ required: true })
const props = defineProps<{
  names: ReadonlySet<string>
  /** `null` until any are found. */
  counts: readonly { name: string; count: number }[] | null
}>()
const groups = computed(() => {
  const count = new Map(props.counts?.map((one) => [one.name, one.count]))
  const known = new Set([...props.names, ...(picked.value === null ? [] : [picked.value])])
  return industryGroups(known).map(({ title, names }) => ({
    title,
    industries: names.map((name) => ({
      name,
      short: shortIndustry(name),
      count: props.counts ? (count.get(name) ?? 0) : '–',
    })),
  }))
})
</script>

<template>
  <div class="space-y-2 px-3 py-1.5">
    <p class="text-2xs text-subtle-foreground">數字是符合其他條件的檔數</p>
    <section v-for="group in groups" :key="group.title" :aria-label="group.title">
      <h2 class="pb-1 text-2xs text-subtle-foreground">{{ group.title }}</h2>
      <ul class="-mx-2 grid grid-cols-2 gap-0.5 @[22rem]:grid-cols-3 @[34rem]:grid-cols-4">
        <li v-for="one in group.industries" :key="one.name">
          <PickButton
            :picked="picked === one.name"
            only
            class="flex h-7 w-full items-center gap-1"
            @click="picked = picked === one.name ? null : one.name"
          >
            <span class="min-w-0 flex-1 truncate text-left">{{ one.short }}</span>
            <span
              class="text-2xs font-normal"
              :class="Number(one.count) > 0 ? 'text-muted-foreground' : 'text-subtle-foreground'"
              >{{ one.count }}</span
            >
          </PickButton>
        </li>
      </ul>
    </section>
  </div>
</template>
