<script setup lang="ts">
import { extensionVersion } from '@/platform/extension-info'
import PageHeader from '@/ui/page/PageHeader.vue'

const emit = defineEmits<{ back: [] }>()

const SOURCES = [
  '臺灣證券交易所（基本市況報導、OpenAPI）',
  '證券櫃檯買賣中心（OpenAPI）',
  '臺灣期貨交易所（行情、OpenAPI、資料下載）',
  'Yahoo 奇摩股市',
  '臺灣集中保管結算所（開放資料；股權分散表查詢頁要另外授權才使用）',
  'CMoney 股市爆料同學會（類股的族群；要另外授權才使用，只在 tickside 裡顯示，不轉載）',
]

/**
 * What tickside does with data, stated as it is (vision.md「上架與來源的使用條款」): no server,
 * no analytics, storage in the user's own browser and Google account, requests straight to the
 * sources. Change a line only when the behaviour changes.
 */
const STATEMENTS = [
  '完全免費，沒有廣告，也沒有付費功能。',
  'tickside 沒有伺服器，也沒有任何分析或遙測程式，不蒐集你的使用資料。',
  '設定、自選與提醒存在 Chrome 的同步儲存空間（chrome.storage.sync）：登入 Chrome 並開啟同步時，存在你自己的 Google 帳號，由 Chrome 在你的裝置之間同步；沒有開啟同步時只留在這台電腦。其他快取，例如上次的報價與查過的籌碼歷史，只存在這台電腦的瀏覽器裡（chrome.storage.local；控制請求頻率的時間記錄在 localStorage）。',
  '行情與籌碼的查詢由你的瀏覽器直接送到各資料來源（證交所、櫃買、期交所、集保、Yahoo，以及你另外授權的 Nasdaq、CMoney）；這些網站看得到你的 IP，就像你自己打開它們的網頁一樣；向集保查詢時也會帶上瀏覽器存著的集保 cookie。',
]
</script>

<template>
  <article>
    <PageHeader title="關於 tickside" @back="emit('back')">
      <template #subtitle>版本 {{ extensionVersion() }}</template>
    </PageHeader>
    <section aria-labelledby="about-privacy" class="border-t">
      <h2
        id="about-privacy"
        class="flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground"
      >
        免費與隱私
      </h2>
      <ul class="space-y-1.5 px-3 pb-3 text-xs">
        <li v-for="line in STATEMENTS" :key="line">{{ line }}</li>
      </ul>
    </section>
    <section aria-labelledby="about-sources" class="border-t">
      <h2
        id="about-sources"
        class="flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground"
      >
        資料來源
      </h2>
      <ul class="space-y-1 px-3 pb-2 text-xs">
        <li v-for="source in SOURCES" :key="source">{{ source }}</li>
      </ul>
      <p class="px-3 pb-3 text-2xs text-subtle-foreground">
        行情與資料僅供參考，可能延遲或有誤，不構成投資建議。
      </p>
    </section>
    <section aria-labelledby="about-licenses" class="border-t">
      <h2
        id="about-licenses"
        class="flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground"
      >
        第三方授權
      </h2>
      <!-- Required by the Lightweight Charts license (Apache 2.0 NOTICE + link, README §License). -->
      <div class="px-3 pb-3 text-xs">
        <p>TradingView Lightweight Charts™</p>
        <p class="text-muted-foreground">
          Copyright (c) 2025 TradingView, Inc.
          <a
            href="https://www.tradingview.com/"
            target="_blank"
            rel="noopener"
            class="underline underline-offset-2 hover:text-foreground"
            >https://www.tradingview.com/</a
          >
        </p>
        <p class="mt-1 text-2xs text-subtle-foreground">Apache License 2.0</p>
      </div>
    </section>
  </article>
</template>
