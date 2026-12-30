// Kinds: `trap` is placed with A, `passive` works on its own from the bag,
// `instant` is used the moment it is picked up and never enters the bag.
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
  helmet: { kind: 'passive', label: 'Шлем-кастрюля', icon: '🪖', hint: 'Вдвое меньше урона', uses: 3 },
  berries: { kind: 'instant', label: 'Ягоды', icon: '🍓', hint: 'Лечат' },
  carrot: { kind: 'instant', label: 'Морковка-турбо', icon: '🥕', hint: 'Бегаешь быстрее' },
};

// Each zone gets exactly this set, mirrored, so no player starts with an advantage.
export const ZONE_LOADOUT = [
  'shovel',
  'shovel',
  'leaves',
  'leaves',
  'banana',
  'honey',
  'net',
  'swatter',
  'magnet',
  'ladder',
  'club',
  'helmet',
  'berries',
];

// Too strong to find while gathering: one per zone appears when the hunt begins.
export const HUNT_LOADOUT = ['vacuum'];

export const RESPAWN_LOADOUT = ['berries', 'carrot'];
