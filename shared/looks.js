// Cosmetic only: nothing here changes speed, health or damage.
export const LOOK_OPTIONS = {
  fur: [
    { id: 'cocoa', label: 'Какао', color: '#8a5a33', belly: '#e8c48f' },
    { id: 'honey', label: 'Медовый', color: '#d79a3c', belly: '#fbe3a8' },
    { id: 'snow', label: 'Снежный', color: '#eef2f6', belly: '#ffffff' },
    { id: 'panda', label: 'Панда', color: '#f5f5f0', belly: '#2b2b2b' },
    { id: 'bubblegum', label: 'Жвачка', color: '#f39cc3', belly: '#ffe0ef' },
    { id: 'midnight', label: 'Полночь', color: '#3d3f6b', belly: '#9aa0e0' },
    { id: 'mint', label: 'Мятный', color: '#7fd1b2', belly: '#d9f7ea' },
  ],
  hat: [
    { id: 'none', label: 'Без шляпы' },
    { id: 'party', label: 'Колпак' },
    { id: 'crown', label: 'Корона' },
    { id: 'chef', label: 'Повар' },
    { id: 'propeller', label: 'Пропеллер' },
    { id: 'viking', label: 'Викинг' },
    { id: 'flower', label: 'Цветочек' },
    { id: 'wizard', label: 'Волшебник' },
    { id: 'beanie', label: 'Шапочка' },
  ],
  eyes: [
    { id: 'normal', label: 'Обычные' },
    { id: 'sunglasses', label: 'Очки от солнца' },
    { id: 'round', label: 'Круглые очки' },
    { id: 'star', label: 'Очки-звёзды' },
    { id: 'patch', label: 'Повязка' },
    { id: 'sleepy', label: 'Сонные' },
  ],
  outfit: [
    { id: 'none', label: 'Без одежды' },
    { id: 'tee', label: 'Футболка' },
    { id: 'stripes', label: 'Тельняшка' },
    { id: 'overalls', label: 'Комбинезон' },
    { id: 'tutu', label: 'Юбка-пачка' },
    { id: 'hoodie', label: 'Худи' },
    { id: 'tux', label: 'Смокинг' },
  ],
  extra: [
    { id: 'none', label: 'Ничего' },
    { id: 'scarf', label: 'Шарф' },
    { id: 'bowtie', label: 'Бабочка' },
    { id: 'cape', label: 'Плащ героя' },
    { id: 'backpack', label: 'Рюкзак' },
    { id: 'medal', label: 'Медаль' },
  ],
};

export const LOOK_SLOTS = Object.keys(LOOK_OPTIONS);

// One colour per zone; it tints the floor and the bear's name tag.
export const ZONE_COLORS = ['#ff5a5f', '#3fa7ff', '#ffc93c', '#5ed16a'];

export function defaultLook(index = 0) {
  return {
    fur: LOOK_OPTIONS.fur[index % LOOK_OPTIONS.fur.length].id,
    hat: 'none',
    eyes: 'normal',
    outfit: 'tee',
    extra: 'none',
  };
}

export function randomLook(rand = Math.random) {
  const look = {};
  for (const slot of LOOK_SLOTS) {
    const opts = LOOK_OPTIONS[slot];
    look[slot] = opts[Math.floor(rand() * opts.length)].id;
  }
  return look;
}

// Anything a client sends is checked against the option lists; unknown ids fall back.
export function sanitizeLook(input, fallback = defaultLook()) {
  const look = {};
  for (const slot of LOOK_SLOTS) {
    const want = input && typeof input[slot] === 'string' ? input[slot] : null;
    look[slot] = LOOK_OPTIONS[slot].some((o) => o.id === want) ? want : fallback[slot];
  }
  return look;
}
