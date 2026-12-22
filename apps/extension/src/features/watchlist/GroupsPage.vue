<script setup lang="ts">
import { ChevronRight, GripVertical, Pencil, Plus, Trash2 } from '@lucide/vue'
import { computed, nextTick, ref } from 'vue'

import { canDeleteGroup, MAX_GROUP_NAME_LENGTH, MAX_GROUPS } from '@/domain/watchlist'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'
import InlineConfirm from '@/ui/confirm/InlineConfirm.vue'
import PageHeader from '@/ui/page/PageHeader.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import { attempt, useGroupDeletion } from './actions'

/**
 * All watchlist groups in one place: rename, reorder (drag, or Alt+↑/↓ on a focused row), delete,
 * and open one to manage its items (GroupItemsPage). Deleting an empty group is immediate with an
 * undo toast; a group with items asks first, in the row's place (`useGroupDeletion`). On a
 * focused row: Enter opens, F2 renames, Delete removes.
 */
const emit = defineEmits<{ back: []; manage: [groupId: string] }>()

const watchlist = useWatchlist()
const groups = computed(() => watchlist.groups.value ?? [])
const activeId = computed(() => watchlist.activeGroup.value?.id)
const canDelete = computed(() => canDeleteGroup(groups.value))

const editingId = ref<string | null>(null)
const draft = ref('')
const input = ref<HTMLInputElement[]>()

async function startRename(group: { id: string; name: string }) {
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
  attempt(() => {
    // Created here, the group does not become current: ＋ elsewhere keeps adding where it did.
    const id = watchlist.createGroup(`群組${groups.value.length + 1}`, { activate: false })
    const created = watchlist.groups.value?.find((group) => group.id === id)
    if (created) void startRename(created)
  })
}

const open = (groupId: string) => emit('manage', groupId)

const deletion = useGroupDeletion()
const listEl = ref<HTMLElement>()

/** After the question, focus goes to the row at that place: the group's, or the next one. */
async function settleDeletion(index: number, confirmed: boolean) {
  if (confirmed) deletion.confirm()
  else deletion.cancel()
  await nextTick()
  const rows = listEl.value?.children
  if (!rows?.length) return
  ;(rows[Math.min(index, rows.length - 1)] as HTMLElement).focus()
}

// Native drag and drop, as in the watchlist table.
const dragFrom = ref<number | null>(null)
const dropAt = ref<number | null>(null)

function onDrop() {
  if (dragFrom.value !== null && dropAt.value !== null) {
    watchlist.moveGroup(dragFrom.value, dropAt.value)
  }
  dragFrom.value = dropAt.value = null
}

async function moveByKey(event: KeyboardEvent, index: number, step: -1 | 1) {
  const to = index + step
  if (to < 0 || to >= groups.value.length) return
  watchlist.moveGroup(index, to)
  const list = (event.currentTarget as HTMLElement).parentElement
  await nextTick()
  ;(list?.children[to] as HTMLElement | undefined)?.focus()
}

function edgeOf(index: number) {
  const from = dragFrom.value
  const to = dropAt.value
  if (from === null || to !== index || from === to) return null
  return to > from ? 'bottom' : 'top'
}
</script>

<template>
  <article>
    <PageHeader title="管理自選群組" @back="emit('back')">
      <template #subtitle>{{ groups.length }} / {{ MAX_GROUPS }} 個群組</template>
    </PageHeader>
    <ul ref="listEl" class="border-t">
      <template v-for="(group, index) in groups" :key="group.id">
        <li v-if="deletion.pending.value?.groupId === group.id" class="border-b px-3 py-2">
          <InlineConfirm
            :message="deletion.pending.value.message"
            confirm-label="刪除群組"
            @confirm="settleDeletion(index, true)"
            @cancel="settleDeletion(index, false)"
          />
        </li>
        <li
          v-else
          tabindex="0"
          :draggable="editingId === null"
          :aria-label="`${group.name}，${group.items.length} 檔，按 Enter 管理商品`"
          :class="
            cn(
              'group relative flex h-11 cursor-default items-center gap-2 border-b pr-2 pl-1 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-offset-[-2px]',
              dragFrom === index && 'opacity-50',
            )
          "
          @click="editingId !== group.id && open(group.id)"
          @keydown.enter.self="open(group.id)"
          @keydown.alt.up.prevent="moveByKey($event, index, -1)"
          @keydown.alt.down.prevent="moveByKey($event, index, 1)"
          @keydown.f2.self.prevent="startRename(group)"
          @keydown.delete.self.prevent="canDelete && deletion.request(group.id)"
          @dragstart="dragFrom = index"
          @dragover.prevent="dragFrom !== null && (dropAt = index)"
          @drop="onDrop"
          @dragend="dragFrom = dropAt = null"
        >
          <span
            v-if="edgeOf(index)"
            class="absolute inset-x-0 h-0.5 bg-ring"
            :class="edgeOf(index) === 'top' ? '-top-px' : '-bottom-px'"
          />
          <GripVertical
            class="size-4 shrink-0 cursor-grab text-subtle-foreground"
            aria-hidden="true"
          />
          <div class="min-w-0 flex-1">
            <input
              v-if="editingId === group.id"
              ref="input"
              v-model="draft"
              :maxlength="MAX_GROUP_NAME_LENGTH"
              aria-label="群組名稱"
              class="h-7 w-full max-w-48 rounded-md border border-ring bg-surface px-2 text-sm outline-none"
              @click.stop
              @keydown.enter.stop="commitRename"
              @keydown.esc.prevent="editingId = null"
              @blur="commitRename"
            />
            <template v-else>
              <Tooltip :text="group.name">
                <div class="truncate text-sm font-medium">{{ group.name }}</div>
              </Tooltip>
              <div class="text-2xs text-subtle-foreground">
                {{ group.items.length }} 檔<template v-if="group.id === activeId">
                  · 目前群組</template
                >
              </div>
            </template>
          </div>
          <Tooltip text="重新命名">
            <button
              type="button"
              tabindex="-1"
              :aria-label="`重新命名「${group.name}」`"
              class="grid size-7 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-background hover:text-foreground"
              @click.stop="startRename(group)"
            >
              <Pencil class="size-3.5" />
            </button>
          </Tooltip>
          <Tooltip :text="canDelete ? '刪除' : '至少要保留一個群組'">
            <button
              type="button"
              tabindex="-1"
              :disabled="!canDelete"
              :aria-label="`刪除「${group.name}」`"
              class="grid size-7 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-danger-soft hover:text-danger disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-subtle-foreground"
              @click.stop="deletion.request(group.id)"
            >
              <Trash2 class="size-3.5" />
            </button>
          </Tooltip>
          <ChevronRight class="size-3.5 shrink-0 text-subtle-foreground" aria-hidden="true" />
        </li>
      </template>
    </ul>
    <button
      type="button"
      :disabled="groups.length >= MAX_GROUPS"
      class="flex h-11 w-full items-center gap-2 px-3 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
      @click="addGroup"
    >
      <Plus class="size-4" />新增群組
    </button>
    <!-- Each hint stays on one line; the text wraps only between them. -->
    <p class="flex flex-wrap gap-x-1.5 border-t px-3 py-3 text-2xs text-subtle-foreground">
      <span class="whitespace-nowrap">點一下群組管理裡面的商品 ·</span>
      <span class="whitespace-nowrap">拖曳或 Alt+↑↓ 排序 ·</span>
      <span class="whitespace-nowrap">F2 改名 ·</span>
      <span class="whitespace-nowrap">Delete 刪除</span>
    </p>
  </article>
</template>
