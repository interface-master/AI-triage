# AI triage

A simulated restaurant breaks on purpose. A customer complains. An AI clerk has to work out **which part of the restaurant caused the problem** and file a ticket to the right team, with evidence.

A kitchen behaves like a set of connected services. One order passes through many hands, and the station that looks guilty often isn't. We trigger every failure ourselves, so the right answer is always known and the clerk can be scored.

## Status

- [x] A calm restaurant with 15 roles
- [x] 13 failures, including seven whose logs are quiet or point at the wrong role
- [x] A history of solved tickets, many of them misfiled at first
- [x] Records in PostgreSQL, with an answer key the clerk cannot read
- [x] Hand-written stand-ins for three agents, and a score for each
- [x] AI versions of agents 1 and 2, scored with Gemini and a local model
- [x] An AI version of agent 3, [scored with a small local model](#results-so-far)
- [ ] Tickets filed in Jira
- [x] A live React screen
- [ ] Cloud setup with Terraform
- [ ] Three AI models compared on the same cases (two so far)

## Try it

You need Node.js 22 or newer.

```sh
npm install
npm run demo -- --seed 5 --cause saute-runs-late
```

This prints one complaint and the timeline behind it. Work out who should get the ticket, then add `--answer` to check. The other causes are listed in `src/sim/causes.ts`, or use `none` for a calm evening.

To fill a database with evenings, use Docker:

```sh
docker compose up --build
```

One container runs every role, and the other runs PostgreSQL. To look around afterwards:

```sh
docker compose exec db psql -U restaurant -c "SELECT * FROM records.complaints LIMIT 5"
```

To choose how many evenings to add:

```sh
docker compose run --rm restaurant npm run simulate -- --evenings 100 --seed 1000
```

## Watch it live

```sh
npm install
npm run ui
```

This opens a map of the restaurant. Orders move along the lines between the roles. Break something from the list, or click a component to see what can break there. Orders turn red when something goes wrong with them, then some become complaints. The clerk files each one five minutes later, once for each agent, and the map shows where each copy went.

Click a ticket to see what happened to the order, what each agent knew, and why it chose who it did. Click any moving order to follow that one instead.

- **It needs no database and no AI.** The simulation and the hand-written rules run in the browser.
- **To ask a real model,** start Ollama, open a ticket and press "Ask all three". It uses the same prompts as `score:ai`, with `--guide --timings --thinking off`. If Ollama runs on another machine, set `OLLAMA_URL`.
- **You see the answer. The agents don't.** They get the same incomplete records as in the scoring.
- **Breaking something never rewrites the past.** Everything before that minute stays the same. The one exception is the supplier: deliveries arrive before opening, so the evening starts again.

`npm run ui:build` writes a page to `dist/` that works on any web host, without the model button.

## What can go wrong

Six failures leave logs that point at the right role: the grill, sauté, expediter or waiter gets the timing wrong, the heat lamp goes off, or sauté over-salts its dishes.

The other seven are look-alikes. The logs hold the clue, but nothing says it matters:

| What we break | Who should get the ticket | Looks like the fault of | The clue |
| --- | --- | --- | --- |
| A terminal tells the grill to start early | Order system | Grill | Every early order used `terminal-3` |
| A burner runs cold | Maintenance | Sauté | Every late side used `burner-2` |
| A pager stops buzzing | Maintenance | Waiter | Every late table had `pager-4` |
| Plates are stored by the freezer | Busser | Whoever cooked it | Every cold plate came from `shelf-3` |
| A tub of seasoning has double salt | Prep cook | Whoever cooked it | Every salty dish used `tub-B` |
| A washer skips the rinse | Dishwasher | Whoever made it | Every strange item used `washer-2` |
| A supplier sends old stock | Purchasing | Whoever made it | Every strange item used `Lakeside` stock |

Nothing in the code says "complain now". Food cools while it waits, and customers complain when it arrives too cold.

## Three agents, each with more context

| Agent | What it sees | In a software team |
| --- | --- | --- |
| 1 | The complaint and who made the item | Reading each service's README |
| 2 | Plus the logs and equipment readings behind that order | Adding logs and metrics |
| 3 | Plus tickets: tonight's, and solved ones from past evenings | Adding incident history |

A past ticket records who it was first filed to, why they turned it down, who really caused it, and what gave it away. For example:

> **First filed to:** waiter
> **Reply:** Not ours. waiter checked and was working normally.
> **Solved by:** maintenance. Pager 4 was not buzzing, so the waiter never knew the plates were ready.
> **What gave it away:** The late pickups were all tables holding pager-4. The waiter was never buzzed.

So agent 3 learns which log entry to check. About 3% of past tickets were closed with the wrong answer, as in real life.

`src/clerk/views.ts` enforces what each agent can see. The first scores come from hand-written rules, which show what each layer of context is worth before any AI is involved:

```sh
npm run score -- --evenings 60 --wait 30
```

| Failures | Agent 1 | Agent 2 | Agent 3 |
| --- | --- | --- | --- |
| Logs point at the right role | 34% | 94% | 99% |
| Logs are quiet or misleading | 0% | 0% | 98% |
| All 13, counted equally | 16% | 43% | 98.5% |

`--wait` is how many minutes the clerk may collect more complaints before its answer counts. `--history` is how many past evenings agent 3 can read.

**Read the averages with care.** They depend on how many failures of each kind we chose to include, so compare the two groups instead. Agent 3 also does well because the same equipment fails again. Ticket history can't help with a problem nobody has seen before.

## The AI agents

All three agents also have AI versions. They get the same instructions and the same list of [what each role does](src/clerk/role-guide.ts). Only the context differs. To read exactly what they are asked, with no key needed:

```sh
npm run score:ai -- --preview
```

To score them, get a free key from [Google AI Studio](https://aistudio.google.com), copy `.env.example` to `.env`, and put the key in it. Then:

```sh
npm run score:ai
```

This tries 10 complaints for each failure and scores the rules on the same complaints for comparison. It makes 260 requests, so at 10 a minute it takes at least 26 minutes. Answers are saved in `answers/` as they arrive. If the run stops or reaches the daily limit, run the same command again and it carries on.

| Option | What it does |
| --- | --- |
| `--agents` | Which agents to run, such as `3` or `1,2,3`. The default is `1,2` |
| `--history` | How many past evenings agent 3 can look back on. The default is 200 |
| `--seed` | The first evening to use. Change it to test on fresh complaints |
| `--cases` | Complaints for each failure. The default is 10 |
| `--model` | A Gemini or Claude model, or one on your own computer. The default is `gemini-3.5-flash-lite` |
| `--thinking` | How long the model thinks first. Gemini: from `minimal` to `xhigh`, depending on the model. Claude: `low`, `medium`, `high`, `xhigh` or `max`. Local: `off`, `on`, or a level the model supports |
| `--guide` | Also tell both agents what a [normal evening](src/clerk/normal-guide.ts) looks like, such as the heat lamp's usual temperature |
| `--timings` | Also give agent 2 the minutes each step took, worked out in code |
| `--counts` | Also tell agent 3 [how every similar past ticket was solved](src/clerk/ticket-counts.ts), counted by the equipment used. Adds a `Counts 3` column, which answers from the counts with no AI |
| `--check` | Agent 3 [checks each possible cause](src/clerk/check-causes.ts) on its own before it decides. This asks several more questions per complaint |
| `--mistakes` | Also show who the last agent blamed by mistake, and why |
| `--per-minute` | Gemini requests a minute. The default is 10. Local models have no limit |

### Compare models

One command runs a model through every step, on evenings kept back for the final score:

```sh
npm run compare -- --model qwen3.5:9b --thinking off
npm run compare -- --model gemini-3.5-flash-lite --thinking high
npm run compare -- --model claude-haiku-5-5 --thinking high
```

| Column | What the model gets |
| --- | --- |
| `1 Complaint` | Agent 1: the complaint |
| `2 Logs` | Agent 2: plus the raw logs |
| `2 Timings` | Agent 2: plus normal values, and timings worked out in code |
| `3 Tickets` | Agent 3: plus past tickets |
| `3 Counts` | Agent 3: plus counts from the full ticket history |
| `Look-up`, `Counts only` | No AI, for comparison |

That is 650 requests for each model. If a run stops, the same command carries on. Claude models need an `ANTHROPIC_API_KEY` in `.env`, and paid credits. Add `--cases 1` for a short trial.

### RAG and LoRA

Two ways to help the same model, and they fix different problems.

- **RAG** looks things up and puts them in the prompt. Use it for facts that change, such as which pager is broken this month. Agent 3's past tickets are RAG.
- **LoRA** trains a small add-on to the model. Use it for a skill that stays the same, such as checking tonight's logs against what the past tickets blame.

The experiment tests one model four ways: alone, with RAG, with a LoRA, and with both. The LoRA trains on solved complaints from eight made-up restaurants where different equipment is at fault. The equipment that is usually at fault here, such as `pager-4`, never breaks in training. If the LoRA still helps when `pager-4` breaks, it learned the skill and didn't memorise the equipment.

All four run in Ollama as `qwen3.5:9b` with thinking off, like the earlier Qwen runs. The two versions without the LoRA need no training:

```sh
npm run lora:test -- --no-lora
```

**Results.** Each score covers 130 complaints. All four versions ran on the same Ollama, with thinking off.

| Version | Equipment it saw break in training | Equipment it never saw break |
| --- | --- | --- |
| Alone | 32.3% | 25.4% |
| LoRA | 59.2% | 55.4% |
| RAG | 67.7% | 64.6% |
| **RAG + LoRA** | **81.5%** | **80.0%** |
| No AI: copy the most common of 8 similar past tickets | 71.5% | 79.2% |
| No AI: the counts alone | 80.8% | 88.5% |

- **They add to each other.** RAG alone beats the LoRA alone, and the two together beat both.
- **The skill carried over.** The score is about the same with equipment that never broke in training. The kinds of failure were the same, though.
- **Simple code is still close.** Together, the two restaurants give 210 of 260 for RAG + LoRA, 196 for copying the most common answer, and 220 for the counts alone.
- **One failure got worse.** When a terminal tells the grill to start early, RAG + LoRA was right less often than RAG, 5 of 20 against 10.

Training a 9B model of this kind needs more memory than most Macs have, so it runs on Kaggle's free GPUs:

1. Open [train-lora.ipynb in Kaggle](https://www.kaggle.com/kernels/welcome?src=https://github.com/interface-master/AI-triage/blob/lora/train-lora.ipynb) and follow the steps at the top. Its first run is a short trial that shows whether the model fits.
2. Download `qwen-clerk.gguf` from the notebook's output into this folder, and add it to Ollama with the same settings as the original:

```sh
ollama show --modelfile qwen3.5:9b | awk '/^FROM /{if (!done++) print "FROM ./qwen-clerk.gguf"; next} {print}' > Modelfile
ollama create qwen-clerk -f Modelfile
npm run lora:test
```

#### Smaller models

The same training works for the 2B and 4B versions of Qwen3.5, to see how much a LoRA helps a smaller model. Set `SIZE` at the top of the notebook, and use that size in each name. For 4B:

```sh
ollama pull qwen3.5:4b
ollama show --modelfile qwen3.5:4b | awk '/^FROM /{if (!done++) print "FROM ./qwen-clerk-4b.gguf"; next} {print}' > Modelfile
ollama create qwen-clerk-4b -f Modelfile
npm run compare -- --model qwen3.5:4b --thinking off --seed 2000
npm run compare -- --model qwen-clerk-4b --thinking off --seed 2000
```

If Ollama says `tensor 'blk.0.ssm_beta.weight' not found`, it is too old for the file. The trained models need Ollama 0.40.20 or newer.

If it says `MTP block missing nextn.eh_proj`, the file came from an earlier version of the notebook. Turn off the speed-up it doesn't support:

```sh
printf 'FROM qwen-clerk\nPARAMETER draft_num_predict 0\n' > Modelfile
ollama create qwen-clerk -f Modelfile
```

The lessons are in `lora/`. To change them, edit `src/clerk/lessons.ts` and run `npm run lora:data`.

If you train again, use a new name such as `qwen-clerk-2` and add `--lora qwen-clerk-2` to the test. Answers are saved by model name.

### New failures

Real teams keep meeting problems nobody has solved before. This test adds four failures that the restaurant, its past tickets and the first LoRA have never seen:

| Failure | Belongs to | Why it is hard |
| --- | --- | --- |
| The fry station falls behind | `fry` | The logs show it, but no past answer was ever `fry` |
| The walk-in fridge runs warm | `maintenance` | Only a temperature reading shows it, and the search doesn't compare fridge readings |
| Terminal 2 sends sauté its tickets late | `order-system` | It looks like a slow sauté station |
| Cleaning spray settles on shelf 4 | `busser` | It looks like a washer problem or old stock |

It scores the same 40 complaints at three moments: when the failures are brand new, after 3 solved tickets for each, and after 30.

```sh
npm run new:test -- --no-ai    # Only the scores to beat. Takes seconds
npm run new:test               # Compares qwen-new with qwen-clerk
```

`qwen-new` is a copy of the plain model, made with `ollama cp qwen3.5:9b qwen-new`. For the fourth moment, train again with `NEW_FAILURES = True` in the notebook, add the file to Ollama as `qwen-clerk-retrained`, and run these. The second checks that it still handles the old failures:

```sh
npm run new:test -- --seed 8000 --search varied --lora qwen-clerk-retrained
npm run lora:test -- --model qwen-new --search varied --lora qwen-clerk-retrained
```

**Results with Qwen3.5 9B**

| Version | Brand new | 3 solved tickets each | 30 solved tickets each |
| --- | --- | --- | --- |
| RAG | 2.5% | 20.0% | 37.5% |
| RAG + LoRA | 17.5% | 22.5% | 37.5% |
| No AI: copy the most common answer | 0.0% | 17.5% | 30.0% |
| No AI: hand-written rules | 22.5% | 70.0% | 70.0% |

The LoRA's skill carried over to new equipment, but mostly not to new kinds of problem. The search often misses the few tickets that would help, and the model often ignores them when they are there.

**A better search.** When a problem has only been solved a few times, common ones crowd it out of the 8 tickets. Add `--search varied` to compare fridge readings too, and to show at most 2 tickets with the same closing note. It was chosen using the complaints in `--seed 7000`, so test it on other ones:

```sh
npm run new:test -- --seed 8000
npm run new:test -- --seed 8000 --search varied
```

**Results on fresh complaints** (`--seed 8000`, 40 complaints for each score)

| Version | Search | Brand new | 3 solved tickets each | 30 solved tickets each |
| --- | --- | --- | --- | --- |
| RAG, Qwen3.5 9B | usual | 2.5% | 10.0% | 35.0% |
| RAG + LoRA, Qwen3.5 9B | usual | 15.0% | 25.0% | 32.5% |
| RAG, Qwen3.5 9B | varied | 5.0% | 17.5% | 20.0% |
| RAG + LoRA, Qwen3.5 9B | varied | 20.0% | 27.5% | 47.5% |
| **RAG, Gemini 3.5 Flash-Lite, high thinking** | varied | **52.5%** | **72.5%** | **85.0%** |
| No AI: copy the most common answer | varied | 0.0% | 47.5% | 67.5% |
| No AI: hand-written rules | varied | 22.5% | 72.5% | 72.5% |

A stronger model does far better with the same information, so the small model is the main limit here. On the old failures, the varied search lowered plain Qwen with RAG from 66.2% to 54.2% and left RAG + LoRA level, at 81.2% instead of 80.8%. It shows more kinds of past problem, which only helps a model that can choose between them.

**Lessons for training again.** `lora/with-new-failures/` covers all 17 failures and uses the varied search. Each answer rules out past tickets whose delays looked different, then checks which equipment tonight's other complaints also used. A complaint is left out when that method gives the wrong role.

To see whether a stronger model does better, name it and leave out the LoRA:

```sh
npm run new:test -- --seed 8000 --search varied --model gemini-3.5-flash-lite --thinking high --no-lora
```

These failures are kept out of every other command, so earlier results don't change.

### Results so far

Each score covers 130 complaints, 10 for each failure. The AI is Qwen3.5 9B on a Mac, with thinking off. The model never changed, only what it was given. After building agent 3, we ran the main versions again on new evenings.

| Who files the ticket | Logs point at the right role | Logs are quiet or misleading | All | All, on new evenings |
| --- | --- | --- | --- | --- |
| AI agent 1: the complaint | 30.0% | 0.0% | 13.8% | 12.3% |
| AI agent 2: plus the logs | 30.0% | 2.9% | 15.4% | not run |
| AI agent 2: plus normal values and timings | 58.3% | 4.3% | 29.2% | 26.9% |
| **AI agent 3: plus past tickets** | **70.0%** | **67.1%** | **68.5%** | **70.8%** |
| AI agent 3: also checking each cause first | not run | not run | not run | 70.8% |
| No AI: copy the most common of 8 similar past tickets | 90.0% | 60.0% | 73.8% | 79.2% |
| No AI: hand-written rules for agent 3 | 95.0% | 100.0% | 97.7% | 94.6% |

- **Past tickets helped most,** mainly on the failures whose logs mislead. The result held on new evenings.
- **This small model hasn't beaten simple code.** The look-up leads overall in both sets. When the logs mislead, the two are about level: 65% for the AI and 64% for the look-up across both sets.
- **Extra steps didn't help this model.** Checking each cause first moved its mistakes to other failures, for the same score.
- **The rules had an advantage.** They were written by someone who knew the failures. The AI wasn't told about them.
- **Small differences may be chance.** An earlier change was worth 8 points on one set of complaints and 23 on another.

The same test with two models, on the new evenings:

| AI | Agent 1 | Agent 2 | Agent 3 |
| --- | --- | --- | --- |
| Qwen3.5 9B on a Mac, thinking off | 12.3% | 26.9% | 70.8% |
| Gemini 3.5 Flash-Lite, minimal thinking | 14.6% | 44.6% | 78.5% |

Both improve with each layer of context. Gemini's agent 3 is one ticket behind the look-up's 79.2%.

Then we tried two changes to agent 3 on the same evenings: more thinking, and `--counts`, which adds how every similar past ticket was solved.

| Agent 3 | Without counts | With counts |
| --- | --- | --- |
| Qwen3.5 9B on a Mac, thinking off | 70.8% | 76.2% |
| Gemini 3.5 Flash-Lite, minimal thinking | 78.5% | 81.5% |
| Gemini 3.5 Flash-Lite, high thinking | **88.5%** | not finished |
| No AI: look-up, or the counts alone | 79.2% | 88.5% |

- **With high thinking, the AI beats the look-up,** by 12 tickets out of 130.
- **No finished run beats the counts alone.** Give a model the counts and that is the score it has to beat.
- **The counts were designed after reading mistakes on these evenings,** so they still need a test on new ones.

To repeat the run on new evenings:

```sh
npm run score:ai -- --model qwen3.5:9b --thinking off --seed 2000 --agents 1,2,3 --guide --timings
```

### How agent 3 uses past tickets

A model can't read thousands of tickets, so code finds the 8 [most like the new complaint](src/clerk/look-up.ts) by comparing their logs. It never looks at how they were solved. The model reads those 8, including who turned each one down and what gave the real cause away, then checks that against tonight's other complaints.

The `Look-up 3` column copies the most common answer among those 8 tickets, with no AI. If agent 3 doesn't beat it, the search is doing the work and the model isn't.

### Use a model on your own computer

Local models have no daily limit and need no key. Install [Ollama](https://ollama.com), download a model, and name it:

```sh
ollama pull qwen3.5:9b
npm run score:ai -- --model qwen3.5:9b --thinking off --cases 2
```

Any model name that doesn't start with `gemini-`, `gemma-` or `claude-` goes to Ollama. So `gemma4:12b` runs on your computer, and `gemma-4-31b-it` runs at Google. This one is about 7 GB and suits a Mac with 16 GB of memory. Use Ollama 0.31.2 or newer, because older versions can ignore the answer format when thinking is off. If Ollama runs on another machine, set `OLLAMA_URL`.

The same question always gets the saved answer, so a second run is instant. Change the prompt and it asks again.

Google may use what you send on the free tier to improve its products. Everything sent here is made up.

## Keeping the test fair

- **Two database schemas.** `records` holds what a real restaurant would write down. `answer_key` holds what we broke. The `clerk` database role can read the first and has no access to the second.
- **Messy records.** About 10% of the timeline is missing, and one role's clock is wrong by up to 2 minutes.
- **Repeatable.** The same seed always replays the same evening.
- **No overlap.** Past tickets come from different evenings than the test cases.
- **Rare bad luck.** Very occasionally, food arrives cold when nothing is broken. The answer key records those complaints with no cause.

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/roles` | The scripts for each role |
| `src/sim` | The clock, message queue, menu, customers and causes |
| `src/clerk` | What each agent can see, the prompts, the hand-written rules and the scoring |
| `ui` | The React screen |
| `src/records` | Saving to PostgreSQL, and making the records messy |
| `db/schema.sql` | Tables and permissions |

## Tests

```sh
npm test
```

If you ran an earlier version, clear the old tables first with `docker compose down -v`.

The database tests run only when `DATABASE_URL` points to a PostgreSQL server.
