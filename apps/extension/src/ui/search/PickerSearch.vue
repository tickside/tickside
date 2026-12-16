<script setup lang="ts">
import { Plus, Search } from '@lucide/vue'
import {
  ComboboxAnchor,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxPortal,
  ComboboxRoot,
  ComboboxViewport,
} from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'

import type { DirectoryEntry } from '@tickside/core/domain/directory'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { MARKETS } from '@tickside/core/domain/market'

/**
 * A search box that picks one instrument for a form (an alert's targets, a trade): the results
 * float over the form under the box, like the top search, so the fields below stay put; the
 * list shows while the box has focus. ↑↓ move the highlight, Enter picks it (the first row until
 * moved), Esc clears the box and, once empty, is left to the caller. The caller owns the search:
 * it passes the results and the line to show when there are none.
 */
const term = defineModel<string>({ required: true })
const props = defineProps<{
  results: readonly DirectoryEntry[]
  /** Shown when there are no results (searching, not found, failed); null shows nothing. */
  status: string | null
  /** Accessible name of the box. */
  label: string
  placeholder: string
  /** Rows not yet added get a ＋; omit for a plain pick. */
  added?: (id: InstrumentId) => boolean
}>()
const focused = ref(false)
const open = computed(() => focused.value && (props.results.length > 0 || props.status !== null))

const emit = defineEmits<{
  pick: [id: InstrumentId]
  /** Esc in an empty box. */
  escape: [event: KeyboardEvent]
  blur: []
}>()

function onEscape(event: KeyboardEvent) {
  if (!term.value) return emit('escape', event)
  // Consumed, so the popup does not close (app/navigation.ts).
  event.preventDefault()
  term.value = ''
}

// reka highlights the first row only when the list goes from empty to filled; a list that changes
// under the box (US results after the debounce) would leave Enter on a row that is not first.
const root = ref<{ highlightFirstItem?: () => void }>()
watch(
  () => props.results[0]?.id,
  (first) => {
    if (first) void nextTick(() => root.value?.highlightFirstItem?.())
  },
)

const input = ref<InstanceType<typeof ComboboxInput>>()
defineExpose({
  focus: () => (input.value?.$el as HTMLInputElement | undefined)?.focus(),
})
</script>

<template>
  <ComboboxRoot
    ref="root"
    :open="open"
    :model-value="undefined"
    :ignore-filter="true"
    :reset-search-term-on-blur="false"
    :reset-search-term-on-select="false"
    @update:model-value="$event && emit('pick', $event as InstrumentId)"
  >
    <ComboboxAnchor
      class="flex h-8 items-center gap-2 rounded-md border border-transparent bg-surface-sunken px-2.5 focus-within:border-ring focus-within:bg-surface"
    >
      <Search class="size-3.5 shrink-0 text-subtle-foreground" />
      <ComboboxInput
        ref="input"
        v-model="term"
        class="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle-foreground"
        :placeholder="placeholder"
        :aria-label="label"
        @keydown.esc="onEscape"
        @focus="focused = true"
        @blur="((focused = false), emit('blur'))"
      />
    </ComboboxAnchor>
    <ComboboxPortal>
      <ComboboxContent
        position="popper"
        :side-offset="4"
        :collision-padding="8"
        class="z-20 w-(--reka-combobox-trigger-width) overflow-hidden rounded-lg border bg-surface-raised shadow-lg"
      >
        <p v-if="status" class="px-3 py-2 text-xs text-muted-foreground" role="status">
          {{ status }}
        </p>
        <!-- mousedown kept from moving focus: a blurred box closes the list (and, for an alert's
             ＋ 加入, the box itself). -->
        <ComboboxViewport
          class="scroll-y max-h-[min(18rem,var(--reka-combobox-content-available-height))]"
          :class="results.length > 0 && 'p-1'"
          @mousedown.prevent
        >
          <ComboboxItem
            v-for="entry in results"
            :key="entry.id"
            :value="entry.id"
            class="flex h-7 cursor-pointer items-center gap-2 rounded-md px-2 text-sm outline-none select-none data-highlighted:bg-accent-raised"
          >
            <span class="w-14 shrink-0 font-medium">{{ entry.code }}</span>
            <span class="min-w-0 flex-1 truncate">{{ entry.name }}</span>
            <span class="text-2xs text-subtle-foreground">{{
              MARKETS[venueOf(entry.id)].label
            }}</span>
            <Plus
              v-if="added && !added(entry.id)"
              class="size-3.5 text-subtle-foreground"
              aria-hidden="true"
            />
          </ComboboxItem>
        </ComboboxViewport>
      </ComboboxContent>
    </ComboboxPortal>
  </ComboboxRoot>
</template>
