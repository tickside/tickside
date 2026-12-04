<script setup lang="ts">
import { Ellipsis, PanelRight, PanelTop, TriangleAlert } from '@lucide/vue'
import {
  computed,
  defineAsyncComponent,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  watch,
} from 'vue'

import { AboutPage } from '@/features/about'
import PinnedStrip from '@/features/market-overview/PinnedStrip.vue'
import { InstrumentDetail } from '@/features/instrument-detail'
import { RankingsPanel, SectorPage, SectorsPanel } from '@/features/market'
import { InstrumentSearch } from '@/features/search'
import { GroupsPage } from '@/features/watchlist'
import WatchlistPanel from '@/features/watchlist/WatchlistPanel.vue'
import type { InstrumentId } from '@/domain/instrument'
import { switchSurface, type Surface } from '@/platform/surface-switch'
import {
  watchHandoff,
  watchPendingInstrument,
  writeHandoff,
} from '@/platform/user-data/navigation-storage'
import { useDataStatus } from '@/queries/status'
import { useUi } from '@/stores/ui'
import { cn } from '@/ui/cn'
import { PAGE_SEARCH } from '@/ui/page/search-key'
import ToastHost from '@/ui/toast/ToastHost.vue'

import { bindNavigationInputs, createNavigation, parsePages } from './navigation'

// reka's menu stays out of the first load; the placeholder has the trigger's footprint.
const FooterMenu = defineAsyncComponent({
  loader: () => import('./FooterMenu.vue'),
  loadingComponent: () =>
    h('span', { class: 'grid size-6 place-items-center text-subtle-foreground' }, [
      h(Ellipsis, { class: 'size-3.5' }),
    ]),
  delay: 0,
})

const props = defineProps<{ surface: Surface }>()

// Navigation (ADR 0008): a section chosen in the footer, plus a stack of pages on top of it.
const SECTIONS = [
  { id: 'watchlist', label: '自選' },
  { id: 'sectors', label: '類股' },
  { id: 'rankings', label: '排行' },
] as const
type SectionId = (typeof SECTIONS)[number]['id']

const ui = useUi()
const section = computed<SectionId>(
  () => SECTIONS.find((s) => s.id === ui.state.value.section)?.id ?? 'watchlist',
)
const nav = createNavigation()
const top = nav.top

const openInstrument = (id: InstrumentId) => nav.push({ kind: 'instrument', id })
function selectSection(id: SectionId) {
  nav.reset()
  ui.set('section', id)
}

onMounted(() => onBeforeUnmount(bindNavigationInputs(nav)))
// A clicked alert notification asks the next (or already open) page to show its instrument.
onBeforeUnmount(watchPendingInstrument(openInstrument))

// Search: always shown over a section; on a pushed page it is folded into the header's button
// (or `/`) to give the page the height, and folds away again when it loses focus.
const searchOpen = ref(false)
const search = ref<{ focus: () => void } | null>(null)
// Only the instrument detail page folds the bar: its chart needs the height (ADR 0010); the
// other pushed pages are lists and keep search where it always is.
const searchFolded = computed(() => top.value?.kind === 'instrument' && !searchOpen.value)
const showSearch = computed(() => !searchFolded.value)
function openSearch() {
  searchOpen.value = true
  void nextTick(() => search.value?.focus())
}
// The search chunk may still be loading when it is opened: focus it once it arrives.
watch(search, (component) => searchOpen.value && component?.focus())
watch(top, () => (searchOpen.value = false))
provide(PAGE_SEARCH, { folded: searchFolded, open: openSearch })

function onSlash(event: KeyboardEvent) {
  if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
  const target = event.target
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return
  event.preventDefault()
  openSearch()
}
onMounted(() => window.addEventListener('keydown', onSlash))
onBeforeUnmount(() => window.removeEventListener('keydown', onSlash))

