import { mkdirSync, writeFileSync } from 'node:fs';
import { writeLessons, writeNewLessons, type Lesson } from '../clerk/lessons';
import { fail } from './options';

const FOLDER = 'lora';
const RETRAIN = 'with-new-failures';
const RESTAURANTS = 8;
const PER_FAILURE = 2;

/** Writes the lessons a LoRA trains on. */
function main(): void {
  mkdirSync(`${FOLDER}/${RETRAIN}`, { recursive: true });
  save('train', writeLessons(RESTAURANTS, PER_FAILURE));
  // One more restaurant, kept out of training, to see whether the model is still improving on new complaints.
  save('valid', writeLessons(1, PER_FAILURE, RESTAURANTS));
  // For training again, with the new failures added and the better search.
  save(`${RETRAIN}/train`, writeNewLessons(RESTAURANTS, PER_FAILURE));
  save(`${RETRAIN}/valid`, writeNewLessons(1, PER_FAILURE, RESTAURANTS));
}

function save(name: string, lessons: Lesson[]): void {
  const file = `${FOLDER}/${name}.jsonl`;
  writeFileSync(file, lessons.map((lesson) => `${JSON.stringify(lesson)}\n`).join(''));
  console.log(`${file}: ${lessons.length} solved complaints`);
}

try {
  main();
} catch (error) {
  fail(error);
}
