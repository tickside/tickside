<script setup lang="ts">
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowDownUp,
  ArrowUp,
  ArrowUpToLine,
  BetweenHorizontalStart,
  Check,
  ChevronDown,
  ClipboardCopy,
  ClipboardPaste,
  Ellipsis,
  FolderInput,
  GripVertical,
  Minus,
  Trash2,
  TriangleAlert,
  X,
} from '@lucide/vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  ref,
  shallowRef,
  watch,
} from 'vue'

import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { MAX_ITEMS_PER_GROUP, moveItemsBefore, type WatchlistGroup } from '@/domain/watchlist'
import { useUsTickers } from '@/queries/directory'
import { useKnownNames } from '@/queries/known-names'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'
import { leftArea } from '@/ui/instrument-drag'
import Skeleton from '@/ui/loading/Skeleton.vue'
import PageHeader from '@/ui/page/PageHeader.vue'
import { toast } from '@/ui/toast/toast'
import Tooltip from '@/ui/tooltip/Tooltip'

import {
  moveBefore,
  moveQuietly,
  moveToBottom,
  moveToTop,
  removeItems,
  sortGroup,
  transferItems,
} from './batch-actions'
import { MENU_CONTENT, MENU_ITEM, type ItemAction } from './group-item-menu'
import {
  codesText,
  countLabel,
  edgeScrollSpeed,
  exactUsMatch,
  extendTo,
  focusAfterRemoval,
  itemLabel,
  NO_SELECTION,
  nudge,
  pruneSelection,
  selectAll,
  selectedInOrder,
  selectRange,
  SORT_LABEL,
  targetsOf,
  toggleOne,
  type Selection,
  type SortKey,
} from './group-items'
import GroupSwitcher from './GroupSwitcher.vue'
import TransferItems from './TransferItems.vue'

/**
 * One group's items, for arranging rather than watching: compact rows (code, name, market; no
 * quotes, no polling), multi-select, and every way to move rows — drag (scrolling at the edges),
 * Alt+↑↓ / Alt+Home / Alt+End, each row's 上移 / 下移, or select rows, scroll to a row
 * and 移到這檔前面. Anything that sends rows out of view, out of the group or into another group
 * toasts with 復原 (batch-actions.ts).
 *
 * An action started from a row acts on the whole selection when that row is selected, otherwise
 * on the row alone (`targetsOf`).
 */
const props = defineProps<{ groupId: string }>()
const emit = defineEmits<{ back: []; import: [groupId: string]; switch: [groupId: string] }>()

const GroupItemMenu = defineAsyncComponent(() => import('./GroupItemMenu.vue'))

const watchlist = useWatchlist()
const group = computed(() => watchlist.groups.value?.find((g) => g.id === props.groupId))
const items = computed<readonly InstrumentId[]>(() => group.value?.items ?? [])
const isCurrent = computed(() => watchlist.activeGroup.value?.id === props.groupId)
// The group being managed becomes the current one, so the search box above adds to it (as
// opening a group from the old management page did).
watch(
  () => group.value?.id,
  (id) => {
    if (id && !isCurrent.value) watchlist.setActiveGroup(id)
  },
  { immediate: true },
)
const hasOthers = computed(() => (watchlist.groups.value?.length ?? 0) > 1)

// --- Names -------------------------------------------------------------------------------------

const names = useKnownNames(true)
// The local list has no US stocks: one never quoted here is named by Yahoo's ticker lookup (one
// request each, the answers the search and the paste box keep for an hour).
const US_LOOKUP_CAP = 30
const unnamedUs = computed(() =>
  items.value
    .filter((id) => venueOf(id) === 'us' && !names.nameOf(id))
    .map((id) => itemLabel(id).code)
    .slice(0, US_LOOKUP_CAP),
)
const usAnswers = useUsTickers(unnamedUs)
function usNameOf(id: InstrumentId): string | undefined {
  if (venueOf(id) !== 'us') return undefined
  const ticker = itemLabel(id).code
  const answer = usAnswers.value.get(ticker)
  return answer?.status === 'done' ? exactUsMatch(ticker, answer.results)?.name : undefined
}
const labels = computed(
  () => new Map(items.value.map((id) => [id, itemLabel(id, names.nameOf(id) ?? usNameOf(id))])),
)
const labelOf = (id: InstrumentId) => labels.value.get(id) ?? itemLabel(id)
/** The name a toast uses: the name, or the code when the name is not known. */
const displayName = (id: InstrumentId) => labelOf(id).name || labelOf(id).code
const isTaiwan = (id: InstrumentId) => venueOf(id) === 'tse' || venueOf(id) === 'otc'
/** Taiwan names come from the securities list; until it loads, those names are placeholders. */
const namesLoading = computed(() => names.directory.isPlaceholderData.value)
const namesMissing = computed(
  () =>
    names.directory.isError.value && items.value.some((id) => isTaiwan(id) && !labelOf(id).name),
)

