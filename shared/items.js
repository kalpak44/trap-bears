// Kinds: `trap` is placed with A (on the floor, or hidden in furniture), `passive` works on
// its own from the bag, `counter` defuses one kind of trap, `instant` is used on pickup and
// `kit` is one of the three exit-kit parts, carried outside the bag.
export const ITEMS = {
  shovel: { kind: 'trap', label: 'Лопата', icon: '⛏️', hint: 'Выкопай яму, из которой не выбраться' },
  leaves: { kind: 'trap', label: 'Листья', icon: '🍂', hint: 'Три фальшивые кучки — пусть гадают!' },
  banana: { kind: 'trap', label: 'Банан', icon: '🍌', hint: 'Брось скользкую кожуру' },
  honey: { kind: 'trap', label: 'Мёд', icon: '🍯', hint: 'Приклеит к полу' },
  swatter: { kind: 'trap', label: 'Мухобойка', icon: '🪰', hint: 'Шлёп! Расплющит и оглушит' },
  magnet: { kind: 'trap', label: 'Магнит', icon: '🧲', hint: 'Надолго замедляет' },
  vacuum: { kind: 'trap', label: 'Пылесос', icon: '🌪️', hint: 'Выдувает из игры! Шлем спасает' },
  net: { kind: 'trap', label: 'Сетка', icon: '🕸️', hint: 'Поставь невидимую ловушку' },
  ladder: { kind: 'passive', label: 'Лестница', icon: '🪜', hint: 'Быстро вылезти из ямы' },
  club: { kind: 'passive', label: 'Подушка-дубина', icon: '🏏', hint: 'Сильнее бьёт в драке', uses: 5 },
  helmet: { kind: 'passive', label: 'Шлем-кастрюля', icon: '🪖', hint: 'Вдвое меньше урона, спасает от пылесоса', uses: 3 },
  umbrella: { kind: 'counter', label: 'Зонтик', icon: '☂️', hint: 'Мухобойка не страшна' },
  scissors: { kind: 'counter', label: 'Ножницы', icon: '✂️', hint: 'Разрежут любую сетку' },
  sponge: { kind: 'counter', label: 'Губка', icon: '🧽', hint: 'Впитает мёд' },
  sneakers: { kind: 'counter', label: 'Кеды', icon: '👟', hint: 'Банан не скользкий' },
  boots: { kind: 'counter', label: 'Резиновые сапоги', icon: '🥾', hint: 'Магнит не тянет' },
  berries: { kind: 'instant', label: 'Ягоды', icon: '🍓', hint: 'Лечат' },
  carrot: { kind: 'instant', label: 'Морковка-турбо', icon: '🥕', hint: 'Бегаешь быстрее' },
  key: { kind: 'kit', label: 'Ключ', icon: '🔑', hint: 'Часть набора для выхода' },
  map: { kind: 'kit', label: 'Карта', icon: '🗺️', hint: 'Часть набора для выхода' },
  lantern: { kind: 'kit', label: 'Фонарик', icon: '🏮', hint: 'Часть набора для выхода' },
};

// Which counter defuses which trap. The ladder and the helmet keep their own rules: the
// ladder shortens a pit, the helmet sends a vacuumed bear home instead of out.
export const COUNTERS = { swatter: 'umbrella', net: 'scissors', honey: 'sponge', banana: 'sneakers', magnet: 'boots' };

// The exit lets in only a bear carrying all three, and each zone's parts are for the others.
export const KIT = ['key', 'map', 'lantern'];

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
  'shovel',
  'leaves',
  'banana',
  'honey',
  'net',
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
  'berries',
];

// Too strong to find while gathering: one per zone appears on the floor when the hunt begins.
export const HUNT_LOADOUT = ['vacuum'];

export const RESPAWN_LOADOUT = ['berries', 'carrot'];
