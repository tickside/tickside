<script setup lang="ts">
import { Maximize2, Minimize2 } from '@lucide/vue'
import { useResizeObserver } from '@vueuse/core'
import { TabsList, TabsTrigger } from 'reka-ui'
import { nextTick, ref, useTemplateRef, watch } from 'vue'

import type { TabDef, Zone } from './layout'

/**
 * One zone's row of tabs (ADR 0017), inside that zone's `TabsRoot`. The selected tab is followed
 * by its own expand toggle: a separate button (a `role="tab"` may hold nothing interactive), laid
 * over the gap the selected tab leaves after its label. Clicking the selected tab again does
 * nothing; only the toggle and Z / Shift+Z expand.
 */
const props = defineProps<{
  zone: Zone
  tabs: readonly TabDef[]
  selected: string
  expanded: boolean
  /** Armed alerts, shown after 提醒. */
  alerts?: number
}>()
const emit = defineEmits<{ toggle: [] }>()

const where = (zone: Zone) => (zone === 'upper' ? '上半區' : '下半區')
const shortcut = (zone: Zone) => (zone === 'upper' ? 'Z' : 'Shift+Z')

// The toggle sits just after the selected tab, measured from the row (fonts and widths vary).
const row = useTemplateRef<HTMLElement>('row')
const left = ref<number | null>(null)
function place() {
  const tab = row.value?.querySelector<HTMLElement>('[role="tab"][data-state="active"]')
  left.value = tab ? tab.offsetLeft + tab.offsetWidth + 2 : null
}
watch(
  () => [props.selected, props.tabs, props.expanded, props.alerts],
  () => void nextTick(place),
  { immediate: true },
)
// The list, not the row: a tab growing on its own (提醒 gaining its count) moves the toggle too.
const list = useTemplateRef<InstanceType<typeof TabsList>>('list')
useResizeObserver(() => list.value?.$el as HTMLElement | undefined, place)

const toggleButton = useTemplateRef<HTMLButtonElement>('toggleButton')
/** For the page to put focus back after a zone appears or disappears. */
defineExpose({ focusToggle: () => toggleButton.value?.focus() })
</script>

<template>
  <div
    ref="row"
    class="relative flex shrink-0 items-end border-b bg-background px-3"
    :class="zone === 'lower' && !expanded ? 'h-[37px] border-t' : 'h-9'"
  >
    <TabsList
      ref="list"
      class="flex h-9 min-w-0 items-end gap-4 text-xs"
      :aria-label="`${where(zone)}分頁`"
    >
      <TabsTrigger
        v-for="tab in tabs"
        :key="tab.id"
        :value="tab.id"
        class="-mb-px flex h-9 shrink-0 items-center gap-1 border-b-2 border-transparent text-muted-foreground transition-colors hover:text-foreground data-[state=active]:mr-7 data-[state=active]:border-foreground data-[state=active]:font-medium data-[state=active]:text-foreground"
      >
        {{ tab.label }}
        <span
          v-if="tab.id === 'alerts' && alerts"
          class="text-2xs text-primary"
          :aria-label="`${alerts} 個監看中`"
          >{{ alerts }}</span
        >
      </TabsTrigger>
    </TabsList>
    <button
      v-if="left !== null"
      ref="toggleButton"
      type="button"
      class="absolute top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md transition-colors"
      :class="
        expanded
          ? 'bg-accent text-foreground'
          : 'text-subtle-foreground hover:bg-accent hover:text-foreground'
      "
      :style="{ left: `${left}px` }"
      :aria-pressed="expanded"
      :aria-label="`放大${where(zone)}`"
      :title="
        expanded ? `還原（Esc 或 ${shortcut(zone)}）` : `放大${where(zone)}（${shortcut(zone)}）`
      "
      @click="emit('toggle')"
    >
      <Minimize2 v-if="expanded" class="size-3.5" />
      <Maximize2 v-else class="size-3.5" />
    </button>
  </div>
</template>