// --- Selection and focus -----------------------------------------------------------------------

const selection = shallowRef<Selection>(NO_SELECTION)
watch(items, (now) => (selection.value = pruneSelection(selection.value, now)))
watch(
  () => props.groupId,
  () => (selection.value = NO_SELECTION),
)
const selected = computed(() => selectedInOrder(selection.value, items.value))
const allSelected = computed(
  () => items.value.length > 0 && selected.value.length === items.value.length,
)

/** The row that holds the list's one tab stop (roving tabindex). */
const focusedId = ref<InstrumentId | null>(null)
const tabStop = computed(() =>
  focusedId.value !== null && items.value.includes(focusedId.value)
    ? focusedId.value
    : items.value[0],
)
const rowEls = new Map<InstrumentId, HTMLElement>()
const setRowEl = (id: InstrumentId) => (el: unknown) => {
  if (el instanceof HTMLElement) rowEls.set(id, el)
  else rowEls.delete(id)
}

async function focusRow(id: InstrumentId | null | undefined, { scroll = true } = {}) {
  if (!id) return
  focusedId.value = id
  await nextTick()
  const el = rowEls.get(id)
  el?.focus({ preventScroll: true })
  if (scroll) el?.scrollIntoView?.({ block: 'nearest' })
}

/**
 * Where focus goes once rows have moved or left: with the keyboard it follows the row it was on
 * (`follow`); after a click it stays where the pointer is, on whichever row now holds that
 * place, so the list does not jump. Only when the clicked control itself went away does focus
 * need placing at all.
 */
async function settleFocus(follow: InstrumentId | null, keepIndex: number) {
  if (menuFocus.deferring) {
    menuFocus.pending = () => void settleFocus(follow, keepIndex)
    return
  }
  await nextTick()
  if (follow) return focusRow(follow)
  const active = document.activeElement
  if (active && active !== document.body && active.isConnected) return
  const at = items.value[Math.min(keepIndex, items.value.length - 1)]
  if (at) void focusRow(at, { scroll: false })
}

function toggleAll() {
  selection.value = allSelected.value ? NO_SELECTION : selectAll(items.value)
}

function onRowClick(event: MouseEvent, id: InstrumentId) {
  selection.value = event.shiftKey
    ? selectRange(selection.value, items.value, id)
    : toggleOne(selection.value, id)
  focusedId.value = id
}

// --- Actions -----------------------------------------------------------------------------------

/**
 * Runs an action on the rows `from` stands for (the selection when it is selected; the selection
 * itself for the toolbar, `from` = null). `byKey`: focus follows the moved row.
 */
/**
 * Focus after a row menu's action waits until the menu has closed (`settled`): until then its
 * focus scope would take focus back. Without a placement of its own, focus returns to the row.
 */
const menuFocus: { deferring: boolean; pending: (() => void) | null } = {
  deferring: false,
  pending: null,
}

function runFromMenu(action: ItemAction, from: InstrumentId, byKey: boolean) {
  menuFocus.pending = () => {
    if (rowEls.has(from)) void focusRow(from, { scroll: false })
  }
  menuFocus.deferring = true
  try {
    run(action, from, byKey)
  } finally {
    menuFocus.deferring = false
  }
}

function onMenuSettled() {
  const place = menuFocus.pending
  menuFocus.pending = null
  place?.()
}

