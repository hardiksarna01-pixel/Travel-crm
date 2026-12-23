import { Document, Image, Page, pdf, Text, View } from '@react-pdf/renderer'
import type { Booking, Payment } from '../../shared/types'
import { fmtDate, money } from '../../shared/format'
import { rupeesInWords } from '../../shared/words'
import { deep, F, fonts, mix, prep, type PdfBrand, type TripPdf } from './base'
import { DRAW } from './themes'

export type { TripPdf, PdfBrand }
export function TripDoc(t: TripPdf) { const x = prep(t); return <Document title={x.doc.title || x.doc.destination} author={x.brand.name} subject={`Itinerary ${x.ref}`}>{DRAW[t.theme](x)}</Document> }
export async function tripPdf(t: TripPdf): Promise<Blob> { fonts(t.base); return pdf(TripDoc(t)).toBlob() }

export function ReceiptDoc({ booking: b, payment: p, brand, base }: { booking: Booking; payment: Payment; brand: PdfBrand; base: string }) {
  const c = deep(brand.color), soft = '#66555D', bal = Math.max(0, b.total - b.paid), A = F('Anek')
  const Row = ({ a, v, strong }: { a: string; v: string; strong?: boolean }) => <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 0.7, borderColor: '#E8DDD2' }}><Text style={{ color: soft }}>{a}</Text><Text style={{ fontWeight: strong ? 700 : 500, maxWidth: 260, textAlign: 'right' }}>{v}</Text></View>
  return <Document title={`Receipt ${b.ref}`} author={brand.name}><Page size="A5" style={{ padding: 32, fontFamily: 'Hind', fontSize: 10, color: '#2A1C22', backgroundColor: '#FFFFFF' }}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 2, borderColor: brand.color, paddingBottom: 10, marginBottom: 14 }}><View style={{ maxWidth: 230 }}>{brand.logo_id ? <Image src={`${base}/api/media/${brand.logo_id}`} style={{ height: 30, objectFit: 'contain', objectPosition: 'left', marginBottom: 3 }} /> : <Text style={{ fontFamily: A, fontWeight: 700, fontSize: 17, color: c }}>{brand.name}</Text>}<Text style={{ fontSize: 8.5, color: soft, lineHeight: 1.45 }}>{[brand.address, [brand.phone, brand.email].filter(Boolean).join('   '), brand.gstin && `GSTIN ${brand.gstin}`].filter(Boolean).join('\n')}</Text></View>
      <View style={{ alignItems: 'flex-end' }}><Text style={{ fontFamily: A, fontWeight: 700, fontSize: 15 }}>Payment receipt</Text><Text style={{ fontSize: 9, color: soft }}>{fmtDate(p.paid_at)}</Text><Text style={{ fontSize: 9, color: soft }}>Booking {brand.quote_prefix}-{b.ref}</Text></View></View>
    <View style={{ backgroundColor: mix(brand.color, '#ffffff', 0.91), borderRadius: 7, padding: 14, marginBottom: 10 }}><Text style={{ color: soft }}>Received with thanks from {b.customer}</Text><Text style={{ fontFamily: A, fontWeight: 700, fontSize: 26, color: c, lineHeight: 1.25 }}>{money(p.amount)}</Text><Text style={{ fontSize: 9 }}>{rupeesInWords(p.amount)}</Text></View>
    <Row a="Towards" v={[b.destination, b.start_date && `from ${fmtDate(b.start_date)}`].filter(Boolean).join(' ')} /><Row a="Paid by" v={[p.mode, p.reference].filter(Boolean).join(', ')} /><Row a="Package total" v={money(b.total)} /><Row a="Received so far" v={money(b.paid)} /><Row a="Balance" v={bal ? money(bal) : 'Nothing due'} strong />
    <Text style={{ position: 'absolute', left: 32, right: 32, bottom: 26, fontSize: 8, color: soft, textAlign: 'center' }}>This is a computer-generated receipt and needs no signature. Subject to realisation of cheques.</Text>
  </Page></Document>
}
export async function receiptPdf(a: Parameters<typeof ReceiptDoc>[0]): Promise<Blob> { fonts(a.base); return pdf(ReceiptDoc(a)).toBlob() }
