<script setup lang="ts">
import { ChevronRight, ListFilter, X } from '@lucide/vue'
import { computed, ref } from 'vue'

import type { StockGroup, StockGroupKind } from '@tickside/core/domain/stock-groups'
import { useUi } from '@/stores/ui'

import { GROUP_NOUN } from './group-summary'
import { gridFillers, groupList, recentOf } from './group-view'
import TopConcepts from './TopConcepts.vue'

/**
 * One kind of Yahoo group (概念、集團、電子產業): names only, so nothing is fetched to list them.
 * Found by a filter, by the groups opened lately, and for concepts by Yahoo's five best today
 * (one small request); the constituents are fetched only when a group is opened.
 */
const props = defineProps<{ kind: StockGroupKind }>()
const emit = defineEmits<{ select: [group: StockGroup] }>()

const noun = computed(() => GROUP_NOUN[props.kind])
const filter = ref('')
const all = computed(() => groupList(props.kind))
const shown = computed(() => groupList(props.kind, filter.value))
const filtering = computed(() => filter.value.trim() !== '')

const ui = useUi()
const recent = computed(() => recentOf(ui.state.value.recentGroups, props.kind))

function onFilterKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && filter.value !== '') {
    // Clears first; a second Esc leaves the field (app/navigation.ts).
    event.preventDefault()
    filter.value = ''
  } else if (event.key === 'Enter' && !event.isComposing && filtering.value && shown.value[0]) {
    // isComposing: the Enter that confirms a 注音 candidate is not a request to open.
    emit('select', shown.value[0])
  }
}

const subheading = 'flex h-7 items-center gap-2 px-3 text-2xs font-medium text-muted-foreground'
const nameCell =
  'flex h-8 w-full min-w-0 items-center justify-between gap-1 border-b pr-2 pl-3 text-left text-sm transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]'
</script>

<template>
  <div class="@container">
    <div class="px-3 pb-2">
      <label
        class="flex h-8 items-center gap-2 rounded-md border border-transparent bg-surface-sunken px-2.5 transition-colors focus-within:border-ring focus-within:bg-surface"
      >
        <ListFilter class="size-3.5 shrink-0 text-subtle-foreground" aria-hidden="true" />
        <input
          v-model="filter"
          type="text"
          :placeholder="`篩選 ${all.length} 個${noun}`"
          :aria-label="`篩選${noun}`"
          class="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle-foreground"
          @keydown="onFilterKey"
        />
        <button
          v-if="filter"
          type="button"
          aria-label="清除篩選"
          title="清除篩選（Esc）"
          class="text-muted-foreground hover:text-foreground"
          @click="filter = ''"
        >
          <X class="size-3.5" />
        </button>
      </label>
    </div>

    <template v-if="!filtering">
      <TopConcepts v-if="kind === 'concept'" @select="emit('select', $event)" />
      <section v-if="recent.length > 0" aria-labelledby="groups-recent">
        <h2 id="groups-recent" :class="subheading">最近看過</h2>
        <ul class="grid grid-cols-2 border-t @[32rem]:grid-cols-3">
          <li v-for="group in recent" :key="group.name" class="min-w-0">
            <button
              type="button"
              :class="nameCell"
              :title="group.name"
              @click="emit('select', group)"
            >
              <span class="truncate">{{ group.name }}</span>
              <ChevronRight class="size-3.5 shrink-0 text-subtle-foreground" aria-hidden="true" />
            </button>
          </li>
          <li
            v-for="(filler, i) in gridFillers(recent.length)"
            :key="i"
            :class="filler"
            class="h-8 border-b"
            aria-hidden="true"
          />
        </ul>
      </section>
    </template>

    <section aria-labelledby="groups-all">
      <h2 id="groups-all" :class="subheading">
        <template v-if="filtering">符合的{{ noun }} {{ shown.length }} 個</template>
        <template v-else>
          全部 {{ all.length }} 個 ·
          <span
            class="font-normal text-subtle-foreground"
            title="數字開頭的排最前，中文依筆畫，英文名稱排在最後"
            >依筆畫</span
          >
        </template>
      </h2>
      <ul v-if="shown.length > 0" class="grid grid-cols-2 border-t @[32rem]:grid-cols-3">
        <li v-for="group in shown" :key="group.name" class="min-w-0">
          <button
            type="button"
            :class="nameCell"
            :title="group.name"
            @click="emit('select', group)"
          >
            <span class="truncate">{{ group.name }}</span>
            <ChevronRight class="size-3.5 shrink-0 text-subtle-foreground" aria-hidden="true" />
          </button>
        </li>
        <li
          v-for="(filler, i) in gridFillers(shown.length)"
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
  </div>
</template>
