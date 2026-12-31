<script setup lang="ts">
import { Bell, Ellipsis, PanelRight, SquareTerminal, TriangleAlert } from '@lucide/vue'
import {
  computed,
  defineAsyncComponent,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  shallowRef,
  watch,
} from 'vue'

import { AboutPage } from '@/features/about'
import { SettingsPage, WorkSettingsPage } from '@/features/settings'
import { AlertEditor, AlertsPage } from '@/features/alerts'
import PinnedStrip from '@/features/market-overview/PinnedStrip.vue'
import { InstrumentDetail } from '@/features/instrument-detail'
import type { ScreenPeriod } from '@tickside/core/compute/screening/needs'
import {
  CmoneyGroupPage,
  GroupPage,
  RankingsPanel,
  SectorPage,
  SectorsPanel,
} from '@/features/market'
import { HoldingPage, HoldingsPanel, HoldingsSettingsPage, TradeEditor } from '@/features/holdings'
import { ScreenConditionsPage, ScreenPanel } from '@/features/screen'
import { InstrumentSearch } from '@/features/search'
import { GroupImportPage, GroupItemsPage, GroupsPage } from '@/features/watchlist'
import { useWorkAlias } from '@/features/watchlist/use-work-alias'
import WatchlistPanel from '@/features/watchlist/WatchlistPanel.vue'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import type { StockGroup } from '@tickside/core/domain/stock-groups'
import { switchSurface, type Surface } from '@/platform/surface-switch'
import {
  watchHandoff,
  watchPendingTarget,
  writeHandoff,
} from '@/platform/user-data/navigation-storage'
import { useDataStatus, useSkippedRowsNote } from '@/queries/status'
import { canOfferHint, countToday, REPEATS_FOR_HINT } from '@/domain/onboarding'
import { useAlertLog } from '@/stores/alert-log'
import { useOnboarding } from '@/stores/onboarding'
import { useSettings } from '@/stores/settings'
import { useUi } from '@/stores/ui'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'
import { PAGE_MEMORY } from '@/ui/page/page-memory'
import PageHeader from '@/ui/page/PageHeader.vue'
import { PAGE_SEARCH } from '@/ui/page/search-key'
import { isTextField } from '@/ui/text-field'
import { toast } from '@/ui/toast/toast'
import ToastHost from '@/ui/toast/ToastHost.vue'
import Tooltip from '@/ui/tooltip/Tooltip'
import TooltipHost from '@/ui/tooltip/TooltipHost.vue'

import { bindNavigationInputs, createNavigation, parsePages } from './navigation'
import { followVisits } from './visits'

// reka's menu stays out of the first load; the placeholder has the trigger's footprint.
const FooterMenu = defineAsyncComponent({
  loader: () => import('./FooterMenu.vue'),
  loadingComponent: () =>
    h('span', { class: 'grid size-6 place-items-center text-subtle-foreground' }, [
      h(Ellipsis, { class: 'size-3.5' }),
    ]),
  delay: 0,
})

// Work mode's terminal status line (stands in for the pinned strip), loaded only while it is on.
const TerminalStatus = defineAsyncComponent(() => import('@/features/watchlist/TerminalStatus.vue'))

// Onboarding (ADR 0023): its chunk loads only while the tour or a hint has something to show.
const OnboardingLayer = defineAsyncComponent(
  () => import('@/features/onboarding/OnboardingLayer.vue'),
)

const props = defineProps<{ surface: Surface }>()

// Navigation (ADR 0008): a section chosen in the footer, plus a stack of pages on top of it.
// `terminal`: the label in work mode's terminal theme (the usual one is its hover).
const SECTIONS = [
  { id: 'watchlist', label: '自選', terminal: 'watch' },
  { id: 'sectors', label: '類股', terminal: 'sect' },
  { id: 'screen', label: '選股', terminal: 'scan' },
  { id: 'rankings', label: '排行', terminal: 'rank' },
  { id: 'holdings', label: '帳務', terminal: 'acct' },
] as const
type SectionId = (typeof SECTIONS)[number]['id']

