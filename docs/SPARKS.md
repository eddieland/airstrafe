# Sparks: do collectibles make surfing better, or only busier?

An experiment from December 2026. A pickup here is a **spark**: a white-hot point in a thin ring of lit steel, not a
coin. It has three uses, each a mode in the menu beside the timed game, which is the default and has not changed.

**The short answer:** both. A trail on the line teaches _where to be_ better than the rings do, and is dull once you
know. A few lights off the line were the viewers' favourite and cost real time. All of this comes from bots and from
agents who looked at pictures. No person has played it, so all three stay in the menu until someone has.

| Use       | What it says                       | Verdict                                                                |
| --------- | ---------------------------------- | ---------------------------------------------------------------------- |
| **Dare**  | "Up here, if you can afford it"    | **Keep.** The one that adds a decision                                 |
| **Flow**  | "Here, then here, and do not stop" | **Keep, as the only trail.** The chain gives a reason to stay on it    |
| **Guide** | "Be here, then here"               | **Drop as a mode of its own.** The same trail as Flow, with less to it |

## How it works

- `src/core/sparks.ts` lays the sparks out from the course's own line. The layout depends on the course and the use
  alone, and what a run takes depends only on where it went. So the inputs replay both, and nothing changes the
  physics: a scripted hand finished First Light in 19.52 s in all four modes.
- **Reach** is 90 units around the middle of the body, swept along every step, so speed never skips a spark. A dare has
  60, or the safe line would sweep it up.
- **A fall** gives back the sparks of its ramp and ends the chain.
- **Guide and Flow** share one trail, a spark about every 0.4 seconds. It hangs 25 units downhill of the line, because
  whoever only chases it errs toward the ridge, and rises in the gaps to where runs really fly.
- **Records** are kept apart from the timed game's, per use, course and settings. Guide and Dare count sparks, Flow the
  longest chain, and time settles a tie. The key has a layout version in it: raise it when sparks move.
- `chase()` in `src/core/spark-bot.ts` gives any bot the same course with its line bent through the sparks. `bot.ts`
  knows nothing of them.

## Guide: does a trail teach?

![The trail on the first ramp](../shots/sparks-guide.jpg)

**Someone who knows nothing** is a bot made for this question. It looks at the nearest glowing thing and holds the key
on that side. Without a trail, the nearest glowing things are the rings.

| Knows nothing       | Looks at | Clean | Finished | Falls per run |
| ------------------- | -------- | ----- | -------- | ------------- |
| First Light, Easy   | rings    | 7%    | 100%     | 1.48          |
| First Light, Easy   | sparks   | 90%   | 100%     | 0.10          |
| Long Water, Easy    | rings    | 0%    | 0%       | 53.59         |
| Long Water, Easy    | sparks   | 0%    | 100%     | 4.11          |
| First Light, Source | rings    | 0%    | 0%       | 80.64         |
| First Light, Source | sparks   | 44%   | 100%     | 0.83          |
| Long Water, Source  | rings    | 0%    | 0%       | 87.46         |
| Long Water, Source  | sparks   | 0%    | 100%     | 15.75         |

That is the best result of the experiment: on First Light a trail alone carries a player who has read nothing. On Long
Water it gets them to the end, though not without falls.

**Players who can surf already** gain nothing by aiming at the sparks as badly as they aim at the ramp. They gain if the
sparks show them the line better. How much better is a guess, so the table has three. Mouse, Easy, 200 runs, clean
runs and falls per run:

| Player   | Course      | Aims at the ramp | At sparks, as badly | Half as badly | A quarter  |
| -------- | ----------- | ---------------- | ------------------- | ------------- | ---------- |
| Beginner | First Light | 76%, 0.49        | 69%, 0.83           | 86%, 0.18     | 88%, 0.13  |
| Regular  | First Light | 100%, 0.01       | 100%, 0.01          | 100%, 0.00    | 100%, 0.00 |
| Expert   | First Light | 100%, 0.00       | 100%, 0.00          | 100%, 0.00    | 100%, 0.00 |
| Beginner | Long Water  | 0%, 6.11         | 1%, 5.28            | 2%, 3.71      | 1%, 3.54   |
| Regular  | Long Water  | 73%, 0.73        | 66%, 0.72           | 87%, 0.17     | 85%, 0.17  |
| Expert   | Long Water  | 100%, 0.00       | 99%, 0.01           | 100%, 0.00    | 100%, 0.00 |

**With thumbs** the misjudgment stays the same. Chasing hurt a beginner with two thumbs and changed little for one thumb
(Easy, 60 runs, so a difference under about 15 points may be chance; clean runs):

