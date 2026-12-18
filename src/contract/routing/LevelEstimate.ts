/** A time at a `Reliability` level. */
export interface LevelEstimate {
  time: string;
  /** The difference from the schedule, as an ISO-8601 duration such as `PT2M`; negative when earlier, such as `-PT1M`. */
  delay: string;
}