const ui = useUi()
const section = computed<SectionId>(
  () => SECTIONS.find((s) => s.id === ui.state.value.section)?.id ?? 'watchlist',
)
const nav = createNavigation()
const top = nav.top

// Work mode (DESIGN.md 低調模式): the terminal theme; the watchlist home is its disguise.
const settings = useSettings()
const working = computed(() => Boolean(settings.settings.value?.workMode))
/** The side panel's footer button (where the panel stays open all day); the popup has it in ⋯. */
function toggleWorkMode() {
  const on = !working.value
  settings.set('workMode', on)
  toast(on ? '已開啟低調模式' : '已關閉低調模式', {
    action: on ? { label: '細項設定', run: () => nav.push({ kind: 'work-settings' }) } : undefined,
  })
}
const terminalHome = computed(() => working.value && section.value === 'watchlist' && !top.value)

// workCoverAway: other pages are covered by the terminal watchlist while the pointer is outside
// the side panel (a moment after it leaves; gone at once when it returns). The cover mounts only
// then, so it costs nothing otherwise; while it shows, it polls as the watchlist page would.
const coverEnabled = computed(
  () =>
    props.surface === 'sidepanel' &&
    working.value &&
    Boolean(settings.settings.value?.workCoverAway),
)
const pointerAway = ref(false)
let awayTimer: ReturnType<typeof setTimeout> | undefined
function onPointerOut(event: MouseEvent) {
  if (event.relatedTarget !== null) return
  clearTimeout(awayTimer)
  awayTimer = setTimeout(() => (pointerAway.value = true), 400)
}
function onPointerOver() {
  clearTimeout(awayTimer)
  pointerAway.value = false
}
onMounted(() => {
  window.addEventListener('mouseout', onPointerOut)
  window.addEventListener('mouseover', onPointerOver)
})
onBeforeUnmount(() => {
  clearTimeout(awayTimer)
  window.removeEventListener('mouseout', onPointerOut)
  window.removeEventListener('mouseover', onPointerOver)
})
const covered = computed(() => coverEnabled.value && pointerAway.value && !terminalHome.value)

const openInstrument = (id: InstrumentId) => nav.push({ kind: 'instrument', id })
/**
 * From 選股: to the chart it was found on, in the same bars (the period stays, as a tag's does),
 * with the pattern that was looked for drawn.
 */
function openChart(id: InstrumentId, period: ScreenPeriod, pattern?: string) {
  ui.set('chartPeriod', period)
  nav.push({ kind: 'instrument', id, tab: 'technical', ...(pattern ? { pattern } : {}) })
}
const openGroup = (group: StockGroup) => nav.push({ kind: 'group', group })
/** 選股 over a stock's page is that section too, whichever the stock was opened from. */
const shownSection = computed<SectionId>(() =>
  nav.stack.value.some(({ kind }) => kind === 'screen') ? 'screen' : section.value,
)
const atSection = computed(() => !top.value || top.value.kind === 'screen')
function selectSection(id: SectionId) {
  // Already there: to its top, as tab bars do.
  if (id === shownSection.value && atSection.value) return main.value?.scrollTo({ top: 0 })
  nav.reset()
  ui.set('section', id)
}

onMounted(() => onBeforeUnmount(bindNavigationInputs(nav)))

// Every page scrolls in `main`, and is as it was left when it is come back to.
const main = ref<HTMLElement>()
const visits = followVisits(nav, { region: main, section, ui })
onBeforeUnmount(visits.stop)
provide(PAGE_MEMORY, () => nav.memory.value)
const openAlerts = () => nav.push({ kind: 'alerts' })
const watchlist = useWatchlist()
/**
 * A tab's 管理這個群組…: straight to its items; back returns to the watchlist. (The ⋯ menu's
 * 管理所有群組… opens the group list instead, from which an items page goes back to the list.)
 */
