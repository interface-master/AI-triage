# AI triage

A simulated restaurant breaks on purpose. A customer complains. An AI clerk has to work out **which part of the restaurant caused the problem** and file a ticket to the right team, with evidence.

A kitchen behaves like a set of connected services. One order passes through many hands, and the station that looks guilty often isn't. We trigger every failure ourselves, so the right answer is always known and the clerk can be scored.

## Status

- [x] A calm restaurant with 15 roles
- [x] Six failures, including three that no single order can explain
- [x] Records in PostgreSQL, with an answer key the clerk cannot read
- [x] Hand-written stand-ins for three agents, and a score for each
- [ ] The AI agents
- [ ] All 12 failures, with tickets filed in Jira
- [ ] A live React screen
- [ ] Cloud setup with Terraform
- [ ] Three AI models compared on the same cases

## Try it

You need Node.js 22 or newer.

```sh
npm install
npm run demo -- --seed 5 --cause saute-runs-late
```

This prints one complaint and the timeline behind it. Work out who should get the ticket, then add `--answer` to check. Other causes are `grill-starts-early`, `expediter-overwhelmed`, `heat-lamp-fails`, `prep-doubles-salt`, `dishwasher-skips-rinse` and `none`.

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

## What can go wrong

| What we break | Who should get the ticket | What gives it away |
| --- | --- | --- |
| Grill cooks too early | Grill | The steak finished long before the order was due |
| Sauté falls behind | Sauté | Everything else sat waiting for the side or sauce |
| Expediter is overwhelmed | Expediter | The course was ready, but the waiter was called late |
| Heat lamp fails | Maintenance | Every step was on time, but several tables got cold food |
| Prep doubles the salt | Prep cook | Salty dishes from different stations share a batch |
| Dishwasher skips the rinse | Dishwasher | Strange-tasting drinks and dishes share a rack |

The first four lead to the same complaint: the food was cold. Nothing in the code says "complain now". Food cools while it waits, and customers complain when it arrives too cold.

## Three agents, each with more context

| Agent | What it sees | In a software team |
| --- | --- | --- |
| 1 | The complaint and who made the item | Reading each service's README |
| 2 | Plus that table's timeline | Adding logs and metrics |
| 3 | Plus earlier complaints, shared batches and racks, and equipment readings | Adding incident history and shared systems |

`src/clerk/views.ts` enforces these limits. For now the decisions come from hand-written rules, which show what each layer of context is worth before any AI is involved:

```sh
npm run score
```

## Keeping the test fair

- **Two database schemas.** `records` holds what a real restaurant would write down. `answer_key` holds what we broke. The `clerk` database role can read the first and has no access to the second.
- **Messy records.** About 10% of the timeline is missing, and one role's clock is wrong by up to 2 minutes.
- **Repeatable.** The same seed always replays the same evening.
- **Rare bad luck.** Very occasionally, food arrives cold when nothing is broken. The answer key records those complaints with no cause.

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/roles` | The scripts for each role |
| `src/sim` | The clock, message queue, menu, customers and causes |
| `src/clerk` | What each agent can see, the hand-written rules and the scoring |
| `src/records` | Saving to PostgreSQL, and making the records messy |
| `db/schema.sql` | Tables and permissions |

## Tests

```sh
npm test
```

The database tests run only when `DATABASE_URL` points to a PostgreSQL server.
