<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { refDebounced } from '@vueuse/core'
import { computed, onMounted, ref, useTemplateRef } from 'vue'

import { resolveCodeList, STATIC_ENTRIES } from '@tickside/core/domain/directory'
import { MAX_ITEMS_PER_GROUP } from '@/domain/watchlist'
import { useTaiwanDirectory, useUsTickers } from '@/queries/directory'
import { useWatchlist } from '@/stores/watchlist'
import { useKeptForm } from '@/ui/page/page-memory'
import PageHeader from '@/ui/page/PageHeader.vue'
import { usePageFooterOffset } from '@/ui/page/footer-offset'
import Tooltip from '@/ui/tooltip/Tooltip'

import { addItems } from './batch-actions'
import { exactUsMatch, importPreview, itemLabel, usCandidates, type UsLookup } from './group-items'

/**
 * Pasting a list of codes into a group: what was recognised, what is already there and what was
 * not recognised show before anything is added; adding is one batch (all or nothing at the cap)
 * with 復原. The local list has no US stocks, so latin tokens it does not know are looked up on
 * Yahoo and only an exact ticker counts.
 */
const props = defineProps<{ groupId: string }>()
const emit = defineEmits<{ back: []; done: [] }>()

/** More latin tokens than this are not looked up (each is a request). */
const US_LOOKUP_CAP = 30

const watchlist = useWatchlist()
const group = computed(() => watchlist.groups.value?.find((g) => g.id === props.groupId))
const items = computed(() => group.value?.items ?? [])
const free = computed(() => MAX_ITEMS_PER_GROUP - items.value.length)

const text = ref('')
const form = useKeptForm({ text })
const settled = refDebounced(text, 200)
const directory = useTaiwanDirectory(true)
/**
 * Until the securities list is in, Taiwan codes cannot be told from typos. A failed fetch counts
 * as in (TanStack drops the placeholder on error): what it lacks is then said below, and the
 * indices and futures still resolve from the static entries.
 */
const listReady = computed(() => !directory.isPlaceholderData.value || directory.isError.value)
const entries = computed(() => directory.data.value?.entries ?? STATIC_ENTRIES)
/** Exchanges whose codes cannot be recognised right now: both on an error, or the ones missing. */
const missingMarkets = computed((): string[] => {
  if (directory.isPlaceholderData.value) return []
  if (directory.isError.value && !directory.data.value) return ['上市', '上櫃']
  return (directory.data.value?.missing ?? []).map((m) => (m === 'twse' ? '上市' : '上櫃'))
})

const match = computed(() => resolveCodeList(entries.value, settled.value))
const latin = computed(() => usCandidates(match.value.unknown))
const asked = computed(() => latin.value.slice(0, US_LOOKUP_CAP))
const answers = useUsTickers(asked)
const lookups = computed(() => {
  const map = new Map<string, UsLookup>()
  for (const [ticker, answer] of answers.value) {
    if (answer.status === 'done') map.set(ticker, exactUsMatch(ticker, answer.results))
    else map.set(ticker, answer.status)
  }
  return map
})
const preview = computed(() => importPreview(match.value, items.value, lookups.value))
const present = computed(() => preview.value.rows.filter((row) => row.present).length)
const typing = computed(() => text.value !== settled.value)

const problem = computed(() => {
  const { fresh, pending } = preview.value
  if (!listReady.value) return '正在載入證券清單…'
  if (typing.value || pending.length > 0) return pending.length > 0 ? '正在查詢美股代號…' : ''
  if (fresh.length > free.value) {
    return free.value > 0
      ? `「${group.value?.name}」只剩 ${free.value} 個空位，這次有 ${fresh.length} 檔要加入`
      : `「${group.value?.name}」已滿（每個群組最多 ${MAX_ITEMS_PER_GROUP} 檔）`
  }
  return ''
})
const canAdd = computed(
  () => listReady.value && !typing.value && preview.value.fresh.length > 0 && !problem.value,
)

const summary = computed(() => {
  if (!settled.value.trim()) return '貼上代號後，這裡會先列出認得的商品，確認後再加入。'
  const parts = [`可以加入 ${preview.value.fresh.length} 檔`]
  if (present.value > 0) parts.push(`${present.value} 檔已在群組`)
  if (preview.value.unknown.length > 0) parts.push(`${preview.value.unknown.length} 個認不得`)
  return parts.join(' · ')
})

function add() {
  if (!canAdd.value) return
  if (!addItems(props.groupId, preview.value.fresh)) return
  form.forget()
  emit('done')
}

const field = useTemplateRef<HTMLTextAreaElement>('field')
onMounted(() => field.value?.focus())

const sectionTitle =
  'flex h-7 items-center justify-between gap-2 border-t px-3 text-2xs font-medium text-muted-foreground'

// The toast floats above the action bar rather than over its buttons.
usePageFooterOffset(useTemplateRef<HTMLElement>('actionBar'))
</script>