function manageCurrentGroup() {
  const groupId = watchlist.activeGroup.value?.id
  if (groupId) nav.push({ kind: 'group-items', groupId })
}
const editAlert = (alertId?: string, instrumentId?: InstrumentId) =>
  nav.push({ kind: 'alert-editor', alertId, instrumentId })
// A clicked alert notification asks the next (or already open) page to show its instrument, or
// the alerts page when it was about several.
onBeforeUnmount(
  watchPendingTarget((target) => (target === 'alerts' ? openAlerts() : openInstrument(target))),
)

// Alerts that fire while a page is open also show here (the history is the source).
const alertLog = useAlertLog()
// While work mode hides names, a toast names the security as the terminal watchlist does.
const workAlias = useWorkAlias(() => watchlist.activeGroup.value?.items ?? [])
onBeforeUnmount(
  alertLog.onArrival((added) => {
    if (top.value?.kind === 'alerts') return
    const [first] = added
    if (added.length === 1 && first && workAlias.hiding.value) {
      toast(`${workAlias.aliasOf(first.instrumentId)}: threshold`, {
        action: { label: 'open', run: () => openInstrument(first.instrumentId) },
      })
    } else if (added.length === 1 && first) {
      toast(`${first.name}：${first.condition}`, {
        action: { label: '查看', run: () => openInstrument(first.instrumentId) },
      })
    } else {
      toast(`${added.length} 則提醒通知`, { action: { label: '查看', run: openAlerts } })
    }
  }),
)

// Search: always shown over a section; on a pushed page it is folded into the header's button
// (or `/`) to give the page the height, and folds away again when it loses focus.
const searchOpen = ref(false)
const search = ref<{ focus: () => void } | null>(null)
// The instrument detail page folds the bar (its chart needs the height, ADR 0010), and so do
// the editors and 選股's conditions (not places to search from), and 選股 where it is come to from a
// detail page, as the bar would push the chart down on the way; list pages keep search where it is.
const searchFolded = computed(
  () =>
    (top.value?.kind === 'instrument' ||
      top.value?.kind === 'screen' ||
      top.value?.kind === 'screen-conditions' ||
      top.value?.kind === 'alert-editor' ||
      top.value?.kind === 'trade-editor') &&
    !searchOpen.value,
)
const showSearch = computed(() => !searchFolded.value)
function openSearch() {
  searchOpen.value = true
  void nextTick(() => search.value?.focus())
}
// The search chunk may still be loading when it is opened: focus it once it arrives.
watch(search, (component) => searchOpen.value && component?.focus())
watch(top, () => (searchOpen.value = false))
// A page that searches what is on it has the button and `/` to itself.
const pageSearch = shallowRef<(() => void) | null>(null)
provide(PAGE_SEARCH, { folded: searchFolded, open: openSearch, own: pageSearch })

function onSlash(event: KeyboardEvent) {
  if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
  if (isTextField(event.target)) return
  event.preventDefault()
  ;(pageSearch.value ?? openSearch)()
}
onMounted(() => window.addEventListener('keydown', onSlash))
onBeforeUnmount(() => window.removeEventListener('keydown', onSlash))

// Popup ⇄ side panel: the other surface is a new page, so it is handed the open pages and the
// scroll position and continues from there. The write is not awaited: opening the side panel
// must happen within the click's user gesture.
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
    if (scroll > 0) visits.scrollBack(() => scroll)
  }),
)

