import { assertEquals } from 'jsr:@std/assert@1'
import type { Meter } from './entitlement.ts'
import { describeMeal } from './llm.ts'

const METER: Meter = { record() {}, spent: () => 0, observe() {} }

const part = (name: string) => ({
  name,
  specific_query: name,
  generic_query: name,
  grams: 100,
  kcal: 150,
})

/** What `describeMeal` keeps of a two-part breakdown the model gave for `text`. */
async function partsKept(text: string): Promise<number> {
  const previousFetch = globalThis.fetch
  const previousKey = Deno.env.get('OPENROUTER_API_KEY')
  Deno.env.set('OPENROUTER_API_KEY', 'test-key')
  const content = JSON.stringify({
    scene: 'single',
    items: [
      {
        name: 'A meal',
        specific_query: 'a meal',
        generic_query: 'meal',
        count: 1,
        components: [part('first'), part('second')],
        serving_hint: '1 serving',
        kcal_low: 250,
        kcal_high: 350,
        confidence: 0.8,
      },
    ],
  })
  globalThis.fetch = (() =>
    Promise.resolve(
      Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] }),
    )) as typeof fetch
  try {
    const vision = await describeMeal(text, undefined, METER)
    return vision.items[0].components.length
  } finally {
    globalThis.fetch = previousFetch
    if (previousKey === undefined) Deno.env.delete('OPENROUTER_API_KEY')
    else Deno.env.set('OPENROUTER_API_KEY', previousKey)
  }
}

const SEVERAL: Record<string, string[]> = {
  English: [
    'nasi lemak with fried chicken',
    'rice, egg',
    'toast & jam',
    '2 roti canai',
    'rice\negg',
    'nasi lemak add egg',
    'chicken rice extra egg',
    'burger extra crispy bacon',
    'nasi lemak added egg',
  ],
  Malay: [
    'nasi dan ayam',
    'roti dengan telur',
    'nasi sama ikan',
    'dua telur',
    'nasi lemak tambah telur',
  ],
  Indonesian: [
    'nasi pakai telur',
    'nasi pake ayam',
    'nasi bersama tempe',
    'nasi beserta ayam',
    'nasi goreng ditambah telur',
    'nasi goreng tambahan telur',
    'nasi goreng ditambahin telur',
  ],
  'Simplified Chinese': [
    '馒头和豆浆',
    '面包和牛奶',
    'tumeric rice和青菜',
    '白粥，咸蛋，花生',
    '白粥、咸蛋',
    'toast，egg，milo',
    '汉堡配薯条',
    '云吞面加蛋',
    '煎鸡扒 白饭一小碗',
    '煮蛋一颗蛋白一颗',
    '两颗鸡蛋',
    '一份和牛盖饭和沙拉',
    '白饭一碗 煎蛋',
    '一碗白粥 咸蛋',
    '云吞面同蛋',
    '一笼小笼包一碗粥',
    // "And" before a food that starts with 牛 or 风, which is not wagyu.
    '咖啡和牛角包',
    '面和牛丸',
    '米饭和牛舌',
    '沙拉和牛扒',
    '两片面包和牛奶',
    '一碗白饭和牛柳',
    '鸡饭和风味茄子',
    '白饭一碗和牛肉',
    '面包一片和牛奶',
    '咖啡一杯和牛角包',
    '白饭一碗和风味茄子',
    '和牛盖饭和沙拉',
    '珍珠の奶茶和蛋糕',
    // Chinese that names one food in kana.
    'おにぎり和牛奶',
    'ポッキー和奶茶',
    'カレー和沙拉',
    '奶茶和おにぎり',
    '沙拉和えび',
  ],
  'Traditional Chinese': ['饅頭與豆漿', '漢堡跟薯條', '白飯還有青菜', '兩顆雞蛋'],
  Japanese: [
    'ごはんと味噌汁',
    'カレーとサラダ',
    '味噌汁、焼き魚',
    'カレー サラダ',
    'ラーメンや餃子',
    'やきとりとビール',
    '和風パスタとサラダ',
    'カレーチーズトッピング',
  ],
  Korean: [
    '밥과 김치',
    '김치찌개랑 밥',
    '라면하고 김밥',
    '커피 및 빵',
    '밥과김치',
    '사과와 빵',
    '계란 두 개',
    '라면 계란 추가',
    '라면계란추가',
  ],
  Vietnamese: ['cơm và trứng', 'phở với quẩy', 'bún kèm chả', 'phở thêm trứng', 'hai quả trứng'],
  Thai: ['ข้าวและไข่ดาว', 'ข้าวกับแกง', 'ข้าวผัด ไข่ดาว', 'ไข่สองฟอง', 'กะเพราหมูเพิ่มไข่ดาว'],
  Hindi: ['रोटी और दाल', 'चावल के साथ दाल', 'दाल व चावल', '२ रोटी', 'दो रोटी'],
  Bengali: ['ভাত এবং ডাল', 'ভাত ও মাছ', 'রুটি আর ডিম', 'দুই রুটি'],
  Tamil: ['இட்லி மற்றும் சாம்பார்', 'இட்லியும் வடையும்', 'சாதத்துடன் மீன்', 'சாதத்தோடு மீன்', 'இரண்டு தோசை'],
  Filipino: [
    'kanin at adobo',
    'pandesal na may itlog',
    'kanin tsaka itlog',
    'dalawang itlog',
    'kanin dagdag itlog',
    'kanin dinagdagan ng itlog',
  ],
}

