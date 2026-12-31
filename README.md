# Мишки-ловушки

A browser party game for phones. Two to four bears search houses for keys and compete in pillow duels.

## How a round goes

Each of the four houses has one key in a randomly selected hideout. Press B near a fridge, painting or other furniture to search it.
When one bear holds all four keys, the exit in the centre opens. That bear wins by reaching the exit.

Each house has a 3×3 grid of rooms. You can search furniture and paintings in every room outside the spawn hall.
Two pairs of glasses are hidden on the whole map, in separate hideouts from the keys. Find a pair to
automatically mark one hidden or dropped key on your minimap until someone picks it up. If all keys are
already held, the bear reacts to an empty map. Four honey buckets are hidden in separate hideouts.
Press A with a bucket in your inventory to pour a honey trap on the floor. The placer sees the pour.
Everyone sees the first bear to step in the puddle react, even if it is the placer. That bear walks
more slowly and leaves sticky footprints for 30 seconds.

Four batteries with cables can also be found. Select one in the inventory and press A at a door. The
first bear to pass through triggers the trap once and turns into a frozen skeleton for 60 seconds.
Any bear that touches a skeleton freezes until the same countdown ends.

Six springs are hidden in separate hideouts. Select a spring and press A near an empty bed to rig it.
The next bear to search that bed is launched skyward, lands with stars overhead and freezes for 15 seconds.

Fights last up to 45 seconds. The first bear to score five points wins, or the higher score wins at the
end of the timer. The loser freezes for 30 seconds with stars and a countdown above their head.
The stick walks, jumps and crouches, A punches, B kicks and 🛡 blocks. Combos include ↓+A for an uppercut, A in the air for a belly flop,
B while running toward the opponent for a charge, and three landed punches for a flurry. A A B performs a spinning kick even
if the punches miss. ↓+B launches a magic orb that can be blocked or jumped over. Back+A briefly freezes a nearby opponent,
and back+B backsteps.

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
