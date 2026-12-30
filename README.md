# Мишки-ловушки

A browser party game for phones: two to four bears booby-trap each other's houses, rummage through the
furniture, fight pillow duels and race to the exit. Every caption, voice line and button is in Russian.

## How a round goes

1. **Сбор (gather).** Each bear is locked in its own house, searching furniture. Traps can already be set.
2. **Ищи 4 ключа (hunt).** The gates open and the bears roam every house looking for the four keys, one
   hidden in each house. The moment one bear holds all four, the exit opens for a race to the centre.

A round also ends when only one bear is left. Every house is a mirror image of the others, with the
same rooms, the same furniture and the same contents, so no spawn has an advantage.

**Houses.** Each zone is a 3×3 grid of themed rooms (hallway, kitchen, bedroom, library, bee garden,
storeroom) joined by doorways, generated anew each round. Most items hide in the furniture: wardrobes,
fridges, beds, bookcases, paintings, coat racks, chests, haystacks and beehives.

**Doors.** Every doorway has a door that stays shut until a bear walks through and slams behind it,
and a closed door hides whoever is behind it. A trap rigged in a doorway falls on whoever opens the door
next, and a jump does not help.

**Searching and rigging.** 🔍 searches the piece you stand next to, and each piece is rummaged its own
way. A with a trap selected hides the trap inside instead, so whoever opens it next gets the surprise.
A piece can hold items, a trap, both, or nothing at all.
Floor traps hide among two identical patches of earth and leaves, and **B** jumps over whatever is
underfoot.

**Keys.** There are only four, so they change hands: the winner of a fight takes one, and a bear who is
out drops all of theirs. Out of time, the bear with the most keys wins. Other bears show only along a clear line of
sight; a rival window in the corner is the one exception, showing the nearest other bear live.

**Fights** are 60-second side-view duels: the stick walks, jumps and crouches, A punches, B kicks and
🛡 blocks. Combos: ↓+A uppercut, A in the air belly flop, B while running a charge, three landed punches
a flurry, and A A B a spinning kick.

| Trap           | Effect                                                          | Counter                      |
| -------------- | --------------------------------------------------------------- | ---------------------------- |
| Лопата         | Pit: held 12 s                                                  | Лестница: out in 1.5 s       |
| Банан          | Slide, then dizzy                                               | Кеды                         |
| Мёд            | Stuck in place 3 s                                              | Губка                        |
| Сетка          | Hung in a net 4 s                                               | Ножницы                      |
| Мухобойка      | Swatted flat: damage and 2 s stun                               | Зонтик                       |
| Электрошокер   | Zapped: damage and 2.5 s stun                                   | Резиновые перчатки           |
| Магнит         | Slowed for 8 s                                                  | Резиновые сапоги             |
| Пылесос        | Out of the game; one per house from the hunt on                 | Шлем-кастрюля: back to spawn |
| Пружина        | Bounced a few rooms away, dizzy on landing                      | —                            |
| Тортомёт       | Pie in the face: own screen covered in cream for 4 s            | Очки для плавания            |
| Зелье-путаница | Stick reversed for 7 s                                          | Компас                       |
| Ведро воды     | Soaked and slowed for 5 s                                       | Зонтик                       |
| Щекоталка      | Laughs for 3 s and drops an item                                | —                            |
| Вонючка        | Visible to everyone, through walls and on the minimap, for 12 s | Духи                         |
| Мыльный пузырь | Floats in a bubble for 3 s                                      | —                            |
| Ведро мёда     | Hung over a door: golden, sticky and slowed                     | Зонтик                       |
| Скользкий пол  | Slides until it smacks into a wall                              | Кеды                         |
| Листья         | Three fake patches with no trap                                 | —                            |

The world freezes for everyone while a capture cutscene plays, so watching never costs anyone time.

## Develop

```bash
npm ci
npm run dev        # server on :8080, Vite on :5173 with /ws proxied
npm test           # rules and maze, with coverage thresholds
npm run lint && npm run format:check
```

`PHASE_SCALE=0.15 npm start` shortens every phase for testing.

The server is authoritative: clients send joystick input, the server simulates at 20 Hz, and each player
receives a snapshot filtered to what that bear may see. `shared/` holds the rules both sides run, and
the client uses it to predict its own movement.

## Audio

Music and voice lines in `client/public/audio` were generated once through OpenRouter and are committed.
To regenerate them:

```bash
OPENROUTER_API_KEY=... npm run audio -- --force
```

Sound effects are synthesised in the browser.
