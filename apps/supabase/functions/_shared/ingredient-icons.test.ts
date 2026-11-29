// deno test --no-lock --allow-env --config scan-meal/deno.json _shared/ingredient-icons.test.ts

import { assertEquals as eq } from 'jsr:@std/assert@1'
import { iconFor } from './icon-match.ts'
import { ICON_NAMES } from './icons.generated.ts'
import { INGREDIENT_DRAWINGS, ingredientIconFor, recipeTable } from './ingredient-icons.ts'

const drawn = (name: string) => ingredientIconFor(name)?.name ?? null

// A name that names no file inserts nowhere and fails nothing: it is a line
// that renders blank for ever. So every key and every answer has to be a file.
Deno.test('every recipe drawing is a file in food, and every phrase names one', () => {
  const food = new Set<string>(ICON_NAMES.food)
  for (const icon of Object.keys(INGREDIENT_DRAWINGS)) {
    if (!food.has(icon)) throw new Error(`${icon} is not in assets/icons/food`)
  }
  const known = new Set<string>(Object.values(ICON_NAMES).flat())
  for (const [phrase, icon] of Object.entries(recipeTable())) {
    if (icon !== null && !known.has(icon)) throw new Error(`"${phrase}" -> "${icon}"`)
  }
})

// Phrases are matched against a normalised name, so one with a capital, an
// accent or punctuation in it could never match anything.
Deno.test('every phrase is already in the form it is matched in', () => {
  for (const phrase of Object.keys(recipeTable())) {
    if (!/^[a-z0-9]+( [a-z0-9]+)*$/.test(phrase)) throw new Error(`"${phrase}" can never match`)
  }
})

// Each drawing is reached by at least its own name, or it is a file nothing
// draws.
Deno.test('every recipe drawing is reached by at least one phrase', () => {
  for (const icon of Object.keys(INGREDIENT_DRAWINGS)) {
    const reached = INGREDIENT_DRAWINGS[icon].some((phrase) => drawn(phrase) === icon)
    if (!reached) throw new Error(`no phrase draws ${icon}`)
  }
})

Deno.test('a recipe line reads the way a cook writes it', () => {
  eq(drawn('2 tbsp oyster sauce'), 'oyster-sauce')
  eq(drawn('Light soy sauce'), 'soy-sauce')
  eq(drawn('Dark soy sauce'), 'dark-soy-sauce')
  eq(drawn('3 cloves garlic, minced'), 'garlic')
  eq(drawn('Shallots, sliced'), 'shallots')
  eq(drawn('Bawang merah'), 'shallots')
  eq(drawn('Spring onions, chopped'), 'spring-onion')
  eq(drawn('Chicken thighs, boneless'), 'chicken-thigh')
  eq(drawn('Chicken'), 'whole-chicken')
  eq(drawn('Coconut milk (santan)'), 'coconut-milk')
  eq(drawn('Santan'), 'coconut-milk')
  eq(drawn('Lemongrass stalks, bruised'), 'lemongrass')
  eq(drawn('Belacan'), 'belacan')
  eq(drawn('Star anise'), 'star-anise')
  eq(drawn('Chicken stock'), 'broth-carton')
  eq(drawn('Chicken stock cube'), 'stock-cube')
  eq(drawn('Eggs'), 'eggs')
  eq(drawn('Egg yolks'), 'egg-yolk')
  eq(drawn('Water'), 'water-glass')
  eq(drawn('Salt'), 'salt-shaker')
  eq(drawn('Ground black pepper'), 'black-peppercorns')
  eq(drawn('Red pepper, diced'), 'bell-pepper')
  eq(drawn('Turmeric powder'), 'turmeric-powder')
  eq(drawn('Fresh turmeric'), 'turmeric-root')
  eq(drawn('Turmeric leaf'), null)
  eq(drawn('Beef shin'), 'beef-cubes')
  eq(drawn('Coconut milk, thick'), 'coconut-milk')
  eq(drawn('Kerisik'), 'coconut-flakes')
  eq(drawn('Rempah paste'), 'curry-paste')
})