function run(action: ItemAction, from: InstrumentId | null, byKey = false) {
  const before = items.value
  const targets = from ? targetsOf(selection.value, before, from) : selected.value
  if (targets.length === 0) return
  const what = countLabel(targets, displayName)
  const focus = focusedId.value
  const keepIndex = Math.max(before.indexOf(focus ?? targets[0]!), 0)
  const follow = byKey ? (focus && targets.includes(focus) ? focus : targets[0]!) : null
  switch (action.kind) {
    case 'top':
      moveToTop(props.groupId, targets, what)
      return void settleFocus(follow, keepIndex)
    case 'bottom':
      moveToBottom(props.groupId, targets, what)
      return void settleFocus(follow, keepIndex)
    case 'before': {
      if (!from) return
      const block = selected.value
      moveBefore(props.groupId, block, from, countLabel(block, displayName), displayName(from))
      return void settleFocus(byKey ? block[0]! : null, keepIndex)
    }
    case 'copy-codes':
      return void copyCodes(targets)
    case 'remove':
    case 'transfer': {
      const done =
        action.kind === 'remove'
          ? removeItems(props.groupId, targets, what)
          : transferItems(props.groupId, action.toId, targets, action.move, what)
      if (!done || (action.kind === 'transfer' && !action.move)) return
      const next = focusAfterRemoval(before, new Set(targets), focus ?? targets[0]!)
      return void settleFocus(byKey ? next : null, keepIndex)
    }
  }
}

function onNudge(id: InstrumentId, step: -1 | 1, byPointer = false) {
  const targets = targetsOf(selection.value, items.value, id)
  const order = nudge(items.value, new Set(targets), step)
  const moved = moveQuietly(
    props.groupId,
    () => watchlist.reorder(order, props.groupId),
    targets,
    countLabel(targets, displayName),
  )
  if (!byPointer) return void focusRow(id)
  // From the row's 上移 / 下移 the rows move and the list stays put, so the move is seen; the
  // moved rows are marked for a moment (the pointer is now over the neighbour, which shows the
  // hover), and kept in view. Focus is left alone: the clicked button moved with its row.
  if (moved) void markMoved(targets, id)
}

/** Rows a pointer nudge just moved, marked until {@link MOVED_MARK_MS} after the last one. */
const justMoved = shallowRef<ReadonlySet<InstrumentId>>(new Set())
const MOVED_MARK_MS = 900
let movedTimer: ReturnType<typeof setTimeout> | undefined
async function markMoved(ids: readonly InstrumentId[], id: InstrumentId) {
  justMoved.value = new Set(ids)
  clearTimeout(movedTimer)
  movedTimer = setTimeout(() => (justMoved.value = new Set()), MOVED_MARK_MS)
  await nextTick()
  rowEls.get(id)?.scrollIntoView?.({ block: 'nearest' })
}
onBeforeUnmount(() => clearTimeout(movedTimer))

async function copyCodes(ids: readonly InstrumentId[]) {
  try {
    await navigator.clipboard.writeText(codesText(ids))
    toast(`已複製 ${ids.length} 檔的代號，一行一檔`)
  } catch {
    toast('無法寫入剪貼簿', { tone: 'warning' })
  }
}

function sortBy(key: SortKey) {
  sortGroup(props.groupId, key, (id) => labelOf(id).name)
}

// --- Keyboard ----------------------------------------------------------------------------------

function onRowKeydown(event: KeyboardEvent, id: InstrumentId, index: number) {
  if (event.target !== event.currentTarget) return
  const { key, altKey, shiftKey } = event
  const handled = () => event.preventDefault()
  if (altKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
    handled()
    return onNudge(id, key === 'ArrowUp' ? -1 : 1)
  }
  if (altKey && (key === 'Home' || key === 'End')) {
    handled()
    return run({ kind: key === 'Home' ? 'top' : 'bottom' }, id, true)
  }
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    handled()
    const to = items.value[index + (key === 'ArrowUp' ? -1 : 1)]
    if (!to) return
    if (shiftKey) selection.value = extendTo(selection.value, id, to)
    return void focusRow(to)
  }
  if (key === 'Home' || key === 'End') {
    handled()
    return void focusRow(key === 'Home' ? items.value[0] : items.value.at(-1))
  }
  if (key === ' ' || key === 'Enter') {
    handled()
    selection.value = shiftKey
      ? selectRange(selection.value, items.value, id)
      : toggleOne(selection.value, id)
    return
  }
  if (key === 'Delete' || key === 'Backspace') {
    handled()
    return run({ kind: 'remove' }, id, true)
  }
  if (key === 'ContextMenu' || (shiftKey && key === 'F10')) {
    handled()
    openMenu(id, event.currentTarget as HTMLElement, 'end', true)
  }
}

