import type { PickupDropoffType } from './PickupDropoffType.ts';
import type { RealtimeState } from './RealtimeState.ts';
import type { StopDeparturesStop } from './StopDeparturesStop.ts';
import type { StopDeparturesTrip } from './StopDeparturesTrip.ts';
import type { TripVehicle } from './TripVehicle.ts';

export interface StopDeparturesStoptime {
  /** Unix seconds at the start of the trip's service day; it plus a seconds field gives that time as Unix seconds. */
  serviceDay: number;
  /** The GTFS service date of the departure's trip, `YYYY-MM-DD`, as `Leg.serviceDate`. For a departure past 24:00 of its service day, it is the day before the departure's calendar date. */
  serviceDate: string;
  /** Seconds after `serviceDay`. */
  scheduledDeparture: number;
  /** Seconds after `serviceDay`, realtime merged in; the schedule when there is none. */
  realtimeDeparture: number;
  /** True when `realtimeDeparture` comes from realtime. */
  realtime: boolean;
  realtimeState: RealtimeState;
  /** Seconds of arrival delay at the requested `reliability`: that level's percentile of how late the trip has arrived at this stop on the service date's day type, from the environment's realtime history. Never below 0. At each level, no trip arrives at a stop, delay applied, before an earlier trip of the same pattern does. Null when `reliability` is omitted, when the trip has live realtime, a canceled trip included, or when there is no history. */
  typicalArrivalDelay: number | null;
  /** Seconds of departure delay at the requested `reliability`: that level's percentile of how early the trip has departed this stop on the service date's day type, from the environment's realtime history, as an offset from the scheduled departure. Never above 0. Null when `reliability` is omitted, when the trip has live realtime, a canceled trip included, or when there is no history. */
  typicalDepartureDelay: number | null;
  /** Seconds after `serviceDay`: the trip's predicted arrival at this stop at the requested `reliability`. Without live realtime, the scheduled arrival plus the level's percentile of how late the trip has arrived at this stop on the service date's day type, from the environment's realtime history; never earlier than the scheduled arrival. With live realtime, the realtime arrival plus the level's spread of the environment's realtime history (its travel and dwell times per stretch and stop) grown along the trip since the last stop the vehicle passed; never earlier than the realtime arrival. A stop without history adds no delay. Null when `reliability` is omitted, on a canceled trip, and for a live trip at a stop the vehicle has passed or without a level prediction. */
  levelArrival: number | null;
  /** Seconds after `serviceDay`: the trip's predicted departure from this stop at the requested `reliability`. Without live realtime, the scheduled departure moved earlier by the level's percentile of how early the trip has departed this stop on the service date's day type, from the environment's realtime history; never later than the scheduled departure. With live realtime, the realtime departure moved earlier by the level's early spread of the environment's realtime history (its travel and dwell times per stretch and stop) grown along the trip since the last stop the vehicle passed; never later than the realtime departure. A stop without history moves it by nothing. Null when `reliability` is omitted, on a canceled trip, and for a live trip at a stop the vehicle has passed or without a level prediction. */
  levelDeparture: number | null;
  /** How a rider boards here. Never `NONE`: departures nobody can board are left out. */
  pickupType: PickupDropoffType;
  /** How a rider alights here. */
  dropoffType: PickupDropoffType;
  /** Null when the feed has none. */
  headsign: string | null;
  /** The position in the trip of this departure, as the trip's `stopPosition`. */
  stopPosition: number | null;
  /** The stop the departure leaves from, which tells a station's stops apart. */
  stop: StopDeparturesStop;
  trip: StopDeparturesTrip;
  /** The vehicle running the departure's trip run, as the realtime trip update names it. A Spider extension: OTP 2.10 has no vehicle on a departure. Null until a vehicle is matched to the run. Its `wheelchairAccessible` is the vehicle's realtime access, separate from `trip.wheelchairAccessible`, which stays the timetable's. */
  vehicle: TripVehicle | null;
}
