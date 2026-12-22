import type { BookKind } from '../../src/studio/types';
import { booklets } from './booklets';
import { books } from './books';
import { foldouts } from './foldouts';
import { zines } from './zines';

/** What the photobook maker can make, group by group. The id is from when it made only zines: saved work goes by it. */
export const photobook: BookKind = { id: 'zine', name: 'Photobook', noun: 'book', designs: [...zines, ...booklets, ...foldouts, ...books] };
