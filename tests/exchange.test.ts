import { describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import readExcel from 'read-excel-file/node'
import { detectPlatform, guessTargets, headerRow, LAYOUTS, orders, readRow, readStage, table, toVcf, type OutLead } from '../shared/exchange'
import { decodeText, parseDelimited, toCsv, toXlsx } from '../shared/xlsx'
import { dateOrder, readDate, readMoment, readMoney } from '../shared/dates'

const read = (csv: string) => { const t = parseDelimited(csv), h = t[headerRow(t)], rows = t.slice(headerRow(t) + 1), map = guessTargets(h); return { from: detectPlatform(h), map, rows: rows.map((r) => readRow(r, map, h, orders(rows, map))) } }
const out = (p: Partial<OutLead> = {}): OutLead => ({ currency: 'INR', ref: 7, website: 'TravDeals', name: 'Asha Rao', phone: '11001 43210', phone_norm: '911100143210', email: 'Asha@Example.com', city: 'Pune', destination: 'Dubai', service: 'package', travel_date: '2027-01-12', nights: 5, adults: 2, children: 1, budget: 180000, status: 'quoted', state: 'warm', due: 0, priority: 'hot', source: 'Meta Ads', utm_source: 'fb', utm_medium: 'cpc', utm_campaign: 'Winter', page_url: '', owner: 'Omar', owner_email: '', value: 175000, lost_reason: '', message: 'Sea view, please\nNo early flight', created_at: '2026-12-01T06:30:00.000Z', ...p })

describe('reading other platforms', () => {
  it('reads a Meta lead file, keeping the custom question', () => {
    const r = read('id\tcreated_time\tad_id\tad_name\tcampaign_name\tform_id\tform_name\tis_organic\tplatform\twhich_month_do_you_want_to_travel?\tfull_name\tphone_number\temail\tlead_status\nl:123\t2026-12-01T10:22:33+05:30\tag:1\tDubai video\tDubai Dec\tf:9\tDubai form\tfalse\tig\tlate_january\tRohan Mehta\tp:+911100445678\trohan@example.com\tCREATED\n')
    expect(r.from).toBe('Meta lead ads')
    const l = r.rows[0].lead
    expect(l).toMatchObject({ name: 'Rohan Mehta', phone: '+911100445678', source: 'Meta Ads', utm_campaign: 'Dubai Dec', created_at: '2026-12-01T04:52:33.000Z' })
    expect(l.message).toContain('Travel date: late january'); expect(l.message).toContain('ad name: Dubai video')
  })
  it('reads UTF-16 files', () => { const s = '\ufeffname\tphone\nआशा\t1100143210', b = new Uint8Array(new Uint16Array([...s].map((c) => c.charCodeAt(0))).buffer); expect(parseDelimited(decodeText(b))[1][0]).toBe('आशा') })
  it('joins first and last names and maps Zoho statuses', () => {
    const r = read('Record Id,Lead Owner,First Name,Last Name,Company,Email,Mobile,Lead Source,Lead Status,Created Time,Description\nzcrm_1,Omar Khan,Neha,Shah,-,neha@example.com,1100222233,Facebook,Not Contacted,2026-11-03 14:05:00,"Honeymoon, 4 nights"\nzcrm_2,Omar Khan,Raj,Jain,-,,11002 22234,Cold Call,Junk Lead,2026-11-04 09:00:00,')
    expect(r.from).toBe('Zoho CRM'); expect(r.rows[0].lead).toMatchObject({ name: 'Neha Shah', status: 'new', source: 'Meta Ads', message: 'Honeymoon, 4 nights', created_at: '2026-11-03T08:35:00.000Z' }); expect(r.rows[0].owner).toBe('Omar Khan'); expect(r.rows[1].lead.status).toBe('lost')
  })
  it('knows IndiaMART, HubSpot, LeadSquared, Google', () => {
    expect(detectPlatform(['UNIQUE_QUERY_ID', 'SENDER_NAME', 'SENDER_MOBILE', 'QUERY_PRODUCT_NAME'])).toBe('IndiaMART')
    expect(guessTargets(['SENDER_NAME', 'SENDER_MOBILE', 'QUERY_PRODUCT_NAME', 'QUERY_TIME'])).toEqual(['name', 'phone', 'destination', 'created_at'])
    expect(detectPlatform(['Record ID', 'First Name', 'Lifecycle Stage'])).toBe('HubSpot'); expect(detectPlatform(['ProspectID', 'First Name'])).toBe('LeadSquared'); expect(detectPlatform(['Google Click ID', 'Full name'])).toBe('Google Ads lead forms')
  })
  it('never drops what it cannot place', () => {
    const r = read('Name,Mobile,Travel Date,Budget,Hotel Preference,Email\nAmit,"1100143210, 1100556789",mid May,flexible,5 star,none')
    const { lead, notes } = r.rows[0]
    expect(lead.travel_date).toBeNull(); expect(lead.phone).toBe('1100143210'); expect(notes.length).toBe(2)
    for (const x of ['1100556789', 'mid May', 'flexible', '5 star', 'none']) expect(lead.message).toContain(x)
  })
  it('catches numbers Excel has shortened', () => { const r = read('Name,Phone\nAmit,9.19877E+11'); expect(r.rows[0].lead.phone).toBe(''); expect(r.rows[0].notes[0]).toMatch(/Excel/) })
  it('finds headings below a title row and skips blank rows', () => { const r = read('December enquiries,,\nGuest Name,Contact No,Destination\nAsha,1100143210,Goa\n,,\n'); expect(r.rows.length).toBe(1); expect(r.rows[0].lead).toMatchObject({ name: 'Asha', phone: '1100143210', destination: 'Goa' }) })
  it('understands stages', () => { for (const [a, b] of [['Not Interested', 'lost'], ['Closed - Converted', 'won'], ['Closed - Not Converted', 'lost'], ['Attempted to Contact', 'contacted'], ['Quotation sent', 'quoted'], ['Open - Not Contacted', 'new'], ['About to pay', 'negotiation'], ['Quote sent', 'quoted'], ['CREATED', 'new'], ['xyzzy', undefined]]) expect(readStage(a!).status, a).toBe(b) })
})
describe('dates and money', () => {
  it('settles day and month order from the whole column', () => { expect(dateOrder(['04/05/2026', '04/25/2026'])).toBe('mdy'); expect(readDate('04/05/2026', 'mdy')).toBe('2026-04-05'); expect(readDate('04/05/2026')).toBe('2026-05-04') })
  it('reads the usual ways of writing a date', () => { for (const s of ['12 Jan 2027', '12th January, 2027', 'Jan 12, 2027', '12-Jan-27', '12/01/2027', '2027-01-12T09:00', '46399']) expect(readDate(s), s).toBe('2027-01-12'); for (const s of ['31/02/2027', 'next week', 'May 2027', '']) expect(readDate(s), s).toBeNull() })
  it('reads times as Indian time', () => { expect(readMoment('01/12/2026 6:30 pm')).toBe('2026-12-01T13:00:00.000Z') })
  it('reads Indian money', () => { expect(readMoney('1.5 lakh')).toBe(150000); expect(readMoney('₹1,85,000/-')).toBe(185000); expect(readMoney('50k')).toBe(50000); expect(readMoney('80000 - 100000')).toBe(80000); expect(readMoney('flexible')).toBeNull() })
})
describe('export', () => {
  const full = LAYOUTS.find((l) => l.key === 'full')!
  it('comes back the same through CSV and Excel', async () => {
    const t = table(full, [out(), out({ ref: 8, name: '=1+1', travel_date: null, status: 'lost', lost_reason: 'Price too high', service: 'visa' })])
    for (const rows of [parseDelimited(toCsv(t)), (await readExcel(Buffer.from(toXlsx(t))))[0].data as unknown[][]]) {
      const h = rows[0].map(String), map = guessTargets(h); expect(detectPlatform(h)).toBe('Travel CRM')
      const [a, b] = rows.slice(1).map((r) => readRow(r as unknown[], map, h, orders(rows.slice(1) as unknown[][], map)))
      expect(a.notes).toEqual([]); expect(a.website).toBe('TravDeals'); expect(a.owner).toBe('Omar')
      expect(a.lead).toMatchObject({ name: 'Asha Rao', phone: '11001 43210', destination: 'Dubai', service: 'package', travel_date: '2027-01-12', nights: 5, adults: 2, children: 1, budget: 180000, status: 'quoted', priority: 'hot', source: 'Meta Ads', value: 175000, utm_campaign: 'Winter', message: 'Sea view, please\nNo early flight', created_at: '2026-12-01T06:30:00.000Z' })
      expect(b.lead).toMatchObject({ name: '=1+1', status: 'lost', lost_reason: 'Price too high', service: 'visa' })
    }
  })
  it('never lets a cell run as a formula', () => { expect(toCsv([['=HYPERLINK("x")', '+91 11001', '-5', '@a']])).toBe('\ufeff"\'=HYPERLINK(""x"")",+91 11001,-5,\'@a'); expect(strFromU8(unzipSync(toXlsx([['a'], ['=1+1']]))['xl/worksheets/sheet1.xml'])).not.toContain('<f>') })
  it('fills what each platform requires', () => {
    for (const l of LAYOUTS.filter((x) => x.cols.length)) { const [h, r] = table(l, [out({ name: 'Madonna' })]); expect(new Set(h).size, l.key).toBe(h.length); if (h.includes('Last Name') && l.key !== 'google') expect(r[h.indexOf('Last Name')], l.key).toBe('Madonna') }
    expect(table(LAYOUTS.find((l) => l.key === 'meta')!, [out(), out({ phone_norm: '', email: '' })])).toEqual([['email', 'phone', 'fn', 'ln', 'ct', 'country'], ['asha@example.com', '911100143210', 'asha', 'rao', 'pune', 'IN']])
  })
  it('writes contacts a phone can open', () => { const v = toVcf([out({ name: 'Rao, Asha; Mrs' })]); expect(v).toContain('TEL;TYPE=CELL:+911100143210'); expect(v).toContain('FN:Rao\\, Asha\\; Mrs'); expect(v.split('\r\n').at(-2)).toBe('END:VCARD') })
})