| Player   | Course      | Two thumbs | Two, chasing | One thumb | One, chasing |
| -------- | ----------- | ---------- | ------------ | --------- | ------------ |
| Beginner | First Light | 90%        | 72%          | 98%       | 98%          |
| Regular  | First Light | 100%       | 95%          | 100%      | 100%         |
| Expert   | First Light | 100%       | 100%         | 100%      | 100%         |
| Beginner | Long Water  | 3%         | 3%           | 25%       | 25%          |
| Regular  | Long Water  | 92%        | 82%          | 57%       | 75%          |
| Expert   | Long Water  | 98%        | 100%         | 98%       | 100%         |

- **What a trail cannot say is which key to hold.** It shows where to be. A player who holds W, the usual beginner's
  mistake, gets no help from it.
- **It does show the usual looking mistake.** On Easy, looking exactly along the ramp floats too high and takes 31 of 51
  sparks. Looking 2° to 8° away from the ramp takes all 51. One degree into the ramp takes 15.

## Dare: what does one cost, and would an expert take it?

![A dare high on the ridge, and what it costs in speed](../shots/sparks-dare.jpg)

A dare hangs high on a ramp near the ridge, or high across a gap. Expert, Easy, 200 runs a row. "Falls" is the share of
runs that fall on that ramp or the next, going for it and on the safe line:

| Course      | Dare         | Gets it | Falls: going / safe | Seconds more |
| ----------- | ------------ | ------- | ------------------- | ------------ |
| First Light | hold (high)  | 100%    | 0% / 0%             | 1.13         |
| First Light | swap (gap)   | 100%    | 0% / 0%             | 0.69         |
| First Light | bend (gap)   | 100%    | 0% / 0%             | 0.45         |
| First Light | fly (high)   | 100%    | 0% / 0%             | 0.14         |
| First Light | all          | 100%    | 0% / 0%             | 2.74         |
| Long Water  | slip (high)  | 100%    | 0% / 0%             | 0.88         |
| Long Water  | lean (gap)   | 100%    | 0% / 0%             | 0.76         |
| Long Water  | hook (gap)   | 100%    | 0% / 0%             | 0.24         |
| Long Water  | climb (high) | 97%     | 0% / 0%             | 0.27         |
| Long Water  | answer (gap) | 88%     | 0% / 0%             | 0.03         |
| Long Water  | last (high)  | 92%     | 0% / 0%             | 0.06         |
| Long Water  | all          | 98%     | 2% / 0%             | 4.29         |

**Would an expert take it? In this mode yes, all of them:** they get nearly every one, almost never fall, and pay 2.7 s
on First Light and 4.3 s on Long Water. **In the timed game no, not one:** each costs time and gives nothing. For an
expert on Easy a dare is a price and not a risk. The risk is the regular's:

| Course      | Player   | Gets | Runs that fall: all dares / safe | Seconds more |
| ----------- | -------- | ---- | -------------------------------- | ------------ |
| First Light | Beginner | 70%  | 40% / 25%                        | 7.76         |
| First Light | Regular  | 89%  | 0% / 1%                          | 2.95         |
| First Light | Expert   | 100% | 0% / 0%                          | 2.74         |
| Long Water  | Beginner | 63%  | 100% / 100%                      | 5.71         |
| Long Water  | Regular  | 86%  | 70% / 28%                        | 7.41         |
| Long Water  | Expert   | 98%  | 2% / 0%                          | 4.29         |

- **On Source a dare is a real risk for the expert too** (100 runs): `fly` makes 18% fall against 1% on the safe line.
  All of them cost 0.9 s and 17% against 3% on First Light, and 1.7 s and 27% against 24% on Long Water.
- **Read the seconds next to the falls.** They are the middle of what the detour cost, seed by seed. A fall that fewer
  than half the runs have does not show in them.
- **With two thumbs the hard ones are out of a beginner's reach:** `fly` 5% and `bend` 0% (60 runs).
- **On very narrow ramps** (width 0.6 in the menu) the ridge is close to the line, and dares come nearly free.

## Flow: how long do chains get?

![The thread between the lamps, lit by a chain of 14](../shots/sparks-flow.jpg)

Easy, mouse, 200 runs. First Light has 51 sparks and Long Water 107:

| Course      | Player   | Longest chain: not trying | Chasing | Whole course in one chain |
| ----------- | -------- | ------------------------- | ------- | ------------------------- |
| First Light | Beginner | 26                        | 33      | 17%                       |
| First Light | Regular  | 41                        | 51      | 76%                       |
| First Light | Expert   | 51                        | 51      | 100%                      |
| Long Water  | Beginner | 23                        | 29      | 0%                        |
| Long Water  | Regular  | 39                        | 64      | 13%                       |
| Long Water  | Expert   | 57                        | 107     | 79%                       |

