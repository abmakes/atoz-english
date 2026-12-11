# Word Bite and Sentence Swim

Beta. Same-screen practice for 2–4 players. A run stays on one grammar structure. Word Bite uses prompts from [Sentence Builder](../sentence-builder/content.ts). Sentence Swim uses its own bank of compatible words.

These games keep their own `PIXI.Application` in `WordChompersScreen` because the content is a fixed practice set, not a quiz handed through `GameConfig`.

## Word Bite

`/practice/word-bite`

The clue is a sentence with one blank. **Verb forms** blank the verb (`She ___ an apple` → `eats`). Present continuous and WH questions also blank `am` / `is` / `are`. **Pronouns** blank the subject (`___ eats an apple` → `She`, not `Her`).

Words drift around a table. Each player has a crocodile on their edge. A tap near it stretches the crocodile and bites the word in front. The first correct bite wins the round. A wrong bite drops a point if the player has one, then that player waits 2 seconds. Ten rounds, 14 seconds each.

A blue card reverses the drift. A red card makes the next answer safe for a moment and aims it at last place. Clues are drawn twice, once turned around, so the far side of the table can read them. The final board is one list in the center.

## Sentence Swim

`/practice/sentence-swim`

Setup shows an example for the selected grammar structure. The visual guide shows the selected controls, word bubbles, crates, and the race timer. Each round uses the same chosen structure, with role labels on the empty slots. Action rounds grow from three verbs and five objects to seven verbs and ten objects over five fixed levels. The bank lists the objects each verb can take. For example, both “She eats an apple” and “She eats some soup” work. “He rode some soup” is rejected.

The pool has eight, ten, or twelve bubbles for two, three, or four players. It always offers a way forward for each player and fills the remaining space with a mixture of useful words and distractors, including wrong forms and mismatched objects. Bubbles look alike. Only nose contact while swimming collects a bubble. The pool nudges overlapping bubbles apart as they drift.

Wrong words and bites from other crocodiles stun a swimmer for two seconds. A short recovery window gives them time to swim clear, and collected words stay in place. Head-on bites that land together stun both players.

Floating crates appear at random times during the round. Immunity blocks stuns for eight seconds. Radioactive gives 20% more swim speed and 50% faster keyboard turning for eight seconds. Crates and active powers clear at the end of a round.

Touch players steer with a joystick. Keyboard players wait for the crocodile to face the target, then hold their key or on-screen button to swim forward. The keys by edge are bottom Space, left Shift, right 6, and top Caps Lock. The lily pads mark the blocked corners beside the crocodiles' starting positions. The rest of the shoreline is swimmable. Each player keeps their sentence slots at their edge, and the round and grammar structure appear once in the header.

The short match defaults to three rounds of 60 seconds each. Setup also offers five rounds and per-round timers of 30 or 90 seconds. Players build as many different sentences as they can before the timer expires. The highest positive sentence count wins the round, and equal top counts share the win. The results screen shows rounds won, sentences built, and a replay button.

## Code

| File | Role |
|------|------|
| `content.ts` | Word Bite blanks derived from Sentence Builder |
| `swimContent.ts` and `swim-levels.json` | Five levels of curated Sentence Swim vocabulary |
| `round.ts` | Timing, keyboard map, sentence checks, and round scoring |
| `crocodile.ts` | Top-down crocodile, closed while swimming and open for a bite |
| `WordChompersGame.ts` | PixiJS v8 view |
| `src/components/game_ui/word-chompers/WordChompersScreen.tsx` | Setup and the canvas lifecycle |
| `src/app/practice/word-bite/page.tsx` | Word Bite route |
| `src/app/practice/sentence-swim/page.tsx` | Sentence Swim route |

Theme ink and Grandstander match Sentence Builder. Word Bite draws tinted crocodiles. Sentence Swim uses the WebP frames in `public/images/sentence_swim/crocodile`. It holds swim frame 0 at rest, plays swim frames 0, 2, 1, 3, 5, 3, 2 at 150ms each, and plays bite frames 0, 1, 2 at 100ms each on contact. Word bubbles use the same ink border as the React cards.
