import { describe, expect, it } from 'vitest'

import type { EtfHolding } from '@tickside/core/domain/etf'
import type { CompanyProfile } from '@tickside/core/domain/fundamentals'

import {
  businessParagraphs,
  companyText,
  distributionLabel,
  fundLineage,
  formatYiColumn,
  hasCompanyFacts,
  holdersDate,
  returnRows,
  shortIssuer,
  totalWeight,
  weightRows,
  websiteHref,
} from './etf-format'

describe('shortIssuer', () => {
  it('shortens a trust company to 投信 and leaves other names alone', () => {
    expect(shortIssuer('元大證券投資信託股份有限公司')).toBe('元大投信')
    expect(shortIssuer('群益證券投資信託有限公司')).toBe('群益投信')
    expect(shortIssuer('Some Global Advisors')).toBe('Some Global Advisors')
  })
})

describe('fundLineage', () => {
  const issuer = '統一證券投資信託股份有限公司'

  it('says an index ETF tracks its benchmark', () => {
    expect(fundLineage({ category: '指數型', benchmark: '臺灣50指數', issuer })).toEqual([
      '指數型',
      '追蹤臺灣50指數',
      '統一投信',
    ])
  })

  it('never says an active ETF tracks anything', () => {
    // 00981A names the TAIEX as its yardstick (Yahoo etfInfo, 2026-12-11).
    expect(fundLineage({ category: '主動型', benchmark: '發行量加權股價指數', issuer })).toEqual([
      '主動型',
      '績效指標 發行量加權股價指數',
      '統一投信',
    ])
    expect(fundLineage({ category: '主動型', benchmark: null, issuer: null })).toEqual([
      '主動型',
      '不追蹤指數',
    ])
  })
})

describe('distributionLabel', () => {
  it('names the frequency, and no frequency as not paying', () => {
    expect(distributionLabel('semiannual')).toBe('每半年')
    expect(distributionLabel('monthly')).toBe('每月')
    expect(distributionLabel(null)).toBe('不配息')
  })
})

describe('returnRows', () => {
  it('signs and colours each return, flat when it rounds to zero', () => {
    const rows = returnRows([
      { period: '1m', annualized: false, price: 0.0523, nav: -0.0141 },
      { period: '3y', annualized: true, price: 0.00004, nav: null },
    ])
    expect(rows[0]).toMatchObject({
      label: '近一月',
      annualized: false,
      price: { text: '+5.23%', tone: 'text-up' },
      nav: { text: '−1.41%', tone: 'text-down' },
    })
    expect(rows[1]).toMatchObject({
      label: '近三年',
      annualized: true,
      price: { text: '0.00%', tone: 'text-flat' },
      nav: { text: '—', tone: 'text-flat' },
    })
  })
})

describe('weightRows', () => {
  it('draws each bar as the share of the whole fund and formats the weights', () => {
    const rows = weightRows([
      { name: '台積電', weight: 0.5757 },
      { name: '聯發科', weight: 0.0572 },
    ])
    expect(rows.map((row) => row.weight)).toEqual(['57.57%', '5.72%'])
    expect(Number.parseFloat(rows[0]!.width)).toBeCloseTo(57.57, 6)
    expect(Number.parseFloat(rows[1]!.width)).toBeCloseTo(5.72, 6)
    expect(totalWeight(rows.map((row) => row.item))).toBeCloseTo(0.6329, 10)
  })

  it('keeps a lone small weight small and clamps nonsense', () => {
    expect(Number.parseFloat(weightRows([{ weight: 0.0234 }])[0]!.width)).toBeCloseTo(2.34, 6)
    expect(weightRows([{ weight: -0.01 }, { weight: 1.2 }]).map((row) => row.width)).toEqual([
      '0%',
      '100%',
    ])
  })
})

describe('formatYiColumn', () => {
  it('keeps whole 億 for the column, so digits line up', () => {
    expect(formatYiColumn(2_424_570_000_000)).toBe('24,246')
    expect(formatYiColumn(1_680_000_000)).toBe('17')
    expect(formatYiColumn(30_000_000)).toBe('<1')
    expect(formatYiColumn(null)).toBe('—')
  })
})

const holder = (date: string | null): EtfHolding => ({
  etf: 'tse:0050',
  name: '元大台灣50',
  weight: 0.5,
  totalAssets: null,
  date,
})

describe('holdersDate', () => {
  it('names the list by its latest day', () => {
    expect(holdersDate([holder('2026-10-31'), holder('2026-11-30'), holder(null)])).toBe('11/30')
    expect(holdersDate([holder(null)])).toBeNull()
  })
})

