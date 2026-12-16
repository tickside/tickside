import { describe, expect, it } from 'vitest'

import tpexAttention from '../../../tests/fixtures/tpex/attention-20261208-09.json'
import tpexDisposal from '../../../tests/fixtures/tpex/disposal-20261210.json'
import tpexWarningNote from '../../../tests/fixtures/tpex/warning-note-20261210.json'
import twseNotice from '../../../tests/fixtures/twse/notice-20261208-09.json'
import twseUnpublished from '../../../tests/fixtures/twse/notice-unpublished.json'
import twseNotetrans from '../../../tests/fixtures/twse/notetrans-20261210.json'
import twsePunish from '../../../tests/fixtures/twse/punish-20261210.json'
import twsePunishMarked from '../../../tests/fixtures/twse/punish-20261216-marked.json'
import { matchEveryMinutes, rocPeriod, smallNumber } from './announcement-table'
import {
  normalizeTpexAttention,
  normalizeTpexAttentionWarnings,
  normalizeTpexDispositions,
  tpexBulletinSchema,
} from './tpex/announcements'
import {
  normalizeTwseAttention,
  normalizeTwseAttentionWarnings,
  normalizeTwseDispositions,
  twseAnnouncementSchema,
} from './twse/announcements'

describe('TWSE announcement pages (recorded 2026-12-10 16:56, after the close)', () => {
  it('reads one notice per announcement day, with the ROC dotted date', () => {
    const notices = normalizeTwseAttention(twseAnnouncementSchema.parse(twseNotice))
    expect(notices).toHaveLength(twseNotice.data.length)
    // 全新 was announced on both days: two rows, one per day.
    const quanxin = notices.filter((n) => n.id === 'tse:2455').map((n) => n.announced)
    expect(quanxin.toSorted()).toEqual(['2026-12-08', '2026-12-09'])
    const huatong = notices.find((n) => n.id === 'tse:033548')!
    expect(huatong.announced).toBe('2026-12-09')
    expect(huatong.reason).toBe('最近六個營業日累積收盤價漲幅達39.34%﹝第一款﹞')
  })

  it("answers no notices for a day that has none yet (today's list before it is out)", () => {
    expect(normalizeTwseAttention(twseAnnouncementSchema.parse(twseUnpublished))).toEqual([])
  })

  it('reads dispositions with their period, measure and matching interval', () => {
    const dispositions = normalizeTwseDispositions(twseAnnouncementSchema.parse(twsePunish))
    expect(dispositions).toHaveLength(8)
    expect(dispositions.find((d) => d.id === 'tse:6213')).toEqual({
      id: 'tse:6213',
      announced: '2026-12-07',
      from: '2026-12-08',
      to: '2026-12-16',
      measure: '第二次處置',
      reason: expect.any(String),
      matchEveryMinutes: expect.any(Number),
    })
    expect(dispositions.find((d) => d.id === 'tse:2313')).toMatchObject({
      from: '2026-12-04',
      to: '2026-12-10',
      measure: '第一次處置',
      reason: '連續三次',
      matchEveryMinutes: 2,
    })
  })

  it('reads a TWSE disposition whose date is marked with a leading ＊', () => {
    // 2026-12-16: one row's 公布日期 came as `*115/12/16`; failing it lost the whole market's
    // attention and disposition lists (聯茂, under disposition that day, showed no tag).
    const dispositions = normalizeTwseDispositions(twseAnnouncementSchema.parse(twsePunishMarked))
    expect(dispositions).toHaveLength(5)
    expect(dispositions.find((d) => d.id === 'tse:911868')).toMatchObject({
      announced: '2026-12-16',
      from: '2026-12-17',
      to: '2026-12-23',
    })
    expect(dispositions.find((d) => d.id === 'tse:6213')).toMatchObject({
      announced: '2026-12-07',
      to: '2026-12-16',
    })
  })

  it('fails loudly when a column it reads is renamed', () => {
    const response = twseAnnouncementSchema.parse(twsePunish)
    const renamed = {
      ...response,
      fields: response.fields!.map((f) => (f === '處置起迄時間' ? '處置期間' : f)),
    }
    expect(() => normalizeTwseDispositions(renamed)).toThrow(/no column 處置起迄時間/)
  })

  it('treats an error status as an upstream error, and the no-data status as empty', () => {
    expect(() => normalizeTwseAttention({ stat: '查詢日期大於今日' })).toThrow(/stat/)
    expect(normalizeTwseAttention({ stat: '很抱歉，沒有符合條件的資料!' })).toEqual([])
  })
})

