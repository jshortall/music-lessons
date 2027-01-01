// Every instrument's lesson path.
import { LESSONS as GUITAR_LESSONS } from './guitar/lessons.js';
import { PIANO_LESSONS } from './piano/lessons.js';

/** Every lesson, grouped by instrument, in path order. */
export const LESSONS = [...GUITAR_LESSONS, ...PIANO_LESSONS];

/** The lesson path for one instrument, in order. @param {import('../types').InstrumentId} instrument */
export const lessonsFor = (instrument) => LESSONS.filter((s) => s.lesson?.instrument === instrument);
