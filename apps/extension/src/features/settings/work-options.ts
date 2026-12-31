import type { Settings } from '@/stores/settings'

export type WorkOption = 'workAlias' | 'workMaskAmounts' | 'workHideBadge' | 'workCoverAway'

/** What work mode does besides the terminal theme. `brief`: as it is put in `workSummary`. */
export const WORK_OPTIONS: readonly {
  key: WorkOption
  label: string
  hint: string
  brief: string
}[] = [
  {
    key: 'workAlias',
    label: '自選用代稱取代股票名稱',
    hint: '每檔固定一個像服務名稱的代稱（例如 north-api-7f3）；游標移到那一列就顯示真名',
    brief: '股名改用代稱',
  },
  {
    key: 'workMaskAmounts',
    label: '遮住帳務金額與股數',
    hint: '按眼睛可以暫時顯示，到這次關閉為止',
    brief: '遮住帳務金額與股數',
  },
  {
    key: 'workHideBadge',
    label: '工具列圖示不顯示數字',
    hint: '圖示上的數字是加權指數的漲跌幅',
    brief: '圖示不顯示數字',
  },
  {
    key: 'workCoverAway',
    label: '游標離開側邊欄時蓋上自選',
    hint: '在其他頁面時，游標一離開就蓋上 terminal 樣式的自選，移回來立刻恢復；只在側邊欄有效',
    brief: '游標離開時蓋上自選',
  },
]

/** What turning work mode on does as it is set now, in one sentence. */
export function workSummary(settings: Pick<Settings, WorkOption>): string {
  const on = WORK_OPTIONS.filter(({ key }) => settings[key]).map(({ brief }) => brief)
  return on.length > 0
    ? `上班時用：換成 terminal 樣式、${on.join('、')}`
    : '上班時用：只換成 terminal 樣式'
}
