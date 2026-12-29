import type { Role, World } from '../sim/world';

/** Greets parties and seats them when a table is free. */
export function createHost(tableCount = 24): Role {
  const freeTables = Array.from({ length: tableCount }, (_, i) => i + 1);
  const waiting: number[] = [];

  const seatNext = (world: World): void => {
    while (freeTables.length > 0 && waiting.length > 0) {
      const table = freeTables.shift() as number;
      const partySize = waiting.shift() as number;
      world.records.seatings.push({ table, partySize, at: world.now });
      world.send('waiter', { type: 'party-seated', table, partySize });
    }
  };

  return (message, world) => {
    switch (message.type) {
      case 'open':
        for (let at = 2; at < world.closesAt; at += world.random.between(3, 8)) {
          world.send('host', { type: 'party-arrived', partySize: world.random.integer(1, 4) }, at);
        }
        break;
      case 'party-arrived':
        waiting.push(message.partySize);
        seatNext(world);
        break;
      case 'table-ready':
        freeTables.push(message.table);
        seatNext(world);
        break;
    }
  };
}

/** Clears finished tables, sends the dishes to be washed and frees the table. */
export function createBusser(): Role {
  return (message, world) => {
    if (message.type !== 'table-finished') return;
    const clearing = world.random.between(2, 5);
    world.log(
      { role: 'busser', event: 'cleared', table: message.table, orderId: null, course: null, componentId: null },
      world.now + clearing,
    );
    world.send('dishwasher', { type: 'dishes-returned', count: world.random.integer(4, 12) }, clearing);
    world.send('host', { type: 'table-ready', table: message.table }, clearing);
  };
}
