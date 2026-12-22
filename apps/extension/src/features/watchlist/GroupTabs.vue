<script setup lang="ts">
import { ChevronDown, Ellipsis, Plus } from '@lucide/vue'
import { computed, defineAsyncComponent, h, nextTick, ref, watch } from 'vue'

import { canDeleteGroup, MAX_GROUP_NAME_LENGTH } from '@/domain/watchlist'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'
import InlineConfirm from '@/ui/confirm/InlineConfirm.vue'
import { revealInStrip, wheelToHorizontal } from '@/ui/scroll'
import Tooltip from '@/ui/tooltip/Tooltip'

import { attempt, useGroupDeletion } from './actions'
import { useWorkAlias } from './use-work-alias'

// Menus pull in reka's DropdownMenu; load them after first paint.
const iconPlaceholder = (icon: typeof Ellipsis) => () =>
  h(
    'span',
    { class: 'grid size-6 place-items-center text-subtle-foreground' },
    h(icon, { class: 'size-3.5' }),
  )
const ViewMenu = defineAsyncComponent({
  loader: () => import('./ViewMenu.vue'),
  // Same footprint as the trigger, label included, so nothing shifts when it loads.
  loadingComponent: () =>
    h('span', { class: 'flex h-6 items-center gap-0.5 pr-1 pl-2 text-xs text-muted-foreground' }, [
      props.viewLabel,
      h(ChevronDown, { class: 'size-3.5' }),
    ]),
  delay: 0,
})
const GroupMenu = defineAsyncComponent({
  loader: () => import('./GroupMenu.vue'),
  loadingComponent: iconPlaceholder(Ellipsis),
  delay: 0,
})

const props = defineProps<{ viewLabel: string }>()
/** `manage`: the current group's items; `groups`: group management's list of all groups. */
const emit = defineEmits<{ manage: []; groups: [] }>()

const watchlist = useWatchlist()
// Work mode hiding names: tabs are numbered like terminal windows, the name in their hover.
const { hiding } = useWorkAlias([])
const activeId = computed(() => watchlist.activeGroup.value?.id)
const canDelete = computed(() => canDeleteGroup(watchlist.groups.value ?? []))

// With many groups the strip overflows: keep the current one in view when it changes elsewhere
// (search footer, right-click menus, the picker on market pages).
const strip = ref<HTMLElement>()
watch(
  activeId,
  async () => {
    await nextTick()
    revealInStrip(strip.value)
  },
  { immediate: true },
)

const editingId = ref<string | null>(null)
const draft = ref('')
const input = ref<HTMLInputElement[]>()

async function startRename() {
  const group = watchlist.activeGroup.value
  if (!group) return
  editingId.value = group.id
  draft.value = group.name
  await nextTick()
  input.value?.[0]?.select()
}

function commitRename() {
  const id = editingId.value
  editingId.value = null
  if (id && draft.value.trim()) attempt(() => watchlist.renameGroup(id, draft.value))
}

function addGroup() {
  attempt(() => watchlist.createGroup(`群組${(watchlist.groups.value?.length ?? 0) + 1}`))
}

// Right-click (or the menu key) on a tab makes it current and opens the group menu there, so
// rename and delete are reachable from every tab, not only through the current one's ⋯.
const contextMenu = ref<{
  reference: Element | { getBoundingClientRect: () => DOMRect }
  returnFocus: HTMLElement
} | null>(null)

function openContextMenu(event: MouseEvent, groupId: string) {
  const tab = event.currentTarget as HTMLElement
  watchlist.setActiveGroup(groupId)
  const { clientX: x, clientY: y } = event
  contextMenu.value = {
    reference: { getBoundingClientRect: () => DOMRect.fromRect({ x, y, width: 0, height: 0 }) },
    returnFocus: tab,
  }
}

/**
 * The menu key or Shift+F10 on a focused tab opens the menu under the tab (keyboard-triggered
 * context menus carry a meaningless pointer position), as on watchlist rows and pinned tiles.
 */
function onTabKeydown(event: KeyboardEvent, groupId: string) {
  if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return
  event.preventDefault()
  const tab = event.currentTarget as HTMLElement
  watchlist.setActiveGroup(groupId)
  contextMenu.value = { reference: tab, returnFocus: tab }
}

/** After the menu closes; a deleted group's tab is gone, so focus goes to the current tab. */
async function onContextMenuClose() {
  contextMenu.value = null
  await nextTick()
  if (document.activeElement === document.body || !document.activeElement)
    strip.value?.querySelector<HTMLElement>('button[data-active]')?.focus()
}

// Deleting from a menu: a group with items asks under the strip, where its tab still shows.
const deletion = useGroupDeletion()

function deleteActive() {
  const id = activeId.value
  if (id) deletion.request(id)
}

/** After the question: back to the current tab (the deleted one's is gone). */
async function settleDeletion(confirmed: boolean) {
  if (confirmed) deletion.confirm()
  else deletion.cancel()
  await nextTick()
  strip.value?.querySelector<HTMLElement>('button[data-active]')?.focus()
}
</script>

<template>
  <nav class="flex h-10 items-center gap-1 px-3">
    <div
      ref="strip"
      class="relative flex min-w-0 flex-1 [scrollbar-width:none] items-center gap-1 overflow-x-auto"
      @wheel="wheelToHorizontal"
    >
      <template v-for="(group, index) in watchlist.groups.value" :key="group.id">
        <input
          v-if="editingId === group.id"
          ref="input"
          v-model="draft"
          :maxlength="MAX_GROUP_NAME_LENGTH"
          aria-label="群組名稱"
          class="h-6 w-24 shrink-0 rounded-md border border-ring bg-surface px-2 text-xs outline-none"
          @keydown.enter="commitRename"
          @keydown.esc.prevent="editingId = null"
          @blur="commitRename"
        />
        <Tooltip v-else :text="hiding ? group.name : undefined">
          <button
            type="button"
            :class="
              cn(
                'h-6 shrink-0 rounded-md px-2 text-xs transition-colors',
                group.id === activeId
                  ? 'bg-accent font-medium text-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground',
              )
            "
            :data-active="group.id === activeId || undefined"
            :aria-label="hiding ? group.name : undefined"
            @click="watchlist.setActiveGroup(group.id)"
            @dblclick="group.id === activeId && startRename()"
            @contextmenu.prevent="openContextMenu($event, group.id)"
            @keydown="onTabKeydown($event, group.id)"
          >
            {{ hiding ? `${index}:${group.id === activeId ? '*' : '-'}` : group.name }}
          </button>
        </Tooltip>
      </template>
      <Tooltip text="新增群組">
        <button
          type="button"
          aria-label="新增群組"
          class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
          @click="addGroup"
        >
          <Plus class="size-3.5" />
        </button>
      </Tooltip>
    </div>
    <ViewMenu />
    <GroupMenu
      :can-delete="canDelete"
      @rename="startRename"
      @delete="deleteActive"
      @manage="emit('groups')"
    />
    <GroupMenu
      v-if="contextMenu"
      :can-delete="canDelete"
      :reference="contextMenu.reference"
      :return-focus="contextMenu.returnFocus"
      @rename="startRename"
      @delete="deleteActive"
      @manage="emit('manage')"
      @close="onContextMenuClose"
    />
  </nav>
  <div v-if="deletion.pending.value" class="px-3 pb-2">
    <InlineConfirm
      :message="deletion.pending.value.message"
      confirm-label="刪除群組"
      @confirm="settleDeletion(true)"
      @cancel="settleDeletion(false)"
    />
  </div>
</template>
