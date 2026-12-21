import type { BookKind } from '../../src/studio/types';
import { booklets } from './booklets';
import { books } from './books';
import { foldouts } from './foldouts';
import { zines } from './zines';

/** What the zine maker can make, group by group. */
export const zine: BookKind = { id: 'zine', name: 'Zine', noun: 'zine', designs: [...zines, ...booklets, ...foldouts, ...books] };
