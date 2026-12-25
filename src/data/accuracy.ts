/** The few numbers quoted on the page. tests/copy.test.ts fails if they drift from calibration.json. */
export const ACCURACY = {
  /** Best of 200 with no edge: how often a plain t > 2 test is fooled, and how often this one is. */
  plainFooled: 0.99, oursFooled: 99, bestOfRuns: 18000,
  /** Real edges with five years of data, first try. */
  caughtStrong: 0.75, caughtModest: 0.09,
}
