<script setup lang="ts">
import { shallowRef, useTemplateRef } from 'vue'

import { extensionVersion } from '@/platform/extension-info'
import {
  BackupError,
  exportBackup,
  parseBackup,
  restoreBackup,
  summarizeBackup,
  type Backup,
} from '@/platform/user-data/backup'
import type { Surface } from '@/platform/surface-switch'
import { Button } from '@/ui/button'
import { toast } from '@/ui/toast/toast'

/**
 * Export and import of the user's own data (`platform/user-data/backup.ts`). Importing replaces
 * the settings, watchlists and alerts, so a picked file is summarized and confirmed first. The
 * file picker runs in the side panel only: Chrome closes the popup when the picker takes focus.
 */
const props = defineProps<{ surface: Surface }>()
const emit = defineEmits<{ openSidepanel: [] }>()

const input = useTemplateRef<HTMLInputElement>('input')
const pending = shallowRef<Backup | null>(null)
const busy = shallowRef(false)

/** Local date and time: a backup made before 08:00 in Taipei is still today's. */
const pad = (n: number) => String(n).padStart(2, '0')
const localStamp = (iso: string) => {
  const d = new Date(iso)
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  }
}
const describeTime = (iso: string) => {
  const { date, time } = localStamp(iso)
  return `${date.replaceAll('-', '/')} ${time}`
}
/** A file chosen by mistake (a video, say) is not read into memory. */
const MAX_FILE_BYTES = 1_000_000

async function download() {
  try {
    const backup = await exportBackup(extensionVersion())
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }),
    )
    const { date, time } = localStamp(backup.exportedAt)
    const link = document.createElement('a')
    link.href = url
    link.download = `tickside-backup-${date}-${time.replace(':', '')}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch {
    toast('匯出失敗', { tone: 'warning' })
  }
}

function pick() {
  if (props.surface === 'popup') emit('openSidepanel')
  else input.value?.click()
}

async function read(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (!file) return
  if (file.size > MAX_FILE_BYTES) {
    toast('這不是 tickside 的備份檔', { tone: 'warning' })
    return
  }
  try {
    pending.value = parseBackup(await file.text())
  } catch (error) {
    toast(error instanceof BackupError ? error.message : '無法讀取這個檔案', { tone: 'warning' })
  }
}

function describe(backup: Backup) {
  const { settings, groups, alerts, holdings } = summarizeBackup(backup)
  return [
    settings ? '設定' : null,
    `${groups} 個自選群組`,
    `${alerts} 個提醒`,
    holdings > 0 ? `${holdings} 檔庫存` : null,
  ]
    .filter(Boolean)
    .join('、')
}

async function confirm() {
  if (!pending.value) return
  busy.value = true
  try {
    await restoreBackup(pending.value)
    pending.value = null
    toast('已匯入備份')
  } catch (error) {
    toast(error instanceof BackupError ? error.message : '匯入失敗', { tone: 'warning' })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section aria-labelledby="settings-backup" class="border-t">
    <h2
      id="settings-backup"
      class="flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground"
    >
      資料備份
    </h2>
    <p class="px-3 text-xs">
      把設定、自選與提醒存成一個檔案；換電腦、重新安裝或更新試用版之前先匯出，之後再匯入。
    </p>
    <div v-if="!pending" class="flex gap-2 px-3 pt-2 pb-3">
      <Button variant="outline" size="sm" @click="download">匯出</Button>
      <Button variant="outline" size="sm" @click="pick">
        {{ props.surface === 'popup' ? '在側邊欄匯入' : '匯入' }}
      </Button>
      <input
        ref="input"
        type="file"
        accept="application/json,.json"
        class="hidden"
        aria-hidden="true"
        tabindex="-1"
        @change="read"
      />
    </div>
    <div v-else role="alert" class="mx-3 mt-2 mb-3 rounded-md border p-2 text-xs">
      <p>
        以 {{ describeTime(pending.exportedAt) }} 的備份（{{
          describe(pending)
        }}）取代目前的設定、自選與提醒？
      </p>
      <div class="flex gap-2 pt-2">
        <Button size="sm" :disabled="busy" @click="confirm">取代</Button>
        <Button variant="ghost" size="sm" :disabled="busy" @click="pending = null">取消</Button>
      </div>
    </div>
  </section>
</template>
