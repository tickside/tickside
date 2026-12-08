<script setup lang="ts">
import { ref } from 'vue'

import { useNasdaqAccess } from '@/queries/extended-quotes'
import { Button } from '@/ui/button'

/**
 * The optional Nasdaq permission for US extended-hours prices (ADR 0016), always offered here:
 * the watchlist's offer can be turned down, and the permission revoked at chrome://extensions.
 */
const access = useNasdaqAccess()
const declined = ref(false)

/** No await before `access.request()`: the browser needs this click's gesture. */
async function allow() {
  declined.value = false
  declined.value = !(await access.request())
}
</script>

<template>
  <section aria-labelledby="settings-extended" class="border-t">
    <h2
      id="settings-extended"
      class="flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground"
    >
      美股盤前、盤後與夜間
    </h2>
    <div v-if="access.known.value" class="px-3 pb-3 text-xs">
      <template v-if="access.granted.value">
        <p>已允許：自選與詳情頁會在美股旁顯示盤前、盤後與夜間的最後成交價。</p>
        <p class="pt-1.5 text-muted-foreground">
          只在自選或詳情頁有美股時才向 api.nasdaq.com 查詢。要取消，到 Chrome 的擴充功能管理頁移除
          tickside 對這個網站的存取權。
        </p>
      </template>
      <template v-else>
        <p>美股盤前、盤後與夜間的成交來自 Nasdaq，要先允許 tickside 連到 api.nasdaq.com。</p>
        <p class="pt-1.5 text-muted-foreground">
          Chrome 的視窗會寫「讀取以及變更你在 api.nasdaq.com 的資料」；tickside
          只用它查美股的最新成交，而且只在自選或詳情頁有美股時才查。
        </p>
        <div class="mt-2 flex items-center gap-2">
          <Button variant="outline" size="sm" @click="allow">允許</Button>
          <p v-if="declined" class="text-2xs text-subtle-foreground" aria-live="polite">
            沒有取得授權。想看時再按一次。
          </p>
        </div>
      </template>
    </div>
  </section>
</template>
