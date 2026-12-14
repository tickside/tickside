<script setup lang="ts">
import { ref } from 'vue'

import { useCmoneyAccess } from '@/queries/cmoney-groups'
import { Button } from '@/ui/button'

/**
 * The offer of CMoney's groups (the optional www.cmoney.tw permission, ADR 0014): what they are,
 * what Chrome's prompt will say and what tickside does with it, then 允許. Nothing is asked of
 * CMoney before the click.
 */
const access = useCmoneyAccess()
const declined = ref(false)

/** No await before `access.request()`: the browser needs this click's gesture. */
async function allow() {
  declined.value = false
  declined.value = !(await access.request())
}
</script>

<template>
  <section aria-label="CMoney 族群的授權" class="border-t px-3 py-3">
    <p class="text-xs text-foreground">
      族群來自 CMoney 股市爆料同學會：比 Yahoo
      分得更細的概念（CoWoS、矽光子、重電…）、細產業與集團，概念與細產業各有 CMoney
      自編的族群指數，看得出日、週、月的強弱。
    </p>
    <p class="mt-1.5 text-xs text-muted-foreground">
      按「允許並載入」後 Chrome 的視窗會寫「讀取以及變更你在 www.cmoney.tw 的資料」；tickside
      只用它讀族群的成分與指數漲跌，只顯示在這裡。
    </p>
    <div class="mt-2 flex items-center gap-1">
      <Button variant="outline" size="sm" @click="allow">允許並載入</Button>
    </div>
    <p class="mt-2 text-2xs text-subtle-foreground" aria-live="polite">
      <template v-if="declined">沒有取得授權，所以沒有向 CMoney 查詢。想看時再按一次。</template>
      <template v-else
        >一次約 1
        MB，抓到後存在這台電腦，一天更新一次；族群指數是盤後資料。不授權也能看「概念」的即時排行。</template
      >
    </p>
  </section>
</template>
