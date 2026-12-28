import type { Help } from '@/ui/help/types'

/** What a likeness is, and what it is not (ADR 0027「信號的門檻」). */
export const SCREEN_HELP: Help = {
  title: '型態',
  answers: '從全市場找出最近的走勢長得像這個形狀的股票，右邊一律是最新一天。',
  readings: [
    { see: '像 87', means: '100 是和線完全一樣。只用來排先後，不是上漲機率，也不是勝率。' },
    {
      see: '碰過 4 次',
      means: '箱型、三角、通道和趨勢線：股價碰到線之後回頭的次數，越多次通常看成越有參考性。',
    },
    { see: '每檔的天數不同', means: '同一個形狀可能走了一個月，也可能走了半年，都會找出來。' },
  ],
  caution:
    '光靠巧合就會有不少股票長得像某個型態，所以像不代表接下來會照著走。搭配成交量、位置和其他條件一起看。',
}