// Popup ⇄ side panel: the other surface is a new page, so it is handed the open pages and the
// scroll position and continues from there. The write is not awaited: opening the side panel
// must happen within the click's user gesture.
const main = ref<HTMLElement>()
function switchTo(surface: Surface) {
  void writeHandoff(props.surface, { pages: nav.stack.value, scroll: main.value?.scrollTop ?? 0 })
  void switchSurface(surface)
}
onBeforeUnmount(
  watchHandoff(props.surface, (state) => {
    if (typeof state !== 'object' || state === null) return
    const pages = 'pages' in state ? parsePages(state.pages) : []
    if (pages.length > 0) nav.restore(pages)
    const scroll = 'scroll' in state && typeof state.scroll === 'number' ? state.scroll : 0
    // Best effort: the page's content has to render (and lazy chunks load) first.
    if (scroll > 0) setTimeout(() => main.value?.scrollTo({ top: scroll }), 400)
  }),
)

const status = useDataStatus()
const timeFormat = new Intl.DateTimeFormat('zh-TW', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})
const statusText = computed(() => {
  const { updatedAt, failing } = status.value
  if (!updatedAt) return failing ? '無法取得報價' : ''
  const time = timeFormat.format(updatedAt)
  return failing ? `連線失敗 ${time}` : `${time} 更新`
})
</script>

<template>
  <div
    class="flex flex-col bg-background"
    :class="props.surface === 'popup' ? 'h-[560px] w-[400px]' : 'h-screen w-full'"
  >
    <header v-if="showSearch" class="shrink-0 px-3 pt-3 pb-2">
      <InstrumentSearch ref="search" @open="openInstrument" @blur="searchOpen = false" />
    </header>
    <div class="relative min-h-0 flex-1">
      <main ref="main" class="h-full overflow-y-auto">
        <InstrumentDetail
          v-if="top?.kind === 'instrument'"
          :key="top.id"
          :instrument-id="top.id"
          @back="nav.back()"
        />
        <SectorPage
          v-else-if="top?.kind === 'sector'"
          :key="top.sector.id"
          :sector="top.sector"
          @back="nav.back()"
          @open="openInstrument"
        />
        <GroupsPage
          v-else-if="top?.kind === 'groups'"
          @back="nav.back()"
          @open="selectSection('watchlist')"
        />
        <AboutPage v-else-if="top?.kind === 'about'" @back="nav.back()" />
        <template v-else>
          <PinnedStrip @open="openInstrument" />
          <WatchlistPanel
            v-if="section === 'watchlist'"
            @open="openInstrument"
            @manage="nav.push({ kind: 'groups' })"
          />
          <SectorsPanel
            v-else-if="section === 'sectors'"
            @select="nav.push({ kind: 'sector', sector: $event })"
          />
          <RankingsPanel v-else @open="openInstrument" />
        </template>
      </main>
      <ToastHost />
    </div>
    <footer class="flex h-9 shrink-0 items-center gap-2 border-t px-1.5 text-2xs">
      <nav class="flex items-center gap-0.5" aria-label="區塊">
        <button
          v-for="s in SECTIONS"
          :key="s.id"
          type="button"
          :aria-current="s.id === section && !top ? 'page' : undefined"
          :class="
            cn(
              'h-6 rounded-md px-2.5 text-xs transition-colors',
              s.id === section
                ? 'bg-accent font-medium text-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )
          "
          @click="selectSection(s.id)"
        >
          {{ s.label }}
        </button>
      </nav>
      <!-- The warning hue goes on the icon: as 11 px text it is 2.7:1 on the light background. -->
      <span
        class="flex min-w-0 flex-1 items-center justify-end gap-1 truncate"
        :class="status.failing ? 'text-foreground' : 'text-subtle-foreground'"
        role="status"
        :title="status.failing ? '連線失敗，畫面上是最後一次成功取得的資料' : undefined"
      >
        <TriangleAlert
          v-if="status.failing"
          class="size-3 shrink-0 text-warning"
          aria-hidden="true"
        />
        <span class="truncate">{{ statusText }}</span>
      </span>
      <FooterMenu @groups="nav.push({ kind: 'groups' })" @about="nav.push({ kind: 'about' })" />
      <button
        type="button"
        :aria-label="props.surface === 'popup' ? '在側邊欄開啟' : '改回彈出視窗'"
        :title="props.surface === 'popup' ? '在側邊欄開啟' : '改回彈出視窗'"
        class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
        @click="switchTo(props.surface === 'popup' ? 'sidepanel' : 'popup')"
      >
        <PanelRight v-if="props.surface === 'popup'" class="size-3.5" />
        <PanelTop v-else class="size-3.5" />
      </button>
    </footer>
  </div>
</template>
