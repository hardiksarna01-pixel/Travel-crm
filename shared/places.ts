/** Areas travel companies sell, with the cities and spellings that belong to each. The first name is the one shown. */
const AREAS: string[][] = [
  ['Dubai', 'dubai', 'abu dhabi', 'uae', 'sharjah', 'ras al khaimah'], ['Bali', 'bali', 'ubud', 'kuta', 'seminyak', 'nusa penida', 'gili', 'indonesia', 'nusa dua'], ['Thailand', 'thailand', 'bangkok', 'phuket', 'pattaya', 'krabi', 'koh samui', 'chiang mai', 'phi phi'],
  ['Singapore', 'singapore', 'sentosa'], ['Malaysia', 'malaysia', 'kuala lumpur', 'langkawi', 'genting', 'penang'], ['Maldives', 'maldives', 'male city'], ['Vietnam', 'vietnam', 'hanoi', 'da nang', 'danang', 'ha long', 'halong', 'ho chi minh', 'phu quoc', 'hoi an', 'sapa'], ['Cambodia', 'cambodia', 'siem reap'],
  ['Sri Lanka', 'sri lanka', 'srilanka', 'colombo', 'kandy', 'bentota', 'nuwara eliya'], ['Mauritius', 'mauritius'], ['Seychelles', 'seychelles'], ['Nepal', 'nepal', 'kathmandu', 'pokhara', 'muktinath'], ['Bhutan', 'bhutan', 'thimphu', 'paro', 'punakha'], ['Kailash Mansarovar', 'kailash', 'mansarovar'],
  ['Turkey', 'turkey', 'turkiye', 'istanbul', 'cappadocia', 'antalya'], ['Georgia', 'georgia', 'tbilisi', 'batumi', 'gudauri', 'kazbegi'], ['Azerbaijan', 'azerbaijan', 'baku', 'gabala'], ['Armenia', 'armenia', 'yerevan'], ['Kazakhstan', 'kazakhstan', 'almaty'], ['Uzbekistan', 'uzbekistan', 'tashkent', 'samarkand'],
  ['Egypt', 'egypt', 'cairo', 'hurghada', 'luxor'], ['Kenya', 'kenya', 'masai mara', 'nairobi'], ['Tanzania', 'tanzania', 'serengeti', 'zanzibar'], ['South Africa', 'south africa', 'cape town'], ['Oman', 'oman', 'muscat', 'salalah'], ['Qatar', 'qatar', 'doha'], ['Saudi Arabia', 'saudi', 'umrah', 'makkah', 'mecca', 'madinah'], ['Jordan', 'jordan', 'petra'],
  ['Europe', 'europe', 'paris', 'switzerland', 'swiss', 'zurich', 'interlaken', 'lucerne', 'italy', 'rome', 'venice', 'amsterdam', 'france', 'germany', 'austria', 'prague', 'budapest', 'spain', 'barcelona', 'greece', 'santorini', 'croatia', 'scandinavia'], ['United Kingdom', 'united kingdom', 'london', 'uk', 'scotland'], ['Iceland', 'iceland'], ['Russia', 'russia', 'moscow', 'st petersburg'],
  ['USA', 'usa', 'new york', 'las vegas', 'united states'], ['Canada', 'canada', 'toronto', 'vancouver'], ['Japan', 'japan', 'tokyo', 'osaka', 'kyoto'], ['South Korea', 'south korea', 'seoul', 'korea'], ['China', 'china', 'beijing', 'shanghai'], ['Hong Kong', 'hong kong', 'hongkong', 'macau', 'macao'], ['Philippines', 'philippines', 'manila', 'boracay', 'cebu'], ['Australia', 'australia', 'sydney', 'melbourne', 'gold coast'], ['New Zealand', 'new zealand', 'auckland', 'queenstown'],
  ['Jim Corbett', 'corbett', 'corbet', 'ramnagar', 'dhikala', 'jim corbett'], ['Kashmir', 'kashmir', 'srinagar', 'gulmarg', 'pahalgam', 'sonamarg'], ['Vaishno Devi', 'vaishno devi', 'katra'], ['Leh Ladakh', 'ladakh', 'leh', 'pangong', 'nubra', 'kargil'], ['Spiti', 'spiti', 'kaza'],
  ['Himachal', 'himachal', 'shimla', 'manali', 'kullu', 'kasol', 'dharamshala', 'dharamsala', 'mcleodganj', 'dalhousie', 'kufri'], ['Char Dham', 'char dham', 'chardham', 'kedarnath', 'badrinath', 'gangotri', 'yamunotri', 'do dham'], ['Uttarakhand', 'uttarakhand', 'nainital', 'mussoorie', 'rishikesh', 'haridwar', 'auli', 'kausani', 'mukteshwar', 'bhimtal', 'ranikhet', 'lansdowne'],
  ['Rajasthan', 'rajasthan', 'jaipur', 'udaipur', 'jodhpur', 'jaisalmer', 'pushkar', 'mount abu', 'ranthambore', 'ranthambhore', 'bikaner'], ['Golden Triangle', 'golden triangle', 'agra', 'taj mahal', 'delhi agra'], ['Goa', 'goa', 'calangute', 'candolim'], ['Kerala', 'kerala', 'munnar', 'alleppey', 'alappuzha', 'thekkady', 'kochi', 'cochin', 'kovalam', 'wayanad', 'varkala', 'kumarakom'],
  ['Tamil Nadu', 'tamil nadu', 'ooty', 'kodaikanal', 'rameswaram', 'rameshwaram', 'madurai', 'kanyakumari', 'mahabalipuram', 'pondicherry'], ['Karnataka', 'karnataka', 'coorg', 'mysore', 'mysuru', 'hampi', 'chikmagalur', 'bangalore'], ['Andaman', 'andaman', 'port blair', 'havelock', 'neil island', 'swaraj dweep'], ['Lakshadweep', 'lakshadweep', 'agatti'],
  ['Sikkim and Darjeeling', 'sikkim', 'gangtok', 'darjeeling', 'pelling', 'lachung', 'kalimpong'], ['Meghalaya and Assam', 'meghalaya', 'shillong', 'cherrapunji', 'assam', 'kaziranga', 'guwahati', 'dawki', 'north east', 'northeast'], ['Arunachal', 'arunachal', 'tawang'], ['Gujarat', 'gujarat', 'kutch', 'rann', 'somnath', 'dwarka', 'statue of unity', 'gir', 'ahmedabad'],
  ['Madhya Pradesh', 'madhya pradesh', 'khajuraho', 'ujjain', 'kanha', 'bandhavgarh', 'pachmarhi', 'indore', 'omkareshwar'], ['Maharashtra', 'maharashtra', 'mahabaleshwar', 'lonavala', 'shirdi', 'aurangabad', 'mumbai', 'tadoba'], ['Odisha', 'odisha', 'orissa', 'puri', 'bhubaneswar', 'konark'], ['Varanasi and Ayodhya', 'varanasi', 'kashi', 'banaras', 'ayodhya', 'prayagraj'], ['Amritsar', 'amritsar', 'wagah'], ['Andhra and Telangana', 'tirupati', 'araku', 'hyderabad', 'vizag', 'srisailam'],
]
const HOME = new Set(['delhi', 'mumbai', 'ahmedabad', 'bangalore', 'hyderabad', 'indore', 'guwahati', 'kochi', 'cochin'])
const abroadUpTo = AREAS.findIndex((a) => a[0] === 'Jim Corbett')
const RX = AREAS.map((a) => new RegExp(`(?<![a-z])(${a.slice(1).join('|')})(?![a-z])`, 'g'))
export interface Found { area: string; at: number; word: string; abroad: boolean }
/** Every sellable area named in the text, in the order they appear. Departure cities ("ex Mumbai", "from Delhi") are ignored. */
export function areasIn(text: string): Found[] {
  const t = text.toLowerCase().replace(/[^a-z\n]+/g, ' '), out: Found[] = []
  RX.forEach((r, i) => { r.lastIndex = 0; for (let m = r.exec(t); m; m = r.exec(t)) { if (HOME.has(m[1]) && /(?:\b(ex|from|via|between)|\bto and from) (?:[a-z]+ (?:and|or) )?$/.test(t.slice(Math.max(0, m.index - 24), m.index))) continue; out.push({ area: AREAS[i][0], at: m.index, word: m[1], abroad: i < abroadUpTo }); break } })
  return out.sort((a, b) => a.at - b.at)
}
export const areaOf = (text: string) => areasIn(text)[0]
/** True when two destination texts mean the same part of the world. */
export function sameArea(a: string, b: string): boolean {
  const x = areasIn(a), y = areasIn(b); if (x.length && y.length) return x.some((p) => y.some((q) => p.area === q.area))
  const n = (s: string) => s.toLowerCase().replace(/[^a-z\u0900-\u097f]+/g, ' ').trim(); return !!n(a) && !!n(b) && (n(a).includes(n(b)) || n(b).includes(n(a)))
}
export const titleCase = (s: string) => /[a-z]/.test(s) ? s : s.toLowerCase().replace(/(^|[\s(/&-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(And|With|Of|The|To|In|On|From|By|For)\b/g, (w, _x, i) => i ? w.toLowerCase() : w)
