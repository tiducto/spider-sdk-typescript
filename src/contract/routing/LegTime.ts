import type { LevelEstimate } from './LevelEstimate.ts';
import type { RealTimeEstimate } from './RealTimeEstimate.ts';

export interface LegTime {
  scheduledTime: string;
  /** Null without realtime. */
  estimated: RealTimeEstimate | null;
  /** The time at the requested `reliability`, predicted as `Stoptime.levelDeparture` and `levelArrival` are. On `start`, the departure at the level: the time to be at the stop by. On `end`, the arrival at the level. Null when `reliability` is omitted, on a walk leg, and for a live trip without a level prediction at that stop. */
  level: LevelEstimate | null;
}