<template>
  <article class="flex min-h-full flex-col">
    <PageHeader title="貼上代號" @back="emit('back')">
      <template v-if="group" #subtitle>
        加入「{{ group.name }}」 · 還有 {{ Math.max(free, 0) }} 個空位
      </template>
    </PageHeader>

    <p v-if="!group" class="border-t px-3 py-8 text-center text-xs text-muted-foreground">
      找不到這個群組，可能已經在其他地方刪除。
    </p>

    <form v-else class="flex flex-1 flex-col" @submit.prevent="add">
      <div class="px-3 pt-1 pb-3">
        <label for="import-codes" class="sr-only">代號清單</label>
        <textarea
          id="import-codes"
          ref="field"
          v-model="text"
          rows="4"
          spellcheck="false"
          autocomplete="off"
          placeholder="一行一檔，或用空白、逗號分開&#10;例：2330 2317 0050 NVDA"
          class="block w-full resize-y rounded-md border border-transparent bg-surface-sunken px-2.5 py-2 text-sm leading-5 transition-colors placeholder:text-subtle-foreground focus:border-ring focus:bg-surface focus:outline-none"
          @keydown.enter.ctrl.prevent="add"
          @keydown.enter.meta.prevent="add"
        />
        <p class="mt-1.5 text-2xs text-subtle-foreground">
          認得完整的代號（2330、2330.TW、00631L）或完整的名稱（台積電）；不會猜開頭相同的商品。
        </p>
      </div>

      <section v-if="preview.rows.length > 0" aria-label="認得的商品">
        <h2 :class="sectionTitle">
          <span>認得 {{ preview.rows.length }} 檔</span>
          <span v-if="present > 0" class="font-normal text-subtle-foreground">
            {{ present }} 檔已在群組，不會重複加入
          </span>
        </h2>
        <ul class="border-t">
          <Tooltip
            v-for="{ entry, present: there } in preview.rows"
            :key="entry.id"
            :text="`${entry.name} ${entry.code} · ${itemLabel(entry.id, entry.name).market}`"
          >
            <li
              class="flex h-7 items-center gap-2 border-b px-3"
              :class="there && 'text-muted-foreground'"
            >
              <span class="w-16 shrink-0 truncate text-sm font-medium">
                {{ itemLabel(entry.id, entry.name).code }}
              </span>
              <span class="min-w-0 flex-1 truncate text-sm">
                {{ itemLabel(entry.id, entry.name).name }}
              </span>
              <span v-if="there" class="shrink-0 text-2xs text-subtle-foreground">已在群組</span>
              <span class="shrink-0 text-2xs text-subtle-foreground">
                {{ itemLabel(entry.id, entry.name).market }}
              </span>
            </li>
          </Tooltip>
        </ul>
      </section>

      <section
        v-if="preview.unknown.length > 0 || preview.pending.length > 0"
        aria-label="認不得的代號"
      >
        <h2 :class="sectionTitle">
          <span v-if="preview.unknown.length > 0">認不得 {{ preview.unknown.length }} 個</span>
          <span v-else>查詢中</span>
        </h2>
        <div class="space-y-1.5 border-t px-3 py-2 text-xs">
          <p v-if="preview.unknown.length > 0" class="break-all">
            {{ preview.unknown.join('、') }}
          </p>
          <p v-if="preview.pending.length > 0" class="text-muted-foreground">
            正在查詢美股代號：{{ preview.pending.join('、') }}
          </p>
          <p
            v-if="preview.failed.length > 0"
            class="flex items-start gap-1 text-2xs text-subtle-foreground"
          >
            <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
            查不到美股代號
            {{ preview.failed.join('、') }}（連線失敗），它們可能其實認得，稍後再貼一次。
          </p>
          <p v-if="latin.length > US_LOOKUP_CAP" class="text-2xs text-subtle-foreground">
            英文代號超過 {{ US_LOOKUP_CAP }} 個，後面的沒有查詢美股，列為認不得。
          </p>
          <p
            v-if="missingMarkets.length > 0"
            class="flex items-start gap-1 text-2xs text-subtle-foreground"
          >
            <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
            沒有取得{{ missingMarkets.join('、') }}的證券清單，這些代號暫時認不得，稍後再貼一次。
          </p>
        </div>
      </section>

      <div class="flex-1" />
      <div ref="actionBar" class="sticky bottom-0 space-y-2 border-t bg-background px-3 py-2">
        <p class="flex items-start gap-1 text-xs text-muted-foreground" aria-live="polite">
          <TriangleAlert
            v-if="problem && listReady && preview.pending.length === 0"
            class="mt-0.5 size-3 shrink-0 text-warning"
            aria-hidden="true"
          />
          {{ problem || summary }}
        </p>
        <div class="flex items-center justify-end gap-2">
          <button
            type="button"
            class="h-8 rounded-md px-3 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            @click="emit('back')"
          >
            取消
          </button>
          <Tooltip text="加入（Ctrl+Enter）">
            <button
              type="submit"
              :disabled="!canAdd"
              class="h-8 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {{ preview.fresh.length > 0 ? `加入 ${preview.fresh.length} 檔` : '加入' }}
            </button>
          </Tooltip>
        </div>
      </div>
    </form>
  </article>
</template>