for (const [language, texts] of Object.entries(SEVERAL)) {
  Deno.test(`a typed meal of several foods keeps its breakdown in ${language}`, async () => {
    for (const text of texts) assertEquals([text, await partsKept(text)], [text, 2])
  })
}

Deno.test('a dish named as one thing loses an invented breakdown in every script', async () => {
  for (const text of [
    'chicken rice',
    'a bowl of chicken porridge',
    '200g grilled chicken breast',
    'nasi goreng kampung',
    'sandwich',
    'chicken rice at Maxwell',
    'pad thai at home',
    'lima beans',
    '海南鸡饭',
    '一碗云吞面',
    '一碗 雲吞麵',
    '半碗鸡粥',
    '和牛盖饭',
    '加州卷',
    '三杯鸡',
    '新加坡炒面',
    '一份和牛盖饭',
    '日本和牛',
    '一碗和牛丼',
    '和风沙拉',
    '神戸和牛',
    'A5和牛',
    '澳洲M9和牛',
    '黑毛和牛',
    '国产和牛',
    '一盒和牛寿司',
    '黒毛和牛ステーキ',
    'きのこの和風パスタ',
    'おろし和風ハンバーグ',
    'とろける和牛ステーキ',
    'ほうれん草の胡麻和え',
    '200g和牛',
    '烤和牛',
    '香煎和牛',
    '几片和牛',
    '吃了和牛盖饭',
    '澳大利亞和牛',
    '日式和风沙拉',
    'extra crispy chicken',
    'extra large fries',
    'ramen extra spicy',
    'oat milk no added sugar',
    'nasi goreng tidak pakai telur',
    'nasi goreng bersama kawan',
    '海南鸡饭。',
    '一大碗 云吞面',
    '一小碗 粥',
    '白粥 一碗',
    '白斩鸡 半只',
    '三文鱼寿司',
    '八宝饭',
    'かつ丼',
    'とんかつ',
    'やきとり',
    'おとうふ',
    'さといも',
    'チキンカレー。',
    '김치 찌개',
    '와플',
    '고추가루떡볶이',
    '사과 주스',
    '사과주스',
    '치즈와플',
    'phở bò',
    'ข้าวมันไก่',
    'मसाला डोसा',
    'মাছের ঝোল',
    'மசாலா தோசை',
    'chicken adobo',
  ]) {
    assertEquals([text, await partsKept(text)], [text, 0])
  }
})
