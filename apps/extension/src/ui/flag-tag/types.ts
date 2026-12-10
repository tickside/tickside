export type FlagKind = 'disposition' | 'upcoming' | 'attention'

/** One 注意 or 處置 tag (`FlagTag.vue`). */
export interface FlagTag {
  kind: FlagKind
  /** 處置, 將處置 or 注意. */
  text: string
}
