import type { Day, SceneKey } from '../../shared/types'

const RULES: [RegExp, SceneKey][] = [
  // A desert safari is about dunes, so the trip's own art suits it better than the jungle.
  [/burj|dubai|abu dhabi|marina|palm jum|atlantis/i, 'dubai'],
  [/backwater|houseboat|alleppey|alappuzha|kumarakom|munnar|thekkady|kerala|tea (garden|estate)/i, 'kerala'],
  [/(?<!desert )safari(?! world)|jungle|tiger|corbett|ranthambore|national park|dhikala|wildlife|kanha|gir\b/i, 'jungle'],
  [/shikara|dal lake|srinagar|gulmarg|pahalgam|sonamarg/i, 'kashmir'],
  [/taj mahal|agra|fatehpur/i, 'taj'],
  [/fort|palace|haveli|jaipur|udaipur|jodhpur|jaisalmer|pushkar/i, 'rajasthan'],
  [/manali|shimla|leh|ladakh|nubra|pangong|pass\b|rohtang|solang|snow|himalaya|trek|nainital|mussoorie|auli|spiti|dharamshala/i, 'himalaya'],
  [/swiss|jungfrau|interlaken|lucerne|zurich|titlis|paris|innsbruck|alps/i, 'alps'],
  [/beach|island|snorkel|lagoon|maldives|havelock|neil|goa|phuket|krabi|phi phi|water villa|nusa/i, 'beach'],
  [/temple|ubud|tanah lot|pagoda|wat\b|shrine|hoi an|halong|ha long/i, 'temple'],
  [/singapore|sentosa|bangkok|city tour|skyline|hanoi|gardens by the bay|universal/i, 'city'],
]
/** Picks art that suits each day, so a mixed trip does not repeat one picture. */
export function daySceneFor(d: Pick<Day, 'title' | 'city' | 'activities'>, main: SceneKey): SceneKey {
  for (const s of [d.title, d.activities.join(' '), d.city]) for (const [re, k] of RULES) if (re.test(s)) return k
  return main
}
