# Мишки-ловушки

A browser party game for phones. Two to four bears search houses for keys and compete in pillow duels.

## How a round goes

One key is hidden in each of the four houses. Stand near a piece of furniture and press B to search it.
When one bear holds all four keys, the exit in the centre opens. That bear wins by reaching the exit.

Each house has a 3×3 grid of rooms. Every room except the hallway has one searchable hideout.
All hideouts start closed. Searching an empty hideout leaves it open so you can remember where you looked.

Fights are 60-second side-view duels. The stick walks, jumps and crouches, A punches, B kicks and 🛡 blocks.
Winning on points takes one key from the other bear. A knockout takes all their keys and leaves the other
bear seeing stars for a few seconds. Combos include ↓+A for an uppercut, A in the air for a belly flop,
B while running for a charge, three landed punches for a flurry, and A A B for a spinning kick.

## Develop

```bash
npm ci
npm run dev        # server on :8080, Vite on :5173 with /ws proxied
npm test           # rules and maze, with coverage thresholds
npm run lint && npm run format:check
```

In development, open `http://localhost:5173`, create a room and press «Я готов!» to start alone.
A virtual bear spawns in the opposite house and fights if you approach it. With two or more people in
the room, everyone plays as usual. The production server requires at least two people.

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