describe('TPEx bulletin pages (recorded 2026-12-10 16:56, after the close)', () => {
  it('reads attention announcements of both days in the range', () => {
    const notices = normalizeTpexAttention(tpexBulletinSchema.parse(tpexAttention))
    expect(notices).toHaveLength(tpexAttention.tables[0]!.data.length)
    expect(new Set(notices.map((n) => n.announced))).toEqual(new Set(['2026-12-08', '2026-12-09']))
    expect(notices.find((n) => n.id === 'otc:3529' && n.announced === '2026-12-09')?.reason).toBe(
      '最近六個營業日(含當日)累積之最後成交價漲幅達33.85%(第一款)',
    )
  })

  it('puts each criterion of a multi-criteria notice on its own line', () => {
    const notices = normalizeTpexAttention(tpexBulletinSchema.parse(tpexAttention))
    const multi = notices.find((n) => n.id === 'otc:5490' && n.announced === '2026-12-09')!
    expect(multi.reason).not.toContain('<br>')
    expect(multi.reason.split('\n')).toHaveLength(4)
  })

  it('reads dispositions, the name cell carrying a link notwithstanding', () => {
    const dispositions = normalizeTpexDispositions(tpexBulletinSchema.parse(tpexDisposal))
    expect(dispositions).toHaveLength(tpexDisposal.tables[0]!.data.length)
    expect(dispositions.find((d) => d.id === 'otc:5490')).toEqual({
      id: 'otc:5490',
      announced: '2026-12-09',
      from: '2026-12-10',
      to: '2026-12-18',
      measure: '第一次處置',
      reason: '連續3個營業日及沖銷標準',
      matchEveryMinutes: 2,
    })
    // 騰雲二 is under two overlapping dispositions; both rows are kept.
    expect(dispositions.filter((d) => d.id === 'otc:68702')).toHaveLength(2)
  })

  it('skips the blank row TPEx puts on a day without a new disposition', () => {
    const response = tpexBulletinSchema.parse(tpexDisposal)
    const table = response.tables[0]!
    // As answered for 2026-12-07 in a wider range (data-sources §14).
    const placeholder = [
      3,
      '115/12/07',
      '',
      '                ',
      '',
      '',
      '',
      '',
      '本日無處置資料',
      '',
      '',
      '',
    ]
    const padded = { ...response, tables: [{ ...table, data: [...table.data, placeholder] }] }
    expect(normalizeTpexDispositions(padded)).toHaveLength(table.data.length)
  })
})

// Recorded 2026-12-11 ~12:40: the lists published after the 12/10 close.
describe('注意累計 lists', () => {
  it('reads TWSE notetrans, dated by its title', () => {
    const list = normalizeTwseAttentionWarnings(twseAnnouncementSchema.parse(twseNotetrans))
    expect(list.date).toBe('2026-12-10')
    expect(list.warnings).toEqual([
      { id: 'tse:3051', listed: '2026-12-10', situation: '115年12月9日至115年12月10日連續二次' },
      {
        id: 'tse:911868',
        listed: '2026-12-10',
        situation: '115年11月30日至115年12月10日等九個營業日已有五次',
      },
    ])
  })

  it('dates an empty TWSE list by its title too', () => {
    const empty = { ...twseNotetrans, data: [] }
    expect(normalizeTwseAttentionWarnings(twseAnnouncementSchema.parse(empty))).toEqual({
      date: '2026-12-10',
      warnings: [],
    })
  })

  it('fails loudly on a TWSE list whose title carries no date', () => {
    const untitled = { ...twseNotetrans, title: '公布注意累計次數' }
    expect(() => normalizeTwseAttentionWarnings(twseAnnouncementSchema.parse(untitled))).toThrow(
      /title/,
    )
  })

  it('reads the TPEx warning note, warrants included, dated per row', () => {
    const { date, warnings } = normalizeTpexAttentionWarnings(tpexWarningNote)
    expect(date).toBe('2026-12-10')
    expect(warnings).toHaveLength(7)
    expect(warnings[0]).toEqual({
      id: 'otc:3491',
      listed: '2026-12-10',
      situation: '115年11月30日至115年12月10日等九個營業日已有五次',
    })
    expect(warnings.map((w) => w.id)).toContain('otc:710204')
    // Rows carry the date: an empty list has none.
    expect(normalizeTpexAttentionWarnings([])).toEqual({ date: null, warnings: [] })
  })
})

describe('announcement text', () => {
  it('reads the matching interval in Chinese numerals or digits', () => {
    expect(matchEveryMinutes('以人工管制之撮合終端機執行撮合作業（約每二分鐘撮合一次）')).toBe(2)
    expect(matchEveryMinutes('約每四十五分鐘以分盤集合競價')).toBe(45)
    expect(matchEveryMinutes('（約每十分鐘撮合一次）')).toBe(10)
    expect(matchEveryMinutes('(約每2分鐘撮合一次)')).toBe(2)
    expect(matchEveryMinutes('(約每20分鐘撮合一次)')).toBe(20)
    expect(matchEveryMinutes('信用交易部分，應收足融資自備款')).toBeNull()
  })

  it('gives no interval when the text names two different ones', () => {
    // TPEx 76101 (115/07/27): the bond's own interval, then its underlying stock's second
    // disposition; which one applies cannot be read from the order.
    const bond =
      '(1)以人工管制之撮合終端機執行撮合作業(約每5分鐘撮合一次)；…標的股票第二次處置…(約每20分鐘撮合一次)'
    expect(matchEveryMinutes(bond)).toBeNull()
    expect(matchEveryMinutes('約每2分鐘撮合一次…約每2分鐘')).toBe(2)
  })

  it('reads small Chinese numbers and rejects what is not one', () => {
    expect([
      smallNumber('五'),
      smallNumber('十'),
      smallNumber('二十'),
      smallNumber('十五'),
    ]).toEqual([5, 10, 20, 15])
    expect(smallNumber('２５')).toBe(25)
    expect(smallNumber('三五')).toBeNull()
    expect(smallNumber('')).toBeNull()
  })

  it('reads both exchanges’ period separators', () => {
    expect(rocPeriod('115/12/10～115/12/16')).toEqual({ from: '2026-12-10', to: '2026-12-16' })
    expect(rocPeriod('115/12/10~115/12/18')).toEqual({ from: '2026-12-10', to: '2026-12-18' })
    expect(rocPeriod('115/12/10')).toBeNull()
  })
})