const isTextField = (target: EventTarget | null) =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement

/** Page-wide keys: Ctrl/⌘+A selects every row; Esc clears a selection before it goes back. */
function onPageKeydown(event: KeyboardEvent) {
  if (isTextField(event.target) || event.defaultPrevented) return
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
    event.preventDefault()
    selection.value = selectAll(items.value)
  } else if (event.key === 'Escape' && selection.value.ids.size > 0) {
    // Not handled by an open menu (reka would have prevented it): the selection is innermost.
    if (document.querySelector('[data-dismissable-layer]')) return
    event.preventDefault()
    selection.value = NO_SELECTION
  }
}

// --- Row menu ----------------------------------------------------------------------------------

interface OpenMenu {
  id: InstrumentId
  reference: Element | { getBoundingClientRect: () => DOMRect }
  align: 'start' | 'end'
  returnFocus: HTMLElement | null
  /** Opened from the keyboard: focus follows a moved row, as with the shortcuts. */
  byKey: boolean
}
const menu = shallowRef<OpenMenu | null>(null)

function openMenu(
  id: InstrumentId,
  reference: OpenMenu['reference'],
  align: 'start' | 'end',
  byKey = false,
) {
  focusedId.value = id
  menu.value = { id, reference, align, returnFocus: rowEls.get(id) ?? null, byKey }
}

/** "把選取的 3 檔" in a selected row's button labels: those act on the whole selection. */
function menuTitleFor(id: InstrumentId) {
  const count = selection.value.ids.size
  return selection.value.ids.has(id) && count > 1 ? `把選取的 ${count} 檔` : ''
}

function openMenuAt(event: MouseEvent, id: InstrumentId) {
  const { clientX: x, clientY: y } = event
  openMenu(id, { getBoundingClientRect: () => new DOMRect(x, y, 0, 0) }, 'start')
}

const menuTitle = computed(() => {
  const id = menu.value?.id
  if (!id) return ''
  const targets = targetsOf(selection.value, items.value, id)
  return targets.length > 1 ? `已選 ${targets.length} 檔` : displayName(id)
})
/** The row's name when the menu can move the selection in front of it (it is not selected). */
const menuInsertBefore = computed(() => {
  const id = menu.value?.id
  if (!id || selection.value.ids.has(id) || selection.value.ids.size === 0) return undefined
  return displayName(id)
})

// --- Drag and drop -----------------------------------------------------------------------------

// Native drag and drop, as in the watchlist table. Dragging a selected row drags the selection.
const dragIds = shallowRef<readonly InstrumentId[] | null>(null)
/** Where the drop would land: in front of this id, `null` = the end, `undefined` = nowhere. */
const dropBefore = ref<InstrumentId | null | undefined>(undefined)
/** The row whose 移到這檔前面 is under the pointer: its top edge previews the landing spot. */
const insertHover = ref<InstrumentId | null>(null)
const ghost = ref<HTMLElement>()
const listEl = ref<HTMLElement>()
const toolbarEl = ref<HTMLElement>()

function onDragStart(event: DragEvent, id: InstrumentId) {
  const ids = targetsOf(selection.value, items.value, id)
  dragIds.value = ids
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    // Dropped into a text field elsewhere it is the codes, one per line.
    event.dataTransfer.setData('text/plain', codesText(ids))
    if (ids.length > 1 && ghost.value) {
      ghost.value.textContent = `${countLabel(ids, displayName)}`
      event.dataTransfer.setDragImage(ghost.value, 12, 14)
    }
  }
  startEdgeScroll()
}

