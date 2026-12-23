import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync } from 'node:fs'
import { DESTINATIONS, findDestination } from '../shared/destinations'
import { PHOTOS, coverRef, photoFor } from '../shared/photos'

// Steps that are not a sight, and sights we could not find a freely licensed photo of. They print without a picture.
const PLAIN = /pick-?up|check-?(in|out)|leisure|at rest|acclimatisation|^bonfire|^bbq|^indian lunch|^cultural show|emporium|^mall road$/i
const NO_PHOTO = ['Museum of the Future', 'Dubai Miracle Garden', 'Garjiya Devi Temple', 'Corbett Falls', 'Corbett Museum, Kaladhungi', 'Cheeyappara and Valara falls', 'Echo Point', 'Kalaripayattu show', 'Saheliyon ki Bari', 'Pampore saffron fields', 'Betaab Valley', 'Chandanwari', 'Shankaracharya Temple', 'Atal Tunnel', 'Ganga aarti', 'Kempty Falls', 'Hall of Fame', 'Spice plantation lunch', 'Natural Bridge', 'North Bay', 'Kelingking Beach', 'Broken Beach', 'Bali swing', 'Wings of Time', 'Dragon Bridge', 'Ba Na Hills cable car', 'Golden Bridge', 'French Village', 'Davis Falls', 'World Peace Pagoda, Pokhara', 'Buddha Dordenma', 'Memorial Chorten, Thimphu', 'Baku Boulevard', 'Maiden Tower', 'Ateshgah Fire Temple', 'Heydar Aliyev Centre', 'Panfilov Park', 'Kok Tobe', 'Afrosiyob train', 'Lyabi-Hauz', 'Tashkent metro', 'Gion', 'Petite France', 'Hwaseong Fortress, Suwon', 'Amman Citadel']
const cover = (destination: string) => coverRef({ cover_media_id: null, pictures: 'photo', destination, title: '' })

describe('built-in photographs', () => {
  it('has a file, a small copy and a credit for every entry, and no stray files', () => {
    for (const p of PHOTOS) expect([p.id, existsSync(`public/photos/${p.id}.jpg`), existsSync(`public/photos/s/${p.id}.jpg`), !!p.by, /^(CC BY|CC0|Public)/.test(p.lic), /^https:/.test(p.url)]).toEqual([p.id, true, true, true, true, true])
    expect(new Set(PHOTOS.map((p) => p.id)).size).toBe(PHOTOS.length)
    expect(readdirSync('public/photos').filter((f) => f.endsWith('.jpg')).length).toBe(PHOTOS.length)
  })
  it('gives every destination its own cover', () => {
    const covers = DESTINATIONS.map((d) => cover(d.name)); expect(covers).not.toContain(null); expect(new Set(covers).size).toBe(covers.length)
  })
  it('opens a one-city quote on that city', () => {
    const want: Record<string, string> = { Rome: 'colosseum', Venice: 'gondola-ride-venice', Istanbul: 'istanbul', Vienna: 'schonbrunn-palace', Toronto: 'cn-tower', 'Las Vegas': 'las-vegas-strip', London: 'big-ben', Melbourne: 'twelve-apostles' }
    for (const [c, id] of Object.entries(want)) expect(cover(c)).toBe(`p:${id}`)
  })
  it('has a photo for every sight in the built-in plans except the ones listed', () => {
    const missing = new Set<string>()
    for (const d of DESTINATIONS) for (const [title, city, , acts] of [d.arrive, ...d.days]) for (const a of acts) if (!PLAIN.test(a) && !photoFor(a, `${title} ${city} ${d.name}`)) missing.add(a)
    expect([...missing].sort()).toEqual([...NO_PHOTO].sort())
  })
  it('does not put a city picture on a sight it does not show', () => {
    for (const a of ['Tokyo Tower', 'Kathmandu food walk', 'Phuket night market', 'Hong Kong Museum of Art']) expect(photoFor(a, a.split(' ')[0])).toBeUndefined()
  })
})
describe('finding a destination from what the lead asked for', () => {
  const cases: [string, string][] = [['Phuket 5 nights', 'phuket-krabi'], ['Bangkok and Pattaya', 'thailand'], ['Macau', 'hong-kong'], ['Santorini honeymoon', 'greece'], ['USA west coast', 'usa-west'], ['Lapland', 'finland'], ['Cape Town', 'south-africa'], ['Paris', 'europe'], ['London', 'uk'], ['corbet safari', 'corbett'], ['Uzbekistan', 'uzbekistan'], ['Serengeti', 'tanzania']]
  it.each(cases)('%s', (t, key) => expect(findDestination(t)?.key).toBe(key))
  it('does not find Oman inside Romania', () => expect(findDestination('Romania')).toBeUndefined())
})
