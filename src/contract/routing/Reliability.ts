/** Delay level: `STANDARD`, `SAFE` and `VERY_SAFE` are the p50, p70 and p90 of the trip's recorded delay at a stop, on the service date's day type, from the environment's realtime history: how late it arrives, for an arrival, and how early it departs, for a departure. For a trip with live realtime the level is predicted from its realtime times and how much that spread has grown since the last stop the vehicle passed. With a level, a plan boards only trips whose level departure the rider makes and arrives at the level arrival, and a transfer holds only when the feeder's level arrival plus the walk makes the connection's level departure. The times shown stay scheduled and realtime. Omitted means the timetable, on every operation. */
export type Reliability =
  | 'STANDARD'
  | 'SAFE'
  | 'VERY_SAFE'
  | (string & {});
