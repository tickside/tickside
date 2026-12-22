<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { computed, useId } from 'vue'

import Tooltip from '@/ui/tooltip/Tooltip'

import { gridFillers } from './group-view'

/**
 * Every group of one kind as a grid of names in stroke order (two columns, three from 32rem), or
 * those matching the filter: the way into groups that have no figures to rank by. `countOf` adds
 * a member count after a name (CMoney's business groups).
 */
const props = defineProps<{
  groups: readonly { key: string; name: string }[]
  /** The kind's total, for the heading when not filtering. */
  total: number
  noun: string
  filter: string
  countOf?: (key: string) => number
}>()
const emit = defineEmits<{ select: [key: string] }>()

const filtering = computed(() => props.filter.trim() !== '')
const id = useId()

const nameCell =
  'flex h-8 w-full min-w-0 items-center justify-between gap-1 border-b pr-2 pl-3 text-left text-sm transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]'
</script>

<template>
  <section :aria-labelledby="id">
    <h2
      :id="id"
      class="flex h-7 items-center gap-2 px-3 text-2xs font-medium text-muted-foreground"
    >
      <span class="shrink-0">
        <template v-if="filtering">符合的{{ noun }} {{ groups.length }} 個</template>
        <template v-else>
          全部 {{ total }} 個 ·
          <Tooltip text="數字開頭的排最前，中文依筆畫，英文名稱排在最後">
            <span class="font-normal text-subtle-foreground">依筆畫</span>
          </Tooltip>
        </template>
      </span>
      <slot name="aside" />
    </h2>
    <ul v-if="groups.length > 0" class="grid grid-cols-2 border-t @[32rem]:grid-cols-3">
      <li v-for="group in groups" :key="group.key" class="min-w-0">
        <Tooltip :text="group.name">
          <button type="button" :class="nameCell" @click="emit('select', group.key)">
            <span class="truncate">{{ group.name }}</span>
            <span class="flex shrink-0 items-center gap-1">
              <span v-if="countOf" class="text-2xs text-subtle-foreground"
                >{{ countOf(group.key) }} 檔</span
              >
              <ChevronRight class="size-3.5 text-subtle-foreground" aria-hidden="true" />
            </span>
          </button>
        </Tooltip>
      </li>
      <li
        v-for="(filler, i) in gridFillers(groups.length)"
        :key="i"
        :class="filler"
        class="h-8 border-b"
        aria-hidden="true"
      />
    </ul>
    <p v-else class="border-t px-3 py-6 text-center text-xs text-muted-foreground">
      沒有名稱含「{{ filter.trim() }}」的{{ noun }}
    </p>
  </section>
</template>
