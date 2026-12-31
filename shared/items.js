// Kinds: `trap` is placed with A, `passive` works from the bag, `counter` counters a trap,
// `instant` is used on pickup, and `key` is carried outside the bag.
export const ITEMS = {
  shovel: { kind: 'trap', label: 'Лопата', icon: '⛏️', hint: 'Выкопай яму, из которой не выбраться' },
  banana: { kind: 'trap', label: 'Банан', icon: '🍌', hint: 'Брось скользкую кожуру' },
  honey: { kind: 'trap', label: 'Мёд', icon: '🍯', hint: 'Приклеит к полу' },
  swatter: { kind: 'trap', label: 'Мухобойка', icon: '🪰', hint: 'Шлёп! Расплющит и оглушит' },
  magnet: { kind: 'trap', label: 'Магнит', icon: '🧲', hint: 'Надолго замедляет' },
  vacuum: { kind: 'trap', label: 'Пылесос', icon: '🌪️', hint: 'Выдувает из игры! Шлем спасает' },
  net: { kind: 'trap', label: 'Сетка', icon: '🕸️', hint: 'Поставь невидимую ловушку' },
  shocker: { kind: 'trap', label: 'Электрошокер', icon: '⚡', hint: 'Бзззт! Шерсть дыбом и оглушит' },
  spring: { kind: 'trap', label: 'Пружина', icon: '🪀', hint: 'Запустит мишку через полдома' },
  pie: { kind: 'trap', label: 'Тортомёт', icon: '🥧', hint: 'Торт в лицо — ничего не видно!' },
  potion: { kind: 'trap', label: 'Зелье-путаница', icon: '🧪', hint: 'Право и лево меняются местами' },
  bucket: { kind: 'trap', label: 'Ведро воды', icon: '🪣', hint: 'Мокрый мишка еле ходит' },
  tickler: { kind: 'trap', label: 'Щекоталка', icon: '🪶', hint: 'От смеха роняет вещи' },
  stink: { kind: 'trap', label: 'Вонючка', icon: '💨', hint: 'Все видят, где вонючий мишка' },
  bubble: { kind: 'trap', label: 'Мыльный пузырь', icon: '🫧', hint: 'Унесёт мишку в пузыре' },
  honeybucket: { kind: 'trap', label: 'Ведро мёда', icon: '🍯', hint: 'Повесь над дверью — фу-у-у, липко!' },
  soap: { kind: 'trap', label: 'Скользкий пол', icon: '🧼', hint: 'Мишка уедет прямо в стену' },
  ladder: { kind: 'passive', label: 'Лестница', icon: '🪜', hint: 'Быстро вылезти из ямы' },
  club: { kind: 'passive', label: 'Подушка-дубина', icon: '🏏', hint: 'Мягкая подушка', uses: 5 },
  helmet: { kind: 'passive', label: 'Шлем-кастрюля', icon: '🪖', hint: 'Спасает от пылесоса', uses: 3 },
  umbrella: { kind: 'counter', label: 'Зонтик', icon: '☂️', hint: 'Мухобойка не страшна' },
  scissors: { kind: 'counter', label: 'Ножницы', icon: '✂️', hint: 'Разрежут любую сетку' },
  sponge: { kind: 'counter', label: 'Губка', icon: '🧽', hint: 'Впитает мёд' },
  sneakers: { kind: 'counter', label: 'Кеды', icon: '👟', hint: 'Банан не скользкий' },
  boots: { kind: 'counter', label: 'Резиновые сапоги', icon: '🥾', hint: 'Магнит не тянет' },
  gloves: { kind: 'counter', label: 'Резиновые перчатки', icon: '🧤', hint: 'Электрошокер не бьёт' },
  goggles: { kind: 'counter', label: 'Очки для плавания', icon: '🥽', hint: 'Торт не попадёт в глаза' },
  compass: { kind: 'counter', label: 'Компас', icon: '🧭', hint: 'Зелье-путаница не запутает' },
  perfume: { kind: 'counter', label: 'Духи', icon: '🌸', hint: 'Перебьют любую вонючку' },
  carrot: { kind: 'instant', label: 'Морковка-турбо', icon: '🥕', hint: 'Бегаешь быстрее' },
  bedSpring: { kind: 'trap', label: 'Пружина', icon: '🌀', hint: 'Нажми A рядом с пустой кроватью' },
  doorBattery: { kind: 'trap', label: 'Батарейка с кабелем', icon: '🔋', hint: 'Нажми A рядом с дверью, чтобы поставить ловушку' },
  honeyBonus: { kind: 'trap', label: 'Ведро мёда', icon: '🍯', hint: 'Нажми A, чтобы разлить мёд на полу' },
  hintGlasses: { kind: 'instant', label: 'Очки', icon: '👓', hint: 'Дают одну подсказку на мини-карте' },
  key: { kind: 'key', label: 'Ключ', icon: '🔑', hint: 'Собери все 4 — и выход откроется' },
};

// Which counter defuses which trap. The ladder and the helmet keep their own rules: the
// ladder shortens a pit, the helmet sends a vacuumed bear home instead of out.
export const COUNTERS = {
  swatter: 'umbrella',
  bucket: 'umbrella',
  honeybucket: 'umbrella',
  soap: 'sneakers',
  net: 'scissors',
  honey: 'sponge',
  banana: 'sneakers',
  magnet: 'boots',
  shocker: 'gloves',
  pie: 'goggles',
  potion: 'compass',
  stink: 'perfume',
};

// One key hides in each house; the bear holding all four opens the exit for everyone.
export const KEYS_NEEDED = 4;
// About this share of furniture is left empty, so a search can come up with nothing.
export const EMPTY_SHARE = 0.3;

// `bits` names what flies out while a bear searches it.
export const FURNITURE = {
  chest: { label: 'Сундук', bits: 'pop' },
  hay: { label: 'Стог сена', bits: 'straw' },
  cupboard: { label: 'Шкаф', bits: 'clothes' },
  hive: { label: 'Улей', bits: 'bees' },
  bed: { label: 'Кровать', bits: 'feathers' },
  bookcase: { label: 'Книжный шкаф', bits: 'books' },
  fridge: { label: 'Холодильник', bits: 'mist' },
  painting: { label: 'Картина', bits: 'dust' },
  coatrack: { label: 'Вешалка', bits: 'clothes' },
};

// Each zone gets exactly this set, mirrored and hidden in the same furniture, so no player
// starts with an advantage.
export const ZONE_LOADOUT = [
  'shovel',
  'banana',
  'honey',
  'net',
  'shocker',
  'spring',
  'pie',
  'potion',
  'bucket',
  'tickler',
  'stink',
  'bubble',
  'honeybucket',
  'honeybucket',
  'soap',
  'swatter',
  'magnet',
  'ladder',
  'club',
  'helmet',
  'umbrella',
  'scissors',
  'sponge',
  'sneakers',
  'boots',
  'gloves',
  'goggles',
  'compass',
  'perfume',
];

// Too strong to find while gathering: one per zone appears on the floor when the hunt begins.
export const HUNT_LOADOUT = ['vacuum'];

export const RESPAWN_LOADOUT = ['carrot'];
