<script setup lang="ts">
import { Maximize2, Minimize2 } from '@lucide/vue'
import { TabsList, TabsTrigger } from 'reka-ui'
import { useTemplateRef } from 'vue'

import Tooltip from '@/ui/tooltip/Tooltip'

import type { TabDef, Zone } from './layout'

/**
 * One zone's row of tabs (ADR 0017), inside that zone's `TabsRoot`. Clicking the selected tab
 * again expands the zone, or restores it (owner's suggestion, 2026-12-09): no separate button.
 * The selected tab carries a small icon just after its label, so the zoom is discoverable and its
 * state visible on the tab itself. Enter or Space on the selected tab does the same; Z / Shift+Z
 * work from anywhere on the page.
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

// reka selects a tab on pointer down, so by the click the tab is always selected: whether this
// click is a "second" one has to be read before that.
let wasSelected = false
const onPointerDown = (id: string) => (wasSelected = id === props.selected)
function onClick(id: string) {
  if (wasSelected && id === props.selected) emit('toggle')
  wasSelected = false
}
function onKey(event: KeyboardEvent, id: string) {
  if (id !== props.selected) return
  event.preventDefault()
  emit('toggle')
}

const list = useTemplateRef<InstanceType<typeof TabsList>>('list')
/** For the page to put focus back after a zone appears or disappears. */
defineExpose({
  focusSelected: () =>
    (list.value?.$el as HTMLElement | undefined)
      ?.querySelector<HTMLElement>('[role="tab"][data-state="active"]')
      ?.focus(),
})
</script>

<template>
  <div
    class="flex shrink-0 items-end border-b bg-background px-3"
    :class="zone === 'lower' && !expanded ? 'h-[37px] border-t' : 'h-9'"
  >
    <TabsList
      ref="list"
      class="flex h-9 min-w-0 items-end gap-5 text-xs"
      :aria-label="`${where(zone)}分頁`"
    >
      <Tooltip
        v-for="tab in tabs"
        :key="tab.id"
        :text="
          tab.id === selected
            ? expanded
              ? `再點一次還原（Esc 或 ${shortcut(zone)}）`
              : `再點一次放大${where(zone)}（${shortcut(zone)}）`
            : undefined
        "
      >
        <TabsTrigger
          :value="tab.id"
          class="relative -mb-px flex h-9 shrink-0 items-center gap-1 border-b-2 border-transparent text-muted-foreground transition-colors hover:text-foreground data-[state=active]:border-foreground data-[state=active]:font-medium data-[state=active]:text-foreground"
          :aria-keyshortcuts="tab.id === selected ? shortcut(zone) : undefined"
          :data-onboarding="tab.id === selected ? `zone-${zone}` : undefined"
          @pointerdown="onPointerDown(tab.id)"
          @click="onClick(tab.id)"
          @keydown.enter="onKey($event, tab.id)"
          @keydown.space="onKey($event, tab.id)"
        >
          {{ tab.label }}
          <span
            v-if="tab.id === 'alerts' && alerts"
            class="text-2xs text-primary"
            :aria-label="`${alerts} 個監看中`"
            >{{ alerts }}</span
          >
          <!-- Out of the flow, in the gap after the tab: a tab keeps its width whether selected or
             not, so the row does not shift under the pointer (owner, 2026-12-09). -->
          <template v-if="tab.id === selected">
            <Minimize2
              v-if="expanded"
              class="absolute top-1/2 left-full ml-0.5 size-3 -translate-y-1/2 text-foreground"
              aria-hidden="true"
            />
            <Maximize2
              v-else
              class="absolute top-1/2 left-full ml-0.5 size-3 -translate-y-1/2 text-subtle-foreground"
              aria-hidden="true"
            />
            <span class="sr-only">{{ expanded ? '，已放大' : '' }}</span>
          </template>
        </TabsTrigger>
      </Tooltip>
    </TabsList>
  </div>
</template>
