import { z } from 'zod';

// Both policies the page runs under forbid eval, so zod's compiled parsers are never available;
// saying so up front stops it probing with `Function('')`, which each policy reports as a violation.
z.config({ jitless: true });
