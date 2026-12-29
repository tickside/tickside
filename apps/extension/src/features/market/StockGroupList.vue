<script setup lang="ts">
import { ChevronRight, ListFilter, X } from '@lucide/vue'
import { computed, useTemplateRef } from 'vue'

import type { StockGroup, StockGroupKind } from '@tickside/core/domain/stock-groups'
import { useUi } from '@/stores/ui'
import { usePageState } from '@/ui/page/page-memory'
import Tooltip from '@/ui/tooltip/Tooltip'

import { GROUP_NOUN } from './group-summary'
import ConceptRanking from './ConceptRanking.vue'
import GroupNameGrid from './GroupNameGrid.vue'
import { gridFillers, groupList, recentOf } from './group-view'

/**
 * One kind of Yahoo group (概念、集團、電子產業). Business groups and electronics industries are
 * names only, so nothing is fetched to list them; concepts are ranked by their change
 * (`ConceptRanking`, fetched while it is on screen), with the name grid as the fallback when the
 * ranking fails. Found by a filter and by the groups opened lately; the constituents are fetched
 * only when a group is opened.
 */
const props = defineProps<{ kind: StockGroupKind }>()
const emit = defineEmits<{ select: [group: StockGroup] }>()

const noun = computed(() => GROUP_NOUN[props.kind])
const filter = usePageState(`filter:${props.kind}`, '')
const all = computed(() => groupList(props.kind))
const shown = computed(() => groupList(props.kind, filter.value))
const filtering = computed(() => filter.value.trim() !== '')

const ui = useUi()
const recent = computed(() => recentOf(ui.state.value.recentGroups, props.kind))
const gridGroups = computed(() => shown.value.map((g) => ({ key: g.name, name: g.name })))
function selectByName(name: string) {
  const group = shown.value.find((g) => g.name === name)
  if (group) emit('select', group)
}
const ranked = useTemplateRef<InstanceType<typeof ConceptRanking>>('ranked')
/** What Enter opens: the first row shown (the ranking's order for concepts). */
const firstShown = () => (props.kind === 'concept' ? ranked.value?.first : shown.value[0])

function onFilterKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && filter.value !== '') {
    // Clears first; a second Esc leaves the field (app/navigation.ts).
    event.preventDefault()
    filter.value = ''
  } else if (event.key === 'Enter' && !event.isComposing && filtering.value) {
    // isComposing: the Enter that confirms a 注音 candidate is not a request to open.
    const first = firstShown()
    if (first) emit('select', first)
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
        <Tooltip v-if="filter" text="清除篩選（Esc）">
          <button
            type="button"
            aria-label="清除篩選"
            class="text-muted-foreground hover:text-foreground"
            @click="filter = ''"
          >
            <X class="size-3.5" />
          </button>
        </Tooltip>
      </label>
    </div>

    <template v-if="!filtering">
      <section v-if="recent.length > 0" aria-labelledby="groups-recent">
        <h2 id="groups-recent" :class="subheading">最近看過</h2>
        <ul class="grid grid-cols-2 border-t @[32rem]:grid-cols-3">
          <li v-for="group in recent" :key="group.name" class="min-w-0">
            <Tooltip :text="group.name">
              <button type="button" :class="nameCell" @click="emit('select', group)">
                <span class="truncate">{{ group.name }}</span>
                <ChevronRight class="size-3.5 shrink-0 text-subtle-foreground" aria-hidden="true" />
              </button>
            </Tooltip>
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

    <ConceptRanking
      v-if="kind === 'concept'"
      ref="ranked"
      :filter="filter"
      :names="all"
      @select="emit('select', $event)"
    >
      <template #fallback>
        <GroupNameGrid
          :groups="gridGroups"
          :total="all.length"
          :noun="noun"
          :filter="filter"
          @select="selectByName"
        />
      </template>
    </ConceptRanking>
    <GroupNameGrid
      v-else
      :groups="gridGroups"
      :total="all.length"
      :noun="noun"
      :filter="filter"
      @select="selectByName"
    />
  </div>
</template>
