<script setup lang="ts">
import { ExternalLink } from '@lucide/vue'
import { computed } from 'vue'

import { parseInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import { useNews } from '@/queries/news'
import Skeleton from '@/ui/loading/Skeleton.vue'
import { describeFailure } from '@/queries/errors'
import ErrorState from '@/ui/loading/ErrorState.vue'

/** Headlines of a Taiwan security; mounted (and fetched) only while its tab is open. */
const props = defineProps<{ instrumentId: InstrumentId }>()

const news = useNews(() => props.instrumentId, true)
const items = computed(() => news.data.value ?? [])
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
  <section aria-labelledby="detail-news">
    <h2
      id="detail-news"
      class="flex h-8 items-center justify-between px-3 text-2xs font-medium text-muted-foreground"
    >
      最新新聞
      <a
        :href="moreUrl"
        target="_blank"
        rel="noopener"
        class="inline-flex items-center gap-1 font-normal text-subtle-foreground hover:text-foreground"
      >
        Yahoo 股市<ExternalLink class="size-3" />
      </a>
    </h2>
    <ul v-if="items.length > 0" class="divide-y border-t">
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
    <ul v-else-if="news.isPending.value" class="divide-y border-t" aria-label="載入中">
      <li v-for="n in 6" :key="n" class="space-y-1.5 px-3 py-2.5">
        <Skeleton class="h-3.5 w-11/12" />
        <Skeleton class="h-3.5 w-2/3" />
        <Skeleton class="h-2.5 w-12" />
      </li>
    </ul>
    <ErrorState
      v-else-if="news.isError.value"
      title="無法取得新聞"
      :detail="describeFailure(news.error.value)"
      @retry="news.refetch()"
    />
    <p v-else class="px-3 py-10 text-center text-xs text-muted-foreground">目前沒有新聞</p>
  </section>
</template>
