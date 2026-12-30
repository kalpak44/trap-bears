# Мишки-ловушки

A browser party game for phones: two to four bears in a mirrored maze, traps, pillow fights and a race
to the exit. Every caption, voice line and button is in Russian.

## How a round goes

1. **Сбор (gather).** Each bear is locked in its own zone, collecting items. Traps can already be set.
2. **Охота (hunt).** The gates open and the bears roam every zone. Bears that meet start a fight.
3. **Побег (escape).** The exit in the centre opens, and the first bear to reach it wins.

A round also ends when only one bear is left. Every zone is a mirror image of the others and holds the
same items in the same places, so no spawn has an advantage.

Each placed trap hides among two identical patches of earth and leaves, and only its owner knows which
one is real. **B** jumps over whatever is underfoot, so you have to guess which patch to clear.

| Item                                    | What it does                                                                   |
| --------------------------------------- | ------------------------------------------------------------------------------ |
| Лопата                                  | Pit: holds a bear 12 s, or 1.5 s with a ladder                                 |
| Листья                                  | Three fake patches with no trap                                                |
| Банан                                   | Slide, then dizzy                                                              |
| Мёд                                     | Stuck in place 3 s                                                             |
| Сетка                                   | Hung in a net 4 s                                                              |
| Мухобойка                               | Swatted flat: damage and 2 s stun                                              |
| Магнит                                  | Slowed for 8 s                                                                 |
| Пылесос                                 | Out of the game, unless a pot helmet saves you. One per zone, from the hunt on |
| Лестница, Подушка-дубина, Шлем-кастрюля | Passive: escape pits, hit harder, take half damage                             |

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