// Opening the popup again and again the same day is the side panel's cue; opening the side
// panel makes its hint pointless.
const onboarding = useOnboarding()
const showOnboarding = computed(
  () => onboarding.loaded.value && (!onboarding.state.value.tourDone || !!onboarding.hint.value),
)
onMounted(() => {
  if (props.surface === 'sidepanel') return onboarding.retire('side-panel')
  // Nothing is counted once the hint can no longer show (seen, or the tour still on).
  void Promise.all([ui.ready, onboarding.ready]).then(() => {
    if (!canOfferHint(onboarding.state.value, 'side-panel')) return
    const opens = countToday(ui.state.value.popupOpens, taipeiDate(new Date()))
    ui.set('popupOpens', opens)
    if (opens.count >= REPEATS_FOR_HINT) onboarding.offer('side-panel', 'side-panel')
  })
})

const status = useDataStatus()
// Rows a list left out (ADR 0022): the line's warning icon and hover say so.
const skippedNote = useSkippedRowsNote()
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
    <!-- Above the page: the results float over it, and a page's sticky header (z-10) comes later. -->
    <header
      v-if="showSearch"
      class="relative z-20 shrink-0 px-3 pt-3 pb-2"
      data-onboarding="tour-search"
    >
      <InstrumentSearch
        ref="search"
        @open="openInstrument"
        @open-group="openGroup"
        @blur="searchOpen = false"
      />
    </header>
    <div class="relative min-h-0 flex-1">
      <main ref="main" class="scroll-y h-full scroll-pt-[var(--page-header-height,0px)]">
        <InstrumentDetail
          v-if="top?.kind === 'instrument'"
          :key="top.id"
          :instrument-id="top.id"
          :start-tab="top.tab"
          :pattern="top.pattern"
          @leave-start-tab="
            nav.amend({
              kind: 'instrument',
              id: top.id,
              ...(top.pattern && { pattern: top.pattern }),
            })
          "
          @pick-pattern="
            nav.amend({
              kind: 'instrument',
              id: top.id,
              ...(top.tab && { tab: top.tab }),
              ...($event && { pattern: $event }),
            })
          "
          @screen="nav.push({ kind: 'screen' })"
          @back="nav.back()"
          @edit-alert="editAlert($event, $event ? undefined : top.id)"
          @all-alerts="openAlerts"
          @open-group="openGroup"
          @open-instrument="openInstrument"
        />
        <SectorPage
          v-else-if="top?.kind === 'sector'"
          :key="top.sector.id"
          :sector="top.sector"
          @back="nav.back()"
          @open="openInstrument"
        />
        <GroupPage
          v-else-if="top?.kind === 'group'"
          :key="`${top.group.kind}:${top.group.name}`"
          :group="top.group"
          @back="nav.back()"
          @open="openInstrument"
        />
        <CmoneyGroupPage
          v-else-if="top?.kind === 'cmoney-group'"
          :id="top.id"
          :key="top.id"
          :name="top.name"
          @back="nav.back()"
          @open="openInstrument"
        />
        <GroupsPage
          v-else-if="top?.kind === 'groups'"
          @back="nav.back()"
          @manage="nav.push({ kind: 'group-items', groupId: $event })"
        />
        <GroupItemsPage
          v-else-if="top?.kind === 'group-items'"
          :key="top.groupId"
          :group-id="top.groupId"
          @back="nav.back()"
          @import="nav.push({ kind: 'group-import', groupId: $event })"
          @switch="nav.replace({ kind: 'group-items', groupId: $event })"
        />
        <GroupImportPage
          v-else-if="top?.kind === 'group-import'"
          :key="top.groupId"
          :group-id="top.groupId"
          @back="nav.back()"
          @done="nav.back()"
        />
        <template v-else-if="top?.kind === 'screen'">
          <PageHeader class="pt-2" title="選股" @back="nav.back()" />
          <ScreenPanel @open="openChart" @conditions="nav.push({ kind: 'screen-conditions' })" />
        </template>
        <ScreenConditionsPage v-else-if="top?.kind === 'screen-conditions'" @back="nav.back()" />
        <AboutPage v-else-if="top?.kind === 'about'" @back="nav.back()" />
        <SettingsPage
          v-else-if="top?.kind === 'settings'"
          @back="nav.back()"
          @work="nav.push({ kind: 'work-settings' })"
        />
        <WorkSettingsPage v-else-if="top?.kind === 'work-settings'" @back="nav.back()" />
        <AlertsPage
          v-else-if="top?.kind === 'alerts'"
          @back="nav.back()"
          @edit="editAlert($event)"
          @open="openInstrument"
        />
        <AlertEditor
          v-else-if="top?.kind === 'alert-editor'"
          :key="`${top.alertId ?? ''}|${top.instrumentId ?? ''}`"
          :alert-id="top.alertId"
          :instrument-id="top.instrumentId"
          @back="nav.back()"
        />
        <HoldingPage
          v-else-if="top?.kind === 'holding'"
          :id="top.id"
          :key="top.id"
          @back="nav.back()"
          @record="nav.push({ kind: 'trade-editor', id: top.id, side: $event })"
          @edit="nav.push({ kind: 'trade-editor', id: top.id, index: $event })"
          @edit-alert="editAlert($event)"
          @open-instrument="openInstrument(top.id)"
        />
        <TradeEditor
          v-else-if="top?.kind === 'trade-editor'"
          :id="top.id"
          :key="`${top.id ?? ''}|${top.index ?? ''}|${top.side ?? ''}`"
          :index="top.index"
          :side="top.side"
          @back="nav.back()"
          @saved="top.id ? nav.back() : nav.replace({ kind: 'holding', id: $event })"
          @settings="nav.push({ kind: 'holdings-settings' })"
        />
        <HoldingsSettingsPage v-else-if="top?.kind === 'holdings-settings'" @back="nav.back()" />
        <template v-else>
          <TerminalStatus v-if="terminalHome" @open="openInstrument" />
          <PinnedStrip v-else @open="openInstrument" />
          <WatchlistPanel
            v-if="section === 'watchlist'"
            @open="openInstrument"
            @manage="manageCurrentGroup"
            @groups="nav.push({ kind: 'groups' })"
          />
          <SectorsPanel
            v-else-if="section === 'sectors'"
            @select="nav.push({ kind: 'sector', sector: $event })"
            @select-group="openGroup"
            @select-cmoney="nav.push({ kind: 'cmoney-group', id: $event.id, name: $event.name })"
          />
          <ScreenPanel
            v-else-if="section === 'screen'"
            @open="openChart"
            @conditions="nav.push({ kind: 'screen-conditions' })"
          />
          <HoldingsPanel
            v-else-if="section === 'holdings'"
            @open="nav.push({ kind: 'holding', id: $event })"
            @record="nav.push({ kind: 'trade-editor' })"
            @settings="nav.push({ kind: 'holdings-settings' })"
          />
          <RankingsPanel v-else @open="openInstrument" />
        </template>
      </main>
      <ToastHost />
    </div>
    <!-- Five sections: they tighten in steps so that the time keeps its room down to 320 px; the
         word 更新 is in the hover where it does not fit, as are the seconds in work mode, whose
         section names are wider. -->
    <footer
      class="@container/footer flex h-9 shrink-0 items-center gap-1 border-t px-1.5 text-2xs @[26rem]/footer:gap-2"
    >
      <nav
        class="flex items-center"
        :class="working ? '@[22rem]/footer:gap-0.5' : 'gap-0.5'"
        aria-label="區塊"
        data-onboarding="tour-sections"
      >
        <Tooltip v-for="s in SECTIONS" :key="s.id" :text="working ? s.label : undefined">
          <button
            type="button"
            :aria-current="s.id === shownSection && atSection ? 'page' : undefined"
            :class="
              cn(
                'h-6 rounded-md px-1 text-xs transition-colors @[22rem]/footer:px-1.5 @[26rem]/footer:px-2.5',
                s.id === shownSection
                  ? 'bg-accent font-medium text-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground',
              )
            "
            @click="selectSection(s.id)"
          >
            {{ working ? s.terminal : s.label }}
          </button>
        </Tooltip>
      </nav>
      <!-- The warning hue goes on the icon: as 11 px text it is 2.7:1 on the light background. -->
      <Tooltip
        :text="
          status.failing ? '連線失敗，畫面上是最後一次成功取得的資料' : (skippedNote ?? undefined)
        "
      >
        <span
          class="flex min-w-0 flex-1 items-center justify-end gap-1 truncate"
          :class="status.failing ? 'text-foreground' : 'text-subtle-foreground'"
          role="status"
        >
          <TriangleAlert
            v-if="status.failing || skippedNote"
            class="size-3 shrink-0 text-warning"
            aria-hidden="true"
          />
          <span v-if="!status.failing && skippedNote" class="sr-only">{{ skippedNote }}</span>
          <Tooltip :text="status.failing ? statusText : (skippedNote ?? (statusText || undefined))">
            <span class="truncate">
              <template v-if="status.failing || !status.updatedAt">{{ statusText }}</template>
              <template v-else
                >{{ timeFormat.format(status.updatedAt).slice(0, 5)
                }}<span :class="working && 'hidden @[22rem]/footer:inline'">{{
                  timeFormat.format(status.updatedAt).slice(5)
                }}</span
                ><span
                  class="hidden"
                  :class="working ? '@[28rem]/footer:inline' : '@[24rem]/footer:inline'"
                >
                  更新</span
                ></template
              >
            </span>
          </Tooltip>
        </span>
      </Tooltip>
      <!-- One target for the tour's last stop; the gap matches the footer's own. -->
      <span
        class="flex shrink-0 items-center @[22rem]/footer:gap-1 @[26rem]/footer:gap-2"
        data-onboarding="tour-tools"
      >
        <Tooltip text="提醒">
          <button
            type="button"
            :aria-label="
              alertLog.unread.value > 0 ? `提醒，${alertLog.unread.value} 則未讀` : '提醒'
            "
            :aria-current="top?.kind === 'alerts' ? 'page' : undefined"
            class="relative grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-foreground"
            @click="openAlerts"
          >
            <Bell class="size-3.5" />
            <span
              v-if="alertLog.unread.value > 0"
              class="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-primary ring-2 ring-background"
              aria-hidden="true"
            />
          </button>
        </Tooltip>
        <FooterMenu
          :surface="props.surface"
          @groups="nav.push({ kind: 'groups' })"
          @settings="nav.push({ kind: 'settings' })"
          @work-settings="nav.push({ kind: 'work-settings' })"
          @about="nav.push({ kind: 'about' })"
          @popup="switchTo('popup')"
        />
        <!-- The popup offers the side panel here; the side panel, where work mode is wanted, puts
             its switch here instead (改回彈出視窗 is in ⋯ there). -->
        <Tooltip v-if="props.surface === 'popup'" text="在側邊欄開啟">
          <button
            type="button"
            aria-label="在側邊欄開啟"
            class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
            data-onboarding="side-panel"
            @click="switchTo('sidepanel')"
          >
            <PanelRight class="size-3.5" />
          </button>
        </Tooltip>
        <Tooltip v-else text="低調模式（Alt+Shift+L）">
          <button
            type="button"
            aria-label="低調模式"
            :aria-pressed="working"
            class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground aria-pressed:bg-foreground aria-pressed:text-background"
            @click="toggleWorkMode"
          >
            <SquareTerminal class="size-3.5" />
          </button>
        </Tooltip>
      </span>
    </footer>
    <TooltipHost />
    <OnboardingLayer v-if="showOnboarding" :home="!top" :surface="props.surface" />
    <!-- inert: nothing under the pointer's absence can be focused or typed into, and assistive
         technology skips it. -->
    <div v-if="covered" class="fixed inset-0 z-50 overflow-hidden bg-background" inert>
      <TerminalStatus />
      <WatchlistPanel />
    </div>
  </div>
</template>