describe('businessParagraphs', () => {
  // Yahoo `StockServices.fundamental`, 2026-12-11.
  const TSMC =
    '依客戶之訂單與其提供之產品設計說明，以從事製造與銷售積體電路\r\n以及其他晶圓半導體裝置。提供前述產品之封裝與測試服務、積體電\r\n路之電腦輔助設計技術服務。提供製造光罩及其設計服務。'
  const EVERGREEN =
    '船舶運送業、船務代理業\r\n貨櫃集散站經營業\r\n除許可業務外，得經營法令非禁止或限制之業務'
  const FOXCONN =
    '電腦系統設備及其週邊之連接器等\r\n線纜組件及殼體,基座之開發、設計、製造及銷售等\r\n精密模具之製造及銷售等'
  const TDR_911868 = '生產製造及銷售LED裝飾燈、白熾裝飾燈、\r\n舞台燈及LED照明燈具等產品'

  it('joins a text hard-wrapped at a fixed width into one paragraph', () => {
    expect(businessParagraphs(TSMC)).toEqual([
      '依客戶之訂單與其提供之產品設計說明，以從事製造與銷售積體電路以及其他晶圓半導體裝置。提供前述產品之封裝與測試服務、積體電路之電腦輔助設計技術服務。提供製造光罩及其設計服務。',
    ])
  })

  it('keeps one business per line when the lines are a list', () => {
    expect(businessParagraphs(EVERGREEN)).toEqual([
      '船舶運送業、船務代理業',
      '貨櫃集散站經營業',
      '除許可業務外，得經營法令非禁止或限制之業務',
    ])
    // The middle line is the widest, but alone: no fixed width, so it does not swallow the next.
    expect(businessParagraphs(FOXCONN)).toEqual([
      '電腦系統設備及其週邊之連接器等',
      '線纜組件及殼體,基座之開發、設計、製造及銷售等',
      '精密模具之製造及銷售等',
    ])
  })

  it('carries on a line cut mid-list', () => {
    expect(businessParagraphs(TDR_911868)).toEqual([
      '生產製造及銷售LED裝飾燈、白熾裝飾燈、舞台燈及LED照明燈具等產品',
    ])
  })

  it('starts a paragraph at an enumerated item and keeps a space inside Latin words', () => {
    expect(
      businessParagraphs('1.晶圓代工及\r\n服務\r\n2.IC design and\r\nsales\r\n（3）其他'),
    ).toEqual(['1.晶圓代工及服務', '2.IC design and sales', '（3）其他'])
  })

  it('has nothing for no text', () => {
    expect(businessParagraphs(null)).toEqual([])
    expect(businessParagraphs(' \r\n ')).toEqual([])
  })
})

describe('websiteHref', () => {
  it('adds a scheme when Yahoo leaves it out and refuses anything but http(s)', () => {
    expect(websiteHref('https://www.tsmc.com')).toBe('https://www.tsmc.com')
    expect(websiteHref('www.example.com.tw')).toBe('https://www.example.com.tw')
    expect(websiteHref('javascript:alert(1)')).toBeNull()
    expect(websiteHref(null)).toBeNull()
  })
})

describe('hasCompanyFacts', () => {
  // 2881A, 030001 and 020000 answer with every field empty (Yahoo fundamental, 2026-12-11).
  const blank: CompanyProfile = {
    nameEn: null,
    sector: '金融業',
    founded: null,
    listed: null,
    chairman: null,
    president: null,
    spokesperson: null,
    business: null,
    website: null,
    address: null,
    phone: null,
    auditor: null,
    transferAgent: null,
    capital: null,
    shares: null,
    directorsHolding: null,
    updated: Date.UTC(2026, 11, 11),
  }

  it('finds nothing in an all-empty answer, the sector alone included', () => {
    expect(hasCompanyFacts(blank)).toBe(false)
    expect(hasCompanyFacts({ ...blank, chairman: 'N/A' })).toBe(false)
  })

  it('finds any one fact', () => {
    expect(hasCompanyFacts({ ...blank, chairman: '魏哲家' })).toBe(true)
    expect(hasCompanyFacts({ ...blank, capital: 259_323_649_700 })).toBe(true)
  })

  it('treats Yahoo’s placeholders as missing', () => {
    expect(companyText('N/A')).toBeNull()
    expect(companyText(' n/a ')).toBeNull()
    expect(companyText('黃仁昭')).toBe('黃仁昭')
    expect(companyText(null)).toBeNull()
  })
})
