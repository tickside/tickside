import type { Flow, InstitutionalFlows } from '../../domain/chips'

type Key = keyof InstitutionalFlows

/**
 * Row names of TWSE BFI82U and TPEx insti/summary across their formats (data-sources §BFI82U):
 * 2004 has 外資; 2012 外資及陸資; 2015 splits 自營商 in two; 2018 adds 外資自營商. TPEx indents
 * its sub-rows and adds 外資及陸資合計 (foreign with its dealers), which is skipped.
 */
const ROWS: Record<string, Key> = {
  外資: 'foreign',
  外資及陸資: 'foreign',
  '外資及陸資(不含外資自營商)': 'foreign',
  '外資及陸資(不含自營商)': 'foreign',
  外資自營商: 'foreignDealer',
  投信: 'trust',
  自營商: 'dealer',
  自營商合計: 'dealer',
  '自營商(自行買賣)': 'dealerSelf',
  '自營商(避險)': 'dealerHedge',
  合計: 'total',
  三大法人合計: 'total',
}

const sum = (a: Flow, b: Flow): Flow => ({
  buy: a.buy + b.buy,
  sell: a.sell + b.sell,
  net: a.net + b.net,
})

/**
 * The groups of one report, by row name. Throws (through `fail`) when foreign, trust, dealer or
 * total cannot be found: a report that lost a row must not read as zero.
 */
export function readInstitutionalRows(
  rows: readonly (readonly string[])[],
  amount: (text: string | undefined) => number,
  fail: (message: string) => never,
): InstitutionalFlows {
  const flows: Partial<Record<Key, Flow>> = {}
  for (const [rawName, buy, sell, net] of rows) {
    // TPEx indents sub-rows with U+3000 and marks the total with a footnote star.
    const key = ROWS[(rawName ?? '').replace(/^[\s　]+/, '').replace(/\*$/, '')]
    if (key) flows[key] = { buy: amount(buy), sell: amount(sell), net: amount(net) }
  }
  const { foreign, foreignDealer, trust, dealerSelf, dealerHedge, total } = flows
  const dealer = flows.dealer ?? (dealerSelf && dealerHedge ? sum(dealerSelf, dealerHedge) : null)
  if (!foreign || !trust || !dealer || !total) {
    const missing = (['foreign', 'trust', 'dealer', 'total'] as const).filter(
      (key) => !(key === 'dealer' ? dealer : flows[key]),
    )
    return fail(`institutional rows missing: ${missing.join(', ')}`)
  }
  return {
    foreign,
    foreignDealer: foreignDealer ?? null,
    trust,
    dealer,
    dealerSelf: dealerSelf ?? null,
    dealerHedge: dealerHedge ?? null,
    total,
  }
}
