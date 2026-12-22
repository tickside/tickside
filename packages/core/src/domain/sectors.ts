/**
 * Taiwan sector indices (類股) with the Yahoo ids that quote them and list their constituents.
 * Taken from Yahoo's sector page (`tw.stock.yahoo.com/class`, StockClassesStore) on 2026-12-04:
 * `symbol` is the page's `canonicalId` — the symbol `stockList` answers with — not its
 * `symbolId`. Sectors without an index on Yahoo (ETF, warrants, some TPEx groups) are left out.
 * The list rarely changes; re-check it against the page when a sector stops quoting.
 */
export interface Sector {
  /** Yahoo sector id, used to list constituents. */
  id: string
  market: 'tse' | 'otc'
  name: string
  /** Yahoo symbol of the sector index. */
  symbol: string
}

export const SECTORS: readonly Sector[] = [
  { id: '1', market: 'tse', name: '水泥', symbol: '^TCMI' },
  { id: '2', market: 'tse', name: '食品', symbol: '^TFII' },
  { id: '3', market: 'tse', name: '塑膠', symbol: '^TPLI' },
  { id: '4', market: 'tse', name: '紡織', symbol: '^TTII' },
  { id: '6', market: 'tse', name: '電機機械', symbol: '^TMAI' },
  { id: '7', market: 'tse', name: '電器電纜', symbol: '^TEEI' },
  { id: '37', market: 'tse', name: '化學', symbol: 'CHI.TW' },
  { id: '38', market: 'tse', name: '生技', symbol: 'BIM.TW' },
  { id: '9', market: 'tse', name: '玻璃', symbol: '^TGLI' },
  { id: '10', market: 'tse', name: '造紙', symbol: '^TPAI' },
  { id: '11', market: 'tse', name: '鋼鐵', symbol: '^TSTI' },
  { id: '12', market: 'tse', name: '橡膠', symbol: '^TRUI' },
  { id: '13', market: 'tse', name: '汽車', symbol: '^TAUI' },
  { id: '40', market: 'tse', name: '半導體', symbol: 'SEC.TW' },
  { id: '41', market: 'tse', name: '電腦週邊', symbol: 'CPE.TW' },
  { id: '42', market: 'tse', name: '光電', symbol: 'OPE.TW' },
  { id: '43', market: 'tse', name: '通訊網路', symbol: 'COI.TW' },
  { id: '44', market: 'tse', name: '電子零組件', symbol: 'EPC.TW' },
  { id: '45', market: 'tse', name: '電子通路', symbol: 'EPD.TW' },
  { id: '46', market: 'tse', name: '資訊服務', symbol: 'INS.TW' },
  { id: '47', market: 'tse', name: '其他電子', symbol: 'OTE.TW' },
  { id: '19', market: 'tse', name: '營建', symbol: '^TCOI' },
  { id: '20', market: 'tse', name: '航運', symbol: '^TTPI' },
  { id: '21', market: 'tse', name: '觀光餐旅', symbol: '^THOI' },
  { id: '22', market: 'tse', name: '金融業', symbol: '^TFNI' },
  { id: '24', market: 'tse', name: '貿易百貨', symbol: '^TDEI' },
  { id: '39', market: 'tse', name: '油電燃氣', symbol: 'OGE.TW' },
  { id: '30', market: 'tse', name: '其他', symbol: '^TOTI' },
  { id: '95', market: 'tse', name: '運動休閒', symbol: 'IX0187.TW' },
  { id: '96', market: 'tse', name: '居家生活', symbol: 'IX0188.TW' },
  { id: '94', market: 'tse', name: '數位雲端', symbol: 'IX0186.TW' },
  { id: '93', market: 'tse', name: '綠能環保', symbol: 'IX0185.TW' },
  { id: '124', market: 'otc', name: '紡織', symbol: '^OTII' },
  { id: '125', market: 'otc', name: '電機', symbol: '^OMAI' },
  { id: '151', market: 'otc', name: '化學', symbol: '^OCHI' },
  { id: '121', market: 'otc', name: '生技', symbol: '^OBCI' },
  { id: '130', market: 'otc', name: '鋼鐵', symbol: '^OSTI' },
  { id: '153', market: 'otc', name: '半導體', symbol: '^NOSEMI' },
  { id: '154', market: 'otc', name: '電腦週邊', symbol: '^NOPCI' },
  { id: '155', market: 'otc', name: '光電', symbol: '^NOOPTI' },
  { id: '156', market: 'otc', name: '通訊網路', symbol: '^OCMI' },
  { id: '157', market: 'otc', name: '電子零組件', symbol: '^NOECI' },
  { id: '158', market: 'otc', name: '電子通路', symbol: '^NOECHI' },
  { id: '159', market: 'otc', name: '資訊服務', symbol: '^NOESEI' },
  { id: '160', market: 'otc', name: '其他電子', symbol: 'OES.TWO' },
  { id: '138', market: 'otc', name: '營建', symbol: '^OCOI' },
  { id: '139', market: 'otc', name: '航運', symbol: '^OTPI' },
  { id: '140', market: 'otc', name: '觀光餐旅', symbol: '^OHOI' },
  { id: '142', market: 'otc', name: '居家生活', symbol: 'IX0191.TWO' },
  { id: '169', market: 'otc', name: '文化創意', symbol: 'CCI.TWO' },
  { id: '171', market: 'otc', name: '電子商務', symbol: 'IX0190.TWO' },
  { id: '145', market: 'otc', name: '其他', symbol: 'OCS.TWO' },
  { id: '97', market: 'otc', name: '綠能環保', symbol: 'IX0189.TWO' },
]

/**
 * The sector a quote names (`半導體`, and `櫃半導體` for an OTC stock); `null` for none, an ETF or
 * the innovation board. All 53 checked against their members on 2026-12-22.
 */
export function sectorNamed(market: 'tse' | 'otc', name: string): Sector | null {
  const plain = market === 'otc' ? name.replace(/^櫃/, '') : name
  return SECTORS.find((sector) => sector.market === market && sector.name === plain) ?? null
}

export function sectorsOf(market: 'tse' | 'otc'): Sector[] {
  return SECTORS.filter((sector) => sector.market === market)
}