First Light is too easy for a chain: an expert gets it whole in 84% of runs without trying. Long Water is about right.
On Source an expert who chases gets all of First Light in 90% of runs and all of Long Water in 12%.

## The variant with a speed gift

Not in the game. `--gift 40` hands over 40 units a second with each spark, in the measuring tool only:

| All dares, Easy | Player   | Seconds more | With the gift | Runs that fall | With the gift |
| --------------- | -------- | ------------ | ------------- | -------------- | ------------- |
| First Light     | Beginner | 7.76         | 6.63          | 40%            | 30%           |
| First Light     | Regular  | 2.95         | 2.49          | 0%             | 0%            |
| First Light     | Expert   | 2.74         | 2.22          | 0%             | 0%            |
| Long Water      | Beginner | 5.71         | 10.29         | 100%           | 100%          |
| Long Water      | Regular  | 7.41         | 5.66          | 70%            | 59%           |
| Long Water      | Expert   | 4.29         | 2.86          | 2%             | 0%            |

- **A dare never pays for itself,** not even with the gift, so nobody would take one for speed. It only blurs the price,
  which is what made dares interesting to look at.
- **On the trail even 5 units a second each is too much** (60 runs). The expert is 3.6 seconds faster on Long Water, and
  flies past where the trail hangs: the longest chain falls from 107 to 80, and nobody gets it whole.
- The beginner's seconds on Long Water jump about, because every run falls. Read nothing into them.

So: no gift. The timed game is about speed, and these modes are better off as something else.

## What fresh eyes said

Three agents who knew nothing of the game looked at frames of short runs and said what the lights told them.

- **The trail is understood at once.** "Be here, then here."
- **Dare was the favourite of the first two.** They saw the speed fall from 668 to 241 and called it the price. The
  third would replay "to get all four", but could not tell whether the loss of speed was the price or a mistake.
- **Flow divides them.** One would make it the main mode. One said that "at speed the trail is close to clutter".
- **Guide** is good for learning and dull after. A counter with "/ 51" reads as a chore.
- **Gold on gold.** The sparks share their color with the chevrons and the gates.

Changed because of them: a beam over each dare, which was a speck from afar; pink for dares; no total while you
play; and a break that shows, with falling embers, dark edges and a red counter. The third saw it before the last two of
those and still found it easy to miss.

## Tried and dropped

- **Dares at the bottom of a ramp.** The strafe assist of Easy holds the player up: an expert who went for them got 59%
  of the best placed one, and 0% and 21% of two others (100 runs). They also cost next to nothing, 0.01 to 0.27
  seconds, because a dive gains speed.
- **A weaving trail for Flow.** It made chains harder and surfing worse: the regular's clean runs on Long Water fell
  from 75% to 37%, and First Light took 3 seconds longer (60 runs).
- **A trail above the line,** 20 to 40 units toward the ridge. It broke the player who knows nothing: 0% to 40%
  finished. More than about 35 below the line began to hurt the regular on Long Water.
- **Dares high on `pour` and `wheel`.** An expert got neither in 100 runs, and fell in 36% and 48% of them.
- **The bot's ghost in these modes.** One more light among the lights. Your own best still races you.
- **"Too high" from the coach in Dare.** It is right, and it is the point. Every other hint stays.
- **A trail color as a reward.** Allowed, not built: nothing here showed that a total needs a reward.

## What the numbers are worth

- **The bots' limits are set by hand,** as in the README, and the player who knows nothing is made up. They rank
  layouts. They do not forecast people.
- **Half or a quarter of the misjudgment is an assumption.** The first row of each table is what is known.
- **Fun is not measured at all.** The sound has never been heard, and no real phone has shown this.
- **The pictures come from WebGL** in a software renderer. The WebGPU picture of the sparks has not been seen.
- **Seconds here** run from the first step, falls included. The README's medians are the run's own clock.

## Next

1. **Let the trail go dark as you get good.** One trail that starts complete, loses lamps on the ramps you surf cleanly,
   and leaves a bare ramp with the dares on it. It teaches at first and is gone before it is clutter. The bot can say how
   fast the lamps may go before the player who knows nothing falls again.
2. Dares that show their price before you go: a different beam for "a second" and "a fall".
3. Two colors for the two mistakes: a lamp shows whether you passed over it or under it.

## Commands

```sh
node tools/measure-sparks.ts guide --runs 200
node tools/measure-sparks.ts dare --course long-water --skill expert --preset source
node tools/measure-sparks.ts guide --hand two --runs 60
node tools/measure-sparks.ts flow --gift 5 --runs 60
node tools/film.ts /tmp/film "course=first-light&sparks=dare&bot=expert" --from 5 --to 9 --fps 30
```

In the browser, `?sparks=guide`, `dare` or `flow` starts with that mode chosen, also with `&bot=expert&at=6`.
