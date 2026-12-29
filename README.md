# AI triage

A simulated restaurant breaks on purpose. A customer complains. An AI clerk has to work out **which part of the restaurant caused the problem** and file a ticket to the right team, with evidence.

A kitchen behaves like a set of connected services. One order passes through many hands, and the station that looks guilty often isn't. We trigger every failure ourselves, so the right answer is always known and the clerk can be scored.

## Status

- [x] A calm restaurant with 15 roles
- [x] Three failures that all cause the same complaint: "My steak was cold"
- [x] Records in PostgreSQL, with an answer key the clerk cannot read
- [ ] The clerk, scored against simple rules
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

This prints one complaint and the timeline behind it. Work out who should get the ticket, then add `--answer` to check. Other causes are `grill-starts-early`, `expediter-overwhelmed` and `none`.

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

## Three causes, one complaint

| What we break | Who should get the ticket | What gives it away |
| --- | --- | --- |
| Grill cooks too early | Grill | The steak finished long before the order was due |
| Sauté falls behind | Sauté | Everything else sat waiting for the side or sauce |
| Expediter is overwhelmed | Expediter | The course was ready, but the waiter was called late |

Nothing in the code says "complain now". Food cools while it waits, and customers complain when it arrives too cold.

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
| `src/records` | Saving to PostgreSQL, and making the records messy |
| `db/schema.sql` | Tables and permissions |

## Tests

```sh
npm test
```

The database tests run only when `DATABASE_URL` points to a PostgreSQL server.
