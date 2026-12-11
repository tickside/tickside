export type FlagKind = 'disposition' | 'upcoming' | 'warning' | 'attention'

/** One 注意 or 處置 tag (`FlagTag.vue`). */
export interface FlagTag {
  kind: FlagKind
  /** 處置, 將處置, 注意累計 or 注意. */
  text: string
}
