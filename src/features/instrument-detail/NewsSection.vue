<script setup lang="ts">
import { ExternalLink } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'

import { parseInstrumentId, type InstrumentId } from '@/domain/instrument'
import { hasNewsFeed } from '@/domain/news'
import { useNews } from '@/queries/news'

const props = defineProps<{ instrumentId: InstrumentId }>()

const LIMIT = 8

// Fetched only once the section scrolls into view: a glance at the price costs no news request.
const section = useTemplateRef<HTMLElement>('section')
const seen = ref(false)
// Native observer rather than vueuse's: that would land in the shared first-load chunk.
let observer: IntersectionObserver | undefined
onMounted(() => {
  if (!section.value) return
  observer = new IntersectionObserver(([entry]) => {
    if (!entry?.isIntersecting) return
    seen.value = true
    observer?.disconnect()
  })
  observer.observe(section.value)
})
onBeforeUnmount(() => observer?.disconnect())
const news = useNews(() => props.instrumentId, seen)
const items = computed(() => news.data.value?.slice(0, LIMIT) ?? [])
const moreUrl = computed(() => {
  const { venue, code } = parseInstrumentId(props.instrumentId)
  return `https://tw.stock.yahoo.com/quote/${code}.${venue === 'otc' ? 'TWO' : 'TW'}/news`
})

const relative = new Intl.RelativeTimeFormat('zh-TW', { numeric: 'auto' })
const dateFormat = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  month: 'numeric',
  day: 'numeric',
})
function when(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60_000)
  if (minutes < 60) return relative.format(-Math.max(minutes, 1), 'minute')
  if (minutes < 24 * 60) return relative.format(-Math.round(minutes / 60), 'hour')
  return dateFormat.format(at)
}
</script>

<template>
  <section
    v-if="hasNewsFeed(instrumentId)"
    ref="section"
    aria-labelledby="detail-news"
    class="border-t"
  >
    <h2
      id="detail-news"
      class="flex h-8 items-center justify-between px-3 text-2xs font-medium text-muted-foreground"
    >
      新聞
      <a
        :href="moreUrl"
        target="_blank"
        rel="noopener"
        class="inline-flex items-center gap-1 font-normal text-subtle-foreground hover:text-foreground"
      >
        Yahoo 股市<ExternalLink class="size-3" />
      </a>
    </h2>
    <ul v-if="items.length > 0" class="divide-y">
      <li v-for="item in items" :key="item.url">
        <a
          :href="item.url"
          target="_blank"
          rel="noopener"
          class="block px-3 py-2 transition-colors hover:bg-accent"
        >
          <span class="line-clamp-2 text-sm">{{ item.title }}</span>
          <span class="mt-0.5 block text-2xs text-subtle-foreground">{{
            when(item.publishedAt)
          }}</span>
        </a>
      </li>
    </ul>
    <p v-else class="px-3 pb-3 text-xs text-muted-foreground">
      {{
        news.isError.value
          ? '無法取得新聞'
          : news.isFetching.value || !seen
            ? '載入中…'
            : '目前沒有新聞'
      }}
    </p>
  </section>
</template>