function onDragOver(event: DragEvent, id: InstrumentId, index: number) {
  const ids = dragIds.value
  if (!ids || !group.value) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const before = event.clientY < rect.top + rect.height / 2 ? id : (items.value[index + 1] ?? null)
  // A spot that would change nothing shows no line.
  // (`moveItemsBefore` returns the same group when nothing moves; it never mutates it.)
  const current = group.value as WatchlistGroup
  const unchanged = moveItemsBefore(current, ids, before) === current
  dropBefore.value = unchanged ? undefined : before
}

function onDrop() {
  const ids = dragIds.value
  const before = dropBefore.value
  if (ids && before !== undefined) {
    moveQuietly(
      props.groupId,
      () => watchlist.moveManyBefore(ids, before, props.groupId),
      ids,
      countLabel(ids, displayName),
    )
    focusedId.value = ids[0]!
  }
  onDragEnd()
}

function onDragEnd() {
  dragIds.value = null
  dropBefore.value = undefined
  stopEdgeScroll()
}

/** The landing line: the top edge of the row it lands in front of, or the last row's bottom. */
function edgeOf(id: InstrumentId, index: number): 'top' | 'bottom' | null {
  if (insertHover.value === id) return 'top'
  const before = dropBefore.value
  if (before === undefined) return null
  if (before === id) return 'top'
  return before === null && index === items.value.length - 1 ? 'bottom' : null
}

// Scrolling at the edges while dragging. `dragover` keeps firing while the pointer rests, so the
// speed is refreshed from it; a pointer that left the window stops sending them, so the scroll
// stops shortly after the last one.
let speed = 0
let lastOver = 0
let frame = 0
const scroller = () => listEl.value?.closest('main') ?? null

function onAnyDragOver(event: DragEvent) {
  const main = scroller()
  if (!main || !dragIds.value) return
  const top = toolbarEl.value?.getBoundingClientRect().bottom ?? main.getBoundingClientRect().top
  speed = edgeScrollSpeed(event.clientY, top, main.getBoundingClientRect().bottom)
  lastOver = performance.now()
  if (speed !== 0 && !frame) frame = requestAnimationFrame(scrollFrame)
}

function scrollFrame(now: number) {
  frame = 0
  const main = scroller()
  if (!main || speed === 0 || !dragIds.value || now - lastOver > 200) return
  main.scrollTop += speed
  frame = requestAnimationFrame(scrollFrame)
}

function startEdgeScroll() {
  document.addEventListener('dragover', onAnyDragOver)
}
function stopEdgeScroll() {
  document.removeEventListener('dragover', onAnyDragOver)
  cancelAnimationFrame(frame)
  frame = 0
  speed = 0
}
onBeforeUnmount(stopEdgeScroll)

// --- View --------------------------------------------------------------------------------------

const toolButton =
  'inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground disabled:pointer-events-none disabled:opacity-50'
const toolIcon =
  'grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground'
const rowButton =
  'grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-background hover:text-foreground'
const SORT_KEYS: SortKey[] = ['code', 'name', 'market']

/** The row's hover: the name in full (it truncates, and the row's actions cover its end). */
function rowTitle(id: InstrumentId) {
  const { name, code, market } = labelOf(id)
  return `${name ? `${name} ` : ''}${code} · ${market}\n點一下選取 · 拖曳調整順序 · 右鍵更多動作`
}

const hints = computed(() => [
  '點一下選取，Shift 連選 ·',
  '拖曳或 Alt+↑↓ 排序 ·',
  'Alt+Home／End 移到頭尾 ·',
  hasOthers.value ? 'Delete 移出 ·' : 'Delete 移出',
  ...(hasOthers.value ? ['選取後可以移到其他群組'] : []),
])
</script>