// The longer phrase decides, whichever table it came from.
Deno.test('the more specific phrase wins', () => {
  eq(drawn('Sweet chilli sauce'), 'sweet-chilli-sauce')
  eq(drawn('Chilli sauce'), 'chilli-sauce')
  eq(drawn('Dried chillies'), 'dried-chilli')
  eq(drawn('Red chillies'), 'chilli')
  eq(drawn('Brown sugar'), 'brown-sugar')
  eq(drawn('Palm sugar'), 'gula-melaka')
  eq(drawn('Olive oil'), 'olive-oil')
  eq(drawn('Vegetable oil'), 'cooking-oil')
  eq(drawn('Rice flour'), 'rice-flour')
  eq(drawn('Glutinous rice flour'), 'glutinous-rice-flour')
  eq(drawn('Jasmine rice'), 'rice-grains')
  eq(drawn('Cooked rice'), 'rice-bowl')
  eq(drawn('Coconut cream'), 'coconut-cream')
  eq(drawn('Coconut'), 'coconut')
})

// An oil named for what it is pressed or fried from is still a bottle of oil:
// the name before "oil" is longer than "oil", so on length alone it drew a corn
// cob, a sack of rice or a whole chicken on the line.
Deno.test('an oil named for its source is drawn as oil', () => {
  for (const name of [
    'Corn oil',
    '2 tbsp rice bran oil',
    'Corn oil, for frying',
    'Soybean oil',
    'Soy bean oil',
    'Soya oil',
    'Avocado oil',
    'Pumpkin seed oil',
    'Chicken oil',
    'Prawn oil',
    'Garlic-infused oil',
    'Shallots oil',
    'Green onion oil',
    'Scallion ginger oil',
    'Minyak jagung',
    'Minyak bawang',
    'Minyak kacang soya',
  ]) {
    eq([name, drawn(name)], [name, 'cooking-oil'])
  }
  // An oil with a drawing of its own keeps it.
  eq(drawn('Sesame oil'), 'sesame-oil')
  eq(drawn('Chilli oil'), 'chilli-oil')
  eq(drawn('Minyak bijan'), 'sesame-oil')
  eq(drawn('Minyak sapi'), 'ghee')
  // Also when the words before it name a source with a drawing of its own,
  // which outranked "sesame oil" and then read as a bottle of plain oil.
  for (const [name, icon] of [
    ['Toasted sesame oil', 'sesame-oil'],
    ['1 tbsp toasted sesame oil', 'sesame-oil'],
    ['Sesame seed oil', 'sesame-oil'],
    ['Dried chilli oil', 'chilli-oil'],
    ['Chilli garlic oil', 'chilli-oil'],
    ['Chili garlic oil', 'chilli-oil'],
    ['Minyak cili', 'chilli-oil'],
    ['Crushed chilli oil', 'chilli-oil'],
    ['Dried chillies oil', 'chilli-oil'],
    ['Chilli flakes oil', 'chilli-oil'],
    // Listed beside oil rather than naming it, they are still the source.
    ['Dried chilli, oil', 'dried-chilli'],
    ['Toasted sesame, oil', 'sesame-seeds'],
    ['Chilli, garlic, oil', 'garlic'],
    // Not an oil at all.
    ['Chilli garlic sauce', 'chilli-sauce'],
  ]) {
    eq([name, drawn(name)], [name, icon])
  }
  // A chilli or sesame listed beside the oil does not flavour it: the oil is
  // named by the words that run up to "oil", or on from "minyak", unbroken by
  // "and", "dan" or a comma.
  for (const [name, icon] of [
    ['Minyak masak dan cili kering', 'cooking-oil'],
    ['Minyak masak, cili kering', 'cooking-oil'],
    ['Minyak dan cili kering', 'cooking-oil'],
    ['Minyak untuk menumis cili', 'cooking-oil'],
    ['Minyak bijan dan cili', 'sesame-oil'],
    ['Minyak cili dan bawang putih', 'chilli-oil'],
    ['Dried chillies and corn oil', 'cooking-oil'],
    ['Chilli flakes and peanut oil', 'cooking-oil'],
    ['Sesame seeds and peanut oil', 'cooking-oil'],
    ['Garlic and chilli oil', 'chilli-oil'],
    // ...but an oil infused with several things is still one oil.
    ['Chilli and garlic oil', 'chilli-oil'],
    ['Chilli and shallot oil', 'chilli-oil'],
    ['Chilli and ginger infused oil', 'chilli-oil'],
    ['Sesame and garlic oil', 'sesame-oil'],
    ['Soybean and corn oil', 'cooking-oil'],
  ]) {
    eq([name, drawn(name)], [name, icon])
  }
  // What sits in the oil is still that thing, whatever the oil is called.
  eq(drawn('Tuna in oil'), 'tuna-can')
  eq(drawn('Sardines in soybean oil'), 'sardines')
  eq(drawn('Minced garlic in corn oil'), 'garlic')
  // And a food that only sounds like a source is untouched.
  eq(drawn('Sweet corn'), 'corn')
  eq(drawn('Chicken in soy sauce'), 'soy-sauce')
})

