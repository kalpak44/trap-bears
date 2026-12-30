// What a bear shouts, and the caption everyone reads during the capture cutscene.
// The client plays the matching voice clip when one exists for the exact line.
export const LINES = {
  pit: ['Аааа! Помогите!', 'Мамочки!', 'Кто тут копал?!'],
  banana: ['Уиииии!', 'Скользко-о-о!'],
  honey: ['Фу, липко!', 'Я приклеился!'],
  net: ['Эй! Отпустите!', 'Я как рыбка!'],
  swatter: ['Шлёп! Ой-ой…', 'Я блинчик!'],
  magnet: ['Ой, меня тянет!', 'Ноги не идут!'],
  vacuum: ['Уууууу-ух!', 'Пока-а-а-а!'],
  saved: ['Фух, шлем спас!'],
  ko: ['Хр-р-р… Я посплю…', 'Всё, я устал…'],
  decoy: ['Фух!', 'Просто листики…'],
  wave: ['Хе-хе!', 'Приве-е-ет!'],
};

// "игрока {o}" keeps the name in the nominative, so no name ever needs declining.
const CAPTIONS = {
  pit: ['Мишка {v} упал в яму!', 'Мишка {v} упал в яму игрока {o}!'],
  banana: ['Мишка {v} поскользнулся на банане!', 'Мишка {v} поскользнулся на банане игрока {o}!'],
  honey: ['Мишка {v} влип в мёд!', 'Мишка {v} влип в мёд игрока {o}!'],
  net: ['Мишка {v} попался в сетку!', 'Мишка {v} попался в сетку игрока {o}!'],
  swatter: ['Мишка {v} получил мухобойкой!', 'Мишка {v} получил мухобойкой игрока {o}!'],
  magnet: ['Мишка {v} прилип к магниту!', 'Мишка {v} прилип к магниту игрока {o}!'],
  vacuum: ['Мишка {v} вылетел из игры!', 'Пылесос игрока {o} выдул мишку {v}!'],
  saved: ['Шлем спас мишку {v} от пылесоса!', 'Шлем спас мишку {v} от пылесоса игрока {o}!'],
  ko: ['Мишка {v} уснул!', 'Мишка {v} уснул! Постарался {o}'],
};

export function caption(kind, victim, owner) {
  const [alone, withOwner] = CAPTIONS[kind];
  return (owner ? withOwner : alone).replace('{v}', victim).replace('{o}', owner ?? '');
}