<template>
  <article @keydown="onPageKeydown">
    <PageHeader :title="group?.name ?? '群組'" @back="emit('back')">
      <template v-if="group" #title>
        <GroupSwitcher :group-id="group.id" :name="group.name" @switch="emit('switch', $event)" />
      </template>
      <template v-if="group" #subtitle>
        {{ items.length }} / {{ MAX_ITEMS_PER_GROUP }} 檔<template v-if="isCurrent">
          · 目前群組</template
        >
      </template>
    </PageHeader>

    <p v-if="!group" class="border-t px-3 py-8 text-center text-xs text-muted-foreground">
      找不到這個群組，可能已經在其他地方刪除。
    </p>

    <template v-else>
      <div
        ref="toolbarEl"
        class="sticky top-[var(--page-header-height,0px)] z-[1] flex h-10 items-center gap-1 border-y bg-background pr-2 pl-1.75"
        role="toolbar"
        aria-label="群組裡的商品"
      >
        <Tooltip :text="allSelected ? '取消全選' : '全選（Ctrl+A）'">
          <button
            type="button"
            role="checkbox"
            :aria-checked="allSelected ? 'true' : selected.length > 0 ? 'mixed' : 'false'"
            :disabled="items.length === 0"
            aria-label="全選"
            class="grid size-6 shrink-0 place-items-center rounded-md hover:bg-accent disabled:opacity-50"
            @click="toggleAll"
          >
            <span
              :class="
                cn(
                  'grid size-3.5 place-items-center rounded-sm border',
                  selected.length > 0
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border-strong bg-background',
                )
              "
            >
              <Check v-if="allSelected" class="size-3" :stroke-width="3" />
              <Minus v-else-if="selected.length > 0" class="size-3" :stroke-width="3" />
            </span>
          </button>
        </Tooltip>
        <span
          class="min-w-0 flex-1 truncate text-xs"
          :class="selected.length > 0 ? 'font-medium text-foreground' : 'text-muted-foreground'"
          aria-live="polite"
        >
          {{ selected.length > 0 ? `已選 ${selected.length} 檔` : '全選' }}
        </span>

        <template v-if="selected.length === 0">
          <DropdownMenuRoot>
            <Tooltip text="依代號、名稱或市場排列一次">
              <DropdownMenuTrigger :class="toolButton" :disabled="items.length < 2">
                <ArrowDownUp class="size-3.5" />排列<ChevronDown
                  class="size-3.5 text-subtle-foreground"
                />
              </DropdownMenuTrigger>
            </Tooltip>
            <DropdownMenuPortal>
              <DropdownMenuContent
                align="end"
                :side-offset="4"
                :collision-padding="8"
                :class="MENU_CONTENT"
              >
                <p class="px-2 py-1 text-2xs text-subtle-foreground">排列一次，存成群組的順序</p>
                <DropdownMenuItem
                  v-for="key in SORT_KEYS"
                  :key="key"
                  :class="MENU_ITEM"
                  @select="sortBy(key)"
                >
                  依{{ SORT_LABEL[key] }}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
          <Tooltip text="貼上一串代號，預覽後整批加入">
            <button type="button" :class="toolButton" @click="emit('import', groupId)">
              <ClipboardPaste class="size-3.5" />貼上代號
            </button>
          </Tooltip>
          <Tooltip text="把整組的代號複製成文字，一行一檔">
            <button
              type="button"
              :class="toolButton"
              :disabled="items.length === 0"
              @click="copyCodes(items)"
            >
              <ClipboardCopy class="size-3.5" />複製代號
            </button>
          </Tooltip>
        </template>

        <template v-else>
          <Tooltip text="移到最上（Alt+Home）">
            <button
              type="button"
              :class="toolIcon"
              aria-label="移到最上"
              @click="run({ kind: 'top' }, null)"
            >
              <ArrowUpToLine class="size-3.5" />
            </button>
          </Tooltip>
          <Tooltip text="移到最下（Alt+End）">
            <button
              type="button"
              :class="toolIcon"
              aria-label="移到最下"
              @click="run({ kind: 'bottom' }, null)"
            >
              <ArrowDownToLine class="size-3.5" />
            </button>
          </Tooltip>
          <DropdownMenuRoot>
            <Tooltip text="移到或複製到其他群組，或複製代號">
              <DropdownMenuTrigger :class="toolButton">
                <FolderInput class="size-3.5" />群組<ChevronDown
                  class="size-3.5 text-subtle-foreground"
                />
              </DropdownMenuTrigger>
            </Tooltip>
            <DropdownMenuPortal>
              <DropdownMenuContent
                align="end"
                :side-offset="4"
                :collision-padding="8"
                :class="MENU_CONTENT"
              >
                <TransferItems
                  :group-id="groupId"
                  @transfer="run({ kind: 'transfer', ...$event }, null)"
                />
                <DropdownMenuItem :class="MENU_ITEM" @select="copyCodes(selected)">
                  <ClipboardCopy class="size-3.5" />複製代號
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
          <Tooltip text="移出群組（Delete）">
            <button
              type="button"
              :class="[toolButton, 'hover:bg-danger-soft hover:text-danger']"
              @click="run({ kind: 'remove' }, null)"
            >
              <Trash2 class="size-3.5" />移出
            </button>
          </Tooltip>
          <Tooltip text="取消選取（Esc）">
            <button
              type="button"
              :class="toolIcon"
              aria-label="取消選取"
              @click="selection = NO_SELECTION"
            >
              <X class="size-3.5" />
            </button>
          </Tooltip>
        </template>
      </div>

      <div
        v-if="items.length === 0"
        class="flex flex-col items-center gap-2 px-3 py-8 text-center text-xs text-muted-foreground"
      >
        <p>「{{ group.name }}」還沒有商品。</p>
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1 rounded-md border border-input px-3 text-xs text-foreground hover:bg-accent"
          @click="emit('import', groupId)"
        >
          <ClipboardPaste class="size-3.5" />貼上代號整批加入
        </button>
        <p v-if="isCurrent" class="text-2xs text-subtle-foreground">也可以用上方的搜尋加入</p>
      </div>

      <ul
        v-else
        ref="listEl"
        role="listbox"
        aria-multiselectable="true"
        :aria-label="`「${group.name}」的商品`"
        @dragleave="leftArea($event) && (dropBefore = undefined)"
      >
        <Tooltip v-for="(id, index) in items" :key="id" :text="rowTitle(id)">
          <li
            :ref="setRowEl(id)"
            role="option"
            :aria-selected="selection.ids.has(id)"
            :aria-label="`${labelOf(id).name || labelOf(id).code} ${labelOf(id).code} ${labelOf(id).market}`"
            :tabindex="id === tabStop ? 0 : -1"
            draggable="true"
            :class="
              cn(
                'group/row relative flex h-8 cursor-default scroll-mt-10 items-center gap-2 border-b pr-2 pl-3 select-none focus-visible:outline-offset-[-2px]',
                selection.ids.has(id)
                  ? 'bg-selected'
                  : 'transition-colors hover:bg-accent focus-visible:bg-accent',
                justMoved.has(id) &&
                  !selection.ids.has(id) &&
                  'bg-accent-raised shadow-[inset_2px_0_0_var(--ring)]',
                dragIds?.includes(id) && 'opacity-40',
                edgeOf(id, index) === 'top' && 'shadow-[inset_0_2px_0_var(--ring)]',
                edgeOf(id, index) === 'bottom' && 'shadow-[inset_0_-2px_0_var(--ring)]',
              )
            "
            @focusin="focusedId = id"
            @click="onRowClick($event, id)"
            @keydown="onRowKeydown($event, id, index)"
            @contextmenu.prevent="openMenuAt($event, id)"
            @dragstart="onDragStart($event, id)"
            @dragover="onDragOver($event, id, index)"
            @drop.prevent="onDrop"
            @dragend="onDragEnd"
          >
            <span
              aria-hidden="true"
              :class="
                cn(
                  'grid size-3.5 shrink-0 place-items-center rounded-sm border',
                  selection.ids.has(id)
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border-strong bg-background',
                )
              "
            >
              <Check v-if="selection.ids.has(id)" class="size-3" :stroke-width="3" />
            </span>
            <span class="w-16 shrink-0 truncate text-sm font-medium">{{ labelOf(id).code }}</span>
            <div class="min-w-0 flex-1 truncate text-sm">
              <Skeleton v-if="namesLoading && isTaiwan(id) && !labelOf(id).name" class="h-3 w-14" />
              <template v-else>{{ labelOf(id).name }}</template>
            </div>
            <!-- Hidden while the row's actions cover it, so it cannot show through mid-transition. -->
            <span
              :class="
                cn(
                  'shrink-0 text-2xs text-subtle-foreground group-hover/row:invisible group-focus-visible/row:invisible',
                  menu?.id === id && 'invisible',
                )
              "
              >{{ labelOf(id).market }}</span
            >
            <GripVertical
              class="size-3.5 shrink-0 cursor-grab text-subtle-foreground"
              aria-hidden="true"
            />
            <!-- Row actions overlay the market label on hover or focus: no width at rest. They start 2 px
               down, below where the landing line is drawn. -->
            <div
              :class="
                cn(
                  'invisible absolute top-0.5 right-7.5 bottom-0 flex items-center gap-0.5 bg-inherit pl-1 group-hover/row:visible group-focus-visible/row:visible',
                  menu?.id === id && 'visible',
                  dragIds && 'hidden',
                )
              "
            >
              <Tooltip
                v-if="selection.ids.size > 0 && !selection.ids.has(id)"
                :text="`把選取的 ${selection.ids.size} 檔移到${displayName(id)}前面`"
              >
                <button
                  type="button"
                  tabindex="-1"
                  class="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-xs text-muted-foreground hover:bg-background hover:text-foreground"
                  @mouseenter="insertHover = id"
                  @mouseleave="insertHover = null"
                  @click.stop="((insertHover = null), run({ kind: 'before' }, id))"
                >
                  <BetweenHorizontalStart class="size-3.5" />移到這檔前面
                </button>
              </Tooltip>
              <template v-else>
                <Tooltip :text="`${menuTitleFor(id)}上移（Alt+↑）`">
                  <button
                    type="button"
                    tabindex="-1"
                    :class="rowButton"
                    :aria-label="`${menuTitleFor(id)}上移`"
                    @click.stop="onNudge(id, -1, true)"
                  >
                    <ArrowUp class="size-3.5" />
                  </button>
                </Tooltip>
                <Tooltip :text="`${menuTitleFor(id)}下移（Alt+↓）`">
                  <button
                    type="button"
                    tabindex="-1"
                    :class="rowButton"
                    :aria-label="`${menuTitleFor(id)}下移`"
                    @click.stop="onNudge(id, 1, true)"
                  >
                    <ArrowDown class="size-3.5" />
                  </button>
                </Tooltip>
              </template>
              <Tooltip text="更多動作（右鍵）">
                <button
                  type="button"
                  tabindex="-1"
                  :class="[rowButton, menu?.id === id && 'bg-background text-foreground']"
                  aria-label="更多動作"
                  @click.stop="openMenu(id, $event.currentTarget as HTMLElement, 'end')"
                >
                  <Ellipsis class="size-3.5" />
                </button>
              </Tooltip>
            </div>
          </li>
        </Tooltip>
      </ul>

      <div class="space-y-1 px-3 py-3 text-2xs text-subtle-foreground">
        <p v-if="namesMissing" class="flex items-center gap-1">
          <TriangleAlert class="size-3 shrink-0 text-warning" aria-hidden="true" />
          沒有取得證券清單，部分台股的名稱沒有顯示
        </p>
        <!-- Each hint stays on one line; the text wraps only between them. -->
        <p v-if="items.length > 0" class="flex flex-wrap gap-x-1.5">
          <span v-for="hint in hints" :key="hint" class="whitespace-nowrap">{{ hint }}</span>
        </p>
      </div>
    </template>

    <!-- The drag image for several rows ("3 檔"); kept off-screen, it must be rendered. -->
    <div
      ref="ghost"
      aria-hidden="true"
      class="fixed top-0 -left-96 flex h-7 items-center rounded-md border bg-surface-raised px-2 text-xs font-medium shadow-lg"
    />

    <GroupItemMenu
      v-if="menu"
      :title="menuTitle"
      :group-id="groupId"
      :insert-before="menuInsertBefore"
      :reference="menu.reference"
      :align="menu.align"
      :return-focus="menu.returnFocus"
      @action="runFromMenu($event, menu.id, menu.byKey)"
      @close="menu = null"
      @settled="onMenuSettled"
    />
  </article>
</template>
