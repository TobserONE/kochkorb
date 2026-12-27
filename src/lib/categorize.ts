// Automatische Kategorie: 1. gelerntes Haushalts-Gedächtnis, 2. Wörterbuch
// (exakt), 3. Wortende bei Komposita ("Vollkornbrot" → "brot"), sonst Sonstiges.

import { nameKey } from './normalize'

export const CATEGORY_NAMES = [
  'Obst & Gemüse', 'Brot & Backwaren', 'Kühlregal', 'Fleisch & Fisch', 'Tiefkühl',
  'Nudeln, Reis & Konserven', 'Backen & Gewürze', 'Süßes & Snacks', 'Getränke',
  'Drogerie & Haushalt', 'Sonstiges',
] as const
export type CategoryName = (typeof CATEGORY_NAMES)[number]

const RAW: Record<CategoryName, string> = {
  'Obst & Gemüse': `apfel birne banane orange mandarine clementine zitrone limette grapefruit kiwi mango
    ananas avocado traube weintraube erdbeere himbeere heidelbeere blaubeere brombeere johannisbeere kirsche
    pfirsich nektarine aprikose pflaume zwetschge melone wassermelone granatapfel feige dattel beeren
    tomate kirschtomate cocktailtomate gurke salatgurke paprika zucchini aubergine karotte möhre kartoffel
    süßkartoffel zwiebel rote_zwiebel frühlingszwiebel lauchzwiebel schalotte knoblauch lauch porree sellerie
    staudensellerie knollensellerie fenchel brokkoli blumenkohl rosenkohl weißkohl rotkohl wirsing spitzkohl
    grünkohl kohlrabi spinat babyspinat mangold rucola feldsalat eisbergsalat kopfsalat romanasalat salat
    radieschen rettich rote_bete kürbis hokkaido butternut pilz champignon steinpilz pfifferling austernpilz
    mais zuckerschote erbse_frisch bohne_grün grüne_bohne spargel ingwer chili peperoni petersilie
    schnittlauch basilikum koriander dill minze rosmarin thymian salbei kresse kräuter avocado pastinake
    rhabarber`,
  'Brot & Backwaren': `brot brötchen toast toastbrot baguette ciabatta laugenbrezel brezel croissant
    vollkornbrot knäckebrot tortilla wrap fladenbrot pita burgerbrötchen hotdogbrötchen semmel zwieback
    kuchen hefezopf bagel`,
  Kühlregal: `milch vollmilch hafermilch sojamilch mandelmilch butter margarine sahne schlagsahne
    saure_sahne schmand crème_fraîche creme_fraiche quark magerquark joghurt naturjoghurt skyr kefir
    buttermilch käse gouda emmentaler parmesan mozzarella feta hirtenkäse frischkäse ricotta mascarpone
    cheddar bergkäse camembert brie halloumi hüttenkäse ei eier tofu tempeh hummus pesto frischhefe hefe
    blätterteig pizzateig mürbeteig schinken kochschinken salami aufschnitt speck bacon wiener würstchen
    lachs_geräuchert räucherlachs gnocchi frische_nudel tortellini`,
  'Fleisch & Fisch': `fleisch hack hackfleisch rinderhack gemischtes_hack hähnchen hähnchenbrust
    hähnchenbrustfilet hähnchenschenkel hühnchen pute putenbrust schnitzel steak rind rindfleisch
    gulasch schwein schweinefleisch kotelett filet lamm bratwurst wurst chorizo fisch lachs lachsfilet
    thunfisch_frisch kabeljau seelachs forelle garnele shrimp scampi muschel`,
  Tiefkühl: `tiefkühl tk erbse erbsen_tk tiefkühlerbse pizza_tk tiefkühlpizza eis speiseeis
    pommes kroketten fischstäbchen spinat_tk tiefkühlspinat beerenmischung kräuter_tk rahmspinat`,
  'Nudeln, Reis & Konserven': `nudel pasta spaghetti penne fusilli tagliatelle lasagneplatte makkaroni
    farfalle rigatoni reis basmatireis jasminreis risottoreis milchreis couscous bulgur quinoa linse
    rote_linse kichererbse kidneybohne weiße_bohne bohne mais_dose tomate_dose dosentomate gehackte_tomate
    passierte_tomate passata tomatenmark tomatensoße kokosmilch thunfisch brühe gemüsebrühe haferflocke
    müsli cornflakes erdnussbutter marmelade konfitüre nutella honig ketchup mayonnaise senf essig
    balsamico öl olivenöl sonnenblumenöl rapsöl sojasauce sojasoße currypaste glasnudel reisnudel
    mie-nudel instantnudel kapern olive oliven gurke_glas gewürzgurke`,
  'Backen & Gewürze': `mehl weizenmehl dinkelmehl zucker puderzucker brauner_zucker rohrzucker vanillezucker
    backpulver natron trockenhefe speisestärke stärke kakao kakaopulver schokoladenstreusel kuvertüre
    mandel gemahlene_mandel haselnuss walnuss nuss rosine salz pfeffer paprikapulver currypulver curry
    kreuzkümmel kümmel zimt muskat muskatnuss oregano majoran chiliflocken cayennepfeffer kurkuma
    lorbeer lorbeerblatt nelke vanille vanilleschote gelatine agar sesam leinsamen chiasamen
    sonnenblumenkern kürbiskern kokosraspel gewürz gewürzmischung`,
  'Süßes & Snacks': `schokolade süßigkeit gummibärchen keks kekse chips cracker salzstange popcorn
    nüsse_snack studentenfutter müsliriegel riegel bonbon praline erdnuss eiscreme`,
  Getränke: `wasser mineralwasser sprudel saft apfelsaft orangensaft zitronensaft limonade cola
    eistee tee kaffee espresso kaffeebohne kaffeepad bier wein weißwein rotwein sekt prosecco sirup`,
  'Drogerie & Haushalt': `klopapier toilettenpapier küchenrolle taschentuch spülmittel spülmaschinentab
    waschmittel weichspüler müllbeutel alufolie frischhaltefolie backpapier gefrierbeutel zahnpasta
    zahnbürste duschgel shampoo seife deo rasierer schwamm putzmittel batterie kerze serviette`,
  Sonstiges: ``,
}