// Only the words naming the oil make it an oil. A food cooked with oil, or set
// beside it, is still that food: any "oil" later on the line drew every one of
// these as a bottle of oil.
Deno.test('a food cooked with oil, or listed beside it, is still the food', () => {
  for (const [name, icon] of [
    ['Chicken thighs, brushed with oil', 'chicken-thigh'],
    ['Eggplant, brushed with oil', 'aubergine'],
    ['Tofu, deep fried with oil', 'tofu'],
    ['Potatoes, with oil', 'potato'],
    ['Anchovies, drained of oil', 'anchovies'],
    ['Chicken breast, rubbed with oil and salt', 'chicken-breast'],
    ['Salt and oil', 'salt-shaker'],
    ['Butter or oil', 'butter'],
    // A comma, slash or "&" splits the line however it normalises.
    ['Butter/oil', 'butter'],
    ['Butter, oil', 'butter'],
    ['Salt & oil', 'salt-shaker'],
    ['Chicken thighs, oil', 'chicken-thigh'],
    // An amount, or no oil at all, does not name one.
    ['Chicken thighs, a little oil', 'chicken-thigh'],
    ['Eggplant without oil', 'aubergine'],
    ['Rice 1 tbsp oil', 'rice-grains'],
  ]) {
    eq([name, drawn(name)], [name, icon])
  }
  // Two sources for one oil are still an oil.
  for (const name of [
    'Soybean or corn oil',
    'Avocado or grapeseed oil',
    'Scallion and ginger oil',
  ]) {
    eq([name, drawn(name)], [name, 'cooking-oil'])
  }
})

// A flavour does not outrank what it flavours, as in the catalogue.
Deno.test('a weak word still goes last', () => {
  eq(drawn('Honey'), 'honey')
  eq(drawn('Sugar'), 'white-sugar')
  eq(drawn('Chocolate chips'), 'chocolate-chips')
})

// Catalogue names picked into a pot keep the catalogue's reading where the
// recipe table has nothing to add.
Deno.test('anything the recipe table does not know falls back to iconFor', () => {
  eq(drawn('Nasi lemak'), 'nasi-lemak')
  eq(drawn('Tempeh'), 'tempeh')
  eq(drawn('Kellogg s Corn Flakes'), iconFor('Kellogg s Corn Flakes')?.name ?? null)
  eq(drawn('炒饭'), iconFor('炒饭')?.name ?? null)
  eq(drawn(''), null)
})

// Two phrases of the same words and length used to be settled by which was
// written first in the table. The name's own word order settles it now.
Deno.test('a tie goes to the phrase further along the name', () => {
  eq(drawn('Dried chilli paste'), 'chilli-paste')
  eq(drawn('Boneless chicken thighs'), 'chicken-thigh')
})

// Each of these drew something else before the review that added them.
Deno.test('lines a catalogue phrase used to steal', () => {
  eq(drawn('Wholegrain mustard'), 'mustard')
  eq(drawn('Mee hoon'), 'rice-vermicelli')
  eq(drawn('Fish balls'), 'fish-ball')
  eq(drawn('Beef balls'), 'meatball')
  eq(drawn('Stock powder'), 'stock-cube')
})

// A phrase listed under two drawings is decided by object order, silently.
Deno.test('no phrase is listed under two drawings', () => {
  const seen = new Map<string, string>()
  for (const [icon, phrases] of Object.entries(INGREDIENT_DRAWINGS)) {
    for (const phrase of phrases) {
      const other = seen.get(phrase)
      if (other) throw new Error(`"${phrase}" is under both ${other} and ${icon}`)
      seen.set(phrase, icon)
    }
  }
})

// The catalogue's own matcher is untouched: a scan of "Turkey sandwich" still
// draws what it drew before this table existed.
Deno.test('iconFor is not changed by the recipe table', () => {
  eq(iconFor('Turkey')?.name, 'grilled-chicken')
  eq(iconFor('Salmon')?.name, 'fish')
  eq(iconFor('Rice')?.name, 'rice-bowl')
})