const DICT = new Map<string, CategoryName>()
for (const cat of CATEGORY_NAMES) {
  for (const raw of RAW[cat].split(/\s+/)) {
    if (!raw) continue
    const key = nameKey(raw.replace(/_/g, ' '))
    if (!DICT.has(key)) DICT.set(key, cat)
  }
}
const SUFFIXES = [...DICT.keys()].filter((k) => !k.includes(' ') && k.length >= 4).sort((a, b) => b.length - a.length)

export function guessCategory(key: string): CategoryName {
  if (!key) return 'Sonstiges'
  const exact = DICT.get(key)
  if (exact) return exact
  const last = key.split(' ').pop()!
  const lastHit = DICT.get(last)
  if (lastHit) return lastHit
  for (const s of SUFFIXES) {
    if (last.endsWith(s)) return DICT.get(s)!
  }
  return 'Sonstiges'
}

export interface CategoryRow { id: string; name: string; deleted?: boolean }
export interface MemoryRow { name_key: string; category_id: string; deleted?: boolean }

/** Kategorie-ID für einen neuen Eintrag. */
const CANNED_UNITS = new Set(['Dose', 'Glas'])

export function categoryFor(key: string, categories: CategoryRow[], memory: MemoryRow[], unit?: string | null): string | null {
  const live = categories.filter((c) => !c.deleted)
  const learned = memory.find((m) => !m.deleted && m.name_key === key)
  if (learned && live.some((c) => c.id === learned.category_id)) return learned.category_id
  // „1 Dose Tomaten“ steht im Konservenregal, nicht beim Gemüse
  const canned = unit && CANNED_UNITS.has(unit) ? live.find((c) => c.name.includes('Konserven'))?.id : undefined
  if (canned) return canned
  const name = guessCategory(key)
  return live.find((c) => c.name === name)?.id ?? live.find((c) => c.name === 'Sonstiges')?.id ?? null
}

/** Einträge nach Kategorien in Haushalts-Reihenfolge gruppieren; Unbekanntes kommt ans Ende. */
export function sectionsByCategory<T, C extends { id: string; name: string }>(items: T[], sortedCats: C[], idOf: (t: T) => string | null) {
  const out = [...sortedCats.map((c) => ({ id: c.id, name: c.name, items: [] as T[] })), { id: 'none', name: 'Ohne Kategorie', items: [] as T[] }]
  const byId = new Map(out.map((s) => [s.id, s]))
  for (const t of items) (byId.get(idOf(t) ?? 'none') ?? byId.get('none')!).items.push(t)
  return out.filter((s) => s.items.length)
}
