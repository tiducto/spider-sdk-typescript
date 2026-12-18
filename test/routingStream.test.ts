import test from 'node:test';
import assert from 'node:assert/strict';
import { Location, SpiderClient, ViaLocation } from '../src/index.ts';
import type { PlanStreamEvent, PlanStreamRequestOptions } from '../src/index.ts';
import { parsePlanStreamRecord } from '../src/routing.ts';
import type { FetchLike } from '../src/http.ts';
import type { Captured } from './support.ts';

const STREAM_OPTIONS: PlanStreamRequestOptions = {
  origin: Location.stop('1:A'),
  destination: Location.stop('1:B'),
  targetResults: 5,
  maxWindowMinutes: 180,
};

const PAGE_INFO_FRAME = 'event: pageInfo\ndata: {"startCursor":"s","endCursor":"e","hasNextPage":true,"hasPreviousPage":false,"searchWindowUsed":"PT2H","routingErrors":[]}\n\n';
const DONE_FRAME = 'event: done\ndata: {"iterations":2,"windowSeconds":7200,"resultCount":1,"stoppedBy":"targetResults"}\n\n';

test('chunk maps itineraries with realtime delays', () => {
  const data = JSON.stringify({
    frontier: 1800,
    found: 3,
    finalized: 1,
    results: [
      {
        numberOfTransfers: 1,
        start: '2026-07-15T08:00:00Z',
        end: '2026-07-15T08:30:00Z',
        duration: 1800,
        waitingTime: 0,
        legs: [
          {
            mode: 'BUS',
            start: { scheduledTime: '2026-07-15T08:00:00Z', estimated: { time: '2026-07-15T08:01:00Z', delay: 'PT60S' } },
            end: { scheduledTime: '2026-07-15T08:30:00Z', estimated: { time: '2026-07-15T08:32:00Z', delay: 'PT120S' } },
            typicalArrivalDelay: 75,
            typicalStartArrivalDelay: 25,
            realtimeState: 'UPDATED',
            realTime: true,
            serviceDate: '2026-07-15',
            from: { name: 'Origin', stop: { gtfsId: '1:A', wheelchairBoarding: 'NO_INFORMATION', platformCode: null, zoneId: null } },
            to: { name: 'Dest', stop: { gtfsId: '1:B', wheelchairBoarding: 'NO_INFORMATION', platformCode: null, zoneId: null } },
            route: { gtfsId: '1:L12', shortName: '12', longName: null, color: null, textColor: null },
            headsign: null,
            distance: 5000,
            duration: 1800,
            trip: { gtfsId: '1:T', bikesAllowed: 'NO_INFORMATION' },
            pickupType: 'SCHEDULED',
            dropoffType: 'COORDINATE_WITH_DRIVER',
            interlineWithPreviousLeg: true,
            legGeometry: { points: '_izlhA~rlgdF' },
          },
        ],
      },
    ],
  });

  const event = parsePlanStreamRecord('chunk', data);
  assert.equal(event?.type, 'result');
  if (event?.type !== 'result') return;

  const itinerary = event.itineraries[0];
  assert.equal(itinerary.numberOfTransfers, 1);
  assert.equal(itinerary.durationSeconds, 1800);
  assert.equal(itinerary.accessibilityScore, null);

  const leg = itinerary.legs[0];
  assert.equal(leg.mode, 'BUS');
  assert.equal(leg.startDelaySeconds, 60);
  assert.equal(leg.endDelaySeconds, 120);
  assert.equal(leg.startEstimated, '2026-07-15T08:01:00Z');
  assert.equal(leg.isRealtime, true);
  assert.equal(leg.realtimeState, 'UPDATED');
  assert.equal(leg.serviceDate, '2026-07-15');
  assert.equal(leg.typicalArrivalDelaySeconds, 75);
  assert.equal(leg.typicalStartArrivalDelaySeconds, 25);
  assert.equal(leg.interlineWithPreviousLeg, true);
  assert.equal(leg.pickupType, 'SCHEDULED');
  assert.equal(leg.dropoffType, 'COORDINATE_WITH_DRIVER');
  assert.equal(leg.fromName, 'Origin');
  assert.equal(leg.fromGtfsId, '1:A');
  // Null display fields stay null.
  assert.equal(leg.fromPlatformCode, null);
  assert.equal(leg.toZoneId, null);
  assert.equal(leg.routeGtfsId, '1:L12');
  assert.equal(leg.routeColor, null);
  assert.equal(leg.routeTextColor, null);
});

test('chunk maps a null typicalStartArrivalDelay to null', () => {
  const data = JSON.stringify({
    frontier: 600,
    found: 1,
    finalized: 1,
    results: [
      {
        numberOfTransfers: 0,
        start: '2026-07-15T08:00:00Z',
        end: '2026-07-15T08:10:00Z',
        duration: 600,
        waitingTime: 0,
        legs: [
          {
            mode: 'BUS',
            start: { scheduledTime: '2026-07-15T08:00:00Z', estimated: null },
            end: { scheduledTime: '2026-07-15T08:10:00Z', estimated: null },
            typicalArrivalDelay: null,
            typicalStartArrivalDelay: null,
            realtimeState: 'SCHEDULED',
            realTime: false,
            serviceDate: '2026-07-15',
            from: { name: 'A', stop: { gtfsId: '1:A', wheelchairBoarding: 'NO_INFORMATION', platformCode: null, zoneId: null } },
            to: { name: 'B', stop: { gtfsId: '1:B', wheelchairBoarding: 'NO_INFORMATION', platformCode: null, zoneId: null } },
            route: { gtfsId: '1:L12', shortName: '12', longName: null, color: null, textColor: null },
            headsign: null,
            distance: 2000,
            duration: 600,
            trip: { gtfsId: '1:T', bikesAllowed: 'NO_INFORMATION' },
            pickupType: 'SCHEDULED',
            dropoffType: 'SCHEDULED',
            interlineWithPreviousLeg: false,
            legGeometry: { points: '_izlhA~rlgdF' },
          },
        ],
      },
    ],
  });

  const event = parsePlanStreamRecord('chunk', data);
  assert.equal(event?.type, 'result');
  if (event?.type !== 'result') return;
  assert.equal(event.itineraries[0].legs[0].typicalStartArrivalDelaySeconds, null);
});

// The `pageInfo` frame is the terminal `done` event — it carries the continuation RoutePageInfo.
test('pageInfo maps to the terminal done with continuation cursors', () => {
  const data = JSON.stringify({ startCursor: 'c-prev', endCursor: 'c-next', hasNextPage: true, hasPreviousPage: false, searchWindowUsed: 'PT1H', routingErrors: [] });
  const event = parsePlanStreamRecord('pageInfo', data);
  assert.equal(event?.type, 'done');
  if (event?.type !== 'done') return;
  assert.equal(event.pageInfo.startCursor, 'c-prev');
  assert.equal(event.pageInfo.endCursor, 'c-next');
  assert.equal(event.pageInfo.hasNextPage, true);
  assert.equal(event.pageInfo.hasPreviousPage, false);
  assert.equal(event.pageInfo.searchWindowUsed, 'PT1H');
  assert.deepEqual(event.routingErrors, []);
});

test('pageInfo routingErrors map onto done like the batch plan', () => {
  const data = JSON.stringify({
    startCursor: null,
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    searchWindowUsed: null,
    routingErrors: [
      { code: 'OUTSIDE_SERVICE_PERIOD', description: 'date is outside the feed', inputField: 'DATE_TIME' },
      { code: 'LOCATION_NOT_FOUND', description: 'unknown stop' },
    ],
  });
  const event = parsePlanStreamRecord('pageInfo', data);
  assert.equal(event?.type, 'done');
  if (event?.type !== 'done') return;
  assert.equal(event.pageInfo.searchWindowUsed, null);
  assert.deepEqual(event.routingErrors, [
    { code: 'OUTSIDE_SERVICE_PERIOD', description: 'date is outside the feed', inputField: 'DATE_TIME' },
    { code: 'LOCATION_NOT_FOUND', description: 'unknown stop', inputField: null },
  ]);
});

test('pageInfo carries the no-transit notices of a search that ran', () => {
  const data = JSON.stringify({
    startCursor: null,
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    searchWindowUsed: 'PT2H',
    routingErrors: [{ code: 'NO_TRANSIT_CONNECTION_IN_SEARCH_WINDOW', description: 'no transit', inputField: 'DATE_TIME' }],
  });
  const event = parsePlanStreamRecord('pageInfo', data);
  assert.equal(event?.type, 'done');
  if (event?.type !== 'done') return;
  assert.deepEqual(event.routingErrors, [
    { code: 'NO_TRANSIT_CONNECTION_IN_SEARCH_WINDOW', description: 'no transit', inputField: 'DATE_TIME' },
  ]);
});

// The wire `done` telemetry frame just ends the stream — it is dropped, not surfaced as an event.
test('done frame is dropped', () => {
  const data = JSON.stringify({ iterations: 3, windowSeconds: 3600, resultCount: 5, stoppedBy: 'targetResults' });
  assert.equal(parsePlanStreamRecord('done', data), null);
});

test('heartbeats, error and other unknown events are ignored', () => {
  assert.equal(parsePlanStreamRecord('message', ''), null);
  assert.equal(parsePlanStreamRecord('weird', JSON.stringify({ x: 1 })), null);
  assert.equal(parsePlanStreamRecord('error', JSON.stringify({ code: 'bad_request', message: 'targetResults is required' })), null);
});

test('a malformed chunk is a terminal decoding failure', () => {
  const event = parsePlanStreamRecord('chunk', '{not json');
  assert.equal(event?.type === 'failure' && event.error.code, 'decoding');
});

test('planStream POSTs the REST body to /routing/v1/plan-stream and streams result then done events', async () => {
  const frames = [
    'event: chunk\ndata: {"frontier":600,"found":1,"finalized":1,"results":[{"numberOfTransfers":0,"start":"2026-07-15T08:00:00Z","end":"2026-07-15T08:20:00Z","duration":1200,"legs":[]}]}\n\n',
    'event: progress\ndata: {"frontier":1200}\n\n',
    // A record split across two reads exercises the cross-chunk buffering.
    'event: pageInfo\ndata: {"startCursor":"a","endCursor":',
    '"b","hasNextPage":true,"hasPreviousPage":false,"searchWindowUsed":"PT20M","routingErrors":[]}\n\n',
    DONE_FRAME,
  ];
  const mock = sseFetch(frames);
  const client = new SpiderClient('https://brno.api.tiducto.eu', 'k', { fetch: mock.fetch });

  const events = await collect(client.routing.planStream({
    origin: Location.stop('1:A'),
    destination: Location.coordinate(49.2, 16.6),
    departAt: new Date('2026-07-15T08:00:00Z'),
    via: [ViaLocation.visit(Location.stop('1:W'), 60), ViaLocation.passThrough('1:V')],
    targetResults: 5,
    maxWindowMinutes: 180,
    reliability: 'SAFE',
  }));

  assert.equal(mock.calls.length, 1);
  const call = mock.calls[0];
  assert.equal(call.url, 'https://brno.api.tiducto.eu/routing/v1/plan-stream');
  assert.equal(call.method, 'POST');
  assert.equal(call.headers.get('apikey'), 'k');
  assert.equal(call.headers.get('accept'), 'text/event-stream');
  assert.equal(call.headers.get('content-type'), 'application/json');
  // A fresh stream sends no continuation cursors.
  assert.equal(
    call.body,
    '{"dateTime":{"earliestDeparture":"2026-07-15T08:00:00.000Z"},'
      + '"origin":{"location":{"stopLocation":{"stopLocationId":"1:A"}}},'
      + '"destination":{"location":{"coordinate":{"latitude":49.2,"longitude":16.6}}},'
      + '"via":[{"visit":{"stopLocationIds":["1:W"],"minimumWaitTime":"PT60S"}},{"passThrough":{"stopLocationIds":["1:V"]}}],'
      + '"targetResults":5,"maxWindow":"PT180M","reliability":"SAFE"}',
  );

  assert.deepEqual(events.map((e) => e.type), ['result', 'done']);
  const [result, done] = events;
  assert.equal(result.type === 'result' && result.itineraries.length, 1);
  assert.equal(done.type === 'done' && done.pageInfo.endCursor, 'b');
  assert.equal(done.type === 'done' && done.pageInfo.hasNextPage, true);
  assert.equal(done.type === 'done' && done.pageInfo.searchWindowUsed, 'PT20M');
});

// planStreamNext continues a stream forward: same options plus a raw `endCursor`, sent as `after`.
test('planStreamNext continues forward from a done endCursor via after', async () => {
  const mock = sseFetch([PAGE_INFO_FRAME, DONE_FRAME]);
  const client = new SpiderClient('https://brno.api.tiducto.eu', 'k', { fetch: mock.fetch });

  const events = await collect(client.routing.planStreamNext(
    { origin: Location.stop('1:A'), destination: Location.stop('1:B'), targetResults: 8, maxWindowMinutes: 120 },
    'cursor-end',
  ));

  assert.equal(mock.calls.length, 1);
  assert.equal(mock.calls[0].url, 'https://brno.api.tiducto.eu/routing/v1/plan-stream');
  const body = JSON.parse(mock.calls[0].body);
  assert.equal(body.after, 'cursor-end');
  assert.equal('before' in body, false);
  assert.equal(body.targetResults, 8);
  assert.equal(body.maxWindow, 'PT120M');
  assert.equal('reliability' in body, false);
  assert.deepEqual(events.map((e) => e.type), ['done']);
});

// planStreamPrevious continues a stream backward: same options plus a raw `startCursor`, sent as `before`.
test('planStreamPrevious continues backward from a done startCursor via before', async () => {
  const mock = sseFetch([PAGE_INFO_FRAME, DONE_FRAME]);
  const client = new SpiderClient('https://brno.api.tiducto.eu', 'k', { fetch: mock.fetch });

  const events = await collect(client.routing.planStreamPrevious({ ...STREAM_OPTIONS, reliability: 'VERY_SAFE' }, 'cursor-start'));

  assert.equal(mock.calls.length, 1);
  const body = JSON.parse(mock.calls[0].body);
  assert.equal(body.before, 'cursor-start');
  assert.equal('after' in body, false);
  assert.equal(body.reliability, 'VERY_SAFE');
  assert.deepEqual(events.map((e) => e.type), ['done']);
});

test('planStream rejects a maxWindow under 2 h, or none, before any request', async () => {
  const mock = sseFetch([PAGE_INFO_FRAME, DONE_FRAME]);
  const client = new SpiderClient('https://x', 'k', { fetch: mock.fetch });

  const cases: [PlanStreamRequestOptions, string][] = [
    [{ ...STREAM_OPTIONS, maxWindowMinutes: 119 }, 'maxWindow is out of range'],
    [{ ...STREAM_OPTIONS, maxWindowMinutes: Number.NaN }, 'maxWindow is out of range'],
    // A plain-JS caller can leave out a required option.
    [{ ...STREAM_OPTIONS, maxWindowMinutes: undefined as unknown as number }, 'maxWindow is required'],
  ];
  for (const [options, message] of cases) {
    const events = await collect(client.routing.planStream(options));
    assert.equal(events.length, 1);
    const ev = events[0];
    assert.equal(ev.type === 'failure' && ev.error.code, 'bad_request');
    assert.equal(ev.type === 'failure' && ev.error.field, 'maxWindow');
    assert.equal(ev.type === 'failure' && ev.error.message, message);
  }
  assert.equal(mock.calls.length, 0);

  await collect(client.routing.planStream({ ...STREAM_OPTIONS, maxWindowMinutes: 120 }));
  assert.equal(JSON.parse(mock.calls[0].body).maxWindow, 'PT120M');
});

test('planStream and its continuations reject an out-of-range via before any request', async () => {
  const mock = sseFetch([]);
  const client = new SpiderClient('https://x', 'k', { fetch: mock.fetch });

  for (const [via, field] of [
    [ViaLocation.passThrough(), 'via'],
    [ViaLocation.visit(Location.stop('1:V'), 3601), 'via.visit.minimumWaitTime'],
  ] as const) {
    const options = { ...STREAM_OPTIONS, via: [via] };
    for (const stream of [
      client.routing.planStream(options),
      client.routing.planStreamNext(options, 'c'),
      client.routing.planStreamPrevious(options, 'c'),
    ]) {
      const [ev] = await collect(stream);
      assert.equal(ev.type === 'failure' && ev.error.field, field);
    }
  }
  assert.equal(mock.calls.length, 0);
});

test('planStream rejects a visit to a coordinate as via is invalid before any request', async () => {
  const mock = sseFetch([PAGE_INFO_FRAME, DONE_FRAME]);
  const client = new SpiderClient('https://x', 'k', { fetch: mock.fetch });
  const options = { ...STREAM_OPTIONS, via: [ViaLocation.visit(Location.coordinate(49.2, 16.6))] };

  for (const stream of [
    client.routing.planStream(options),
    client.routing.planStreamNext(options, 'c'),
    client.routing.planStreamPrevious(options, 'c'),
  ]) {
    const events = await collect(stream);
    assert.equal(events.length, 1);
    const ev = events[0];
    assert.equal(ev.type, 'failure');
    if (ev.type === 'failure') {
      assert.equal(ev.error.code, 'bad_request');
      assert.equal(ev.error.field, 'via');
      assert.equal(ev.error.message, 'via is invalid');
    }
  }
  assert.equal(mock.calls.length, 0);
});

test('a stream that ends before pageInfo is a network failure after the events it sent', async () => {
  const chunk = 'event: chunk\ndata: {"frontier":600,"found":1,"finalized":1,"results":[]}\n\n';
  const cases: [Response, string[]][] = [
    [streamResponse([chunk]), ['result', 'failure']],
    [streamResponse([]), ['failure']],
    [streamResponse([chunk], new TypeError('terminated')), ['result', 'failure']],
    [streamResponse(['event: chunk\ndata: {"frontier":600,"found":1,"fin']), ['failure']],
    [streamResponse([chunk, 'event: pageInfo\ndata: {"startCursor":"s","endCu']), ['result', 'failure']],
    [streamResponse([chunk, PAGE_INFO_FRAME.trimEnd()]), ['result', 'failure']],
    [new Response(JSON.stringify({ itineraries: [] }), { status: 200, headers: { 'content-type': 'application/json' } }), ['failure']],
  ];
  for (const [response, types] of cases) {
    const client = new SpiderClient('https://x', 'k', { fetch: (async () => response) as FetchLike });

    const events = await collect(client.routing.planStream(STREAM_OPTIONS));

    assert.deepEqual(events.map((e) => e.type), types);
    const last = events[events.length - 1];
    assert.equal(last.type === 'failure' && last.error.code, 'network');
  }
});

test('a stream cut after its pageInfo ends with that done, not a failure', async () => {
  for (const response of [streamResponse([PAGE_INFO_FRAME], new TypeError('terminated')), streamResponse([PAGE_INFO_FRAME])]) {
    const client = new SpiderClient('https://x', 'k', { fetch: (async () => response) as FetchLike });

    const events = await collect(client.routing.planStream(STREAM_OPTIONS));

    assert.deepEqual(events.map((e) => e.type), ['done']);
  }
});

test('a malformed frame ends the stream with that decoding failure', async () => {
  const mock = sseFetch(['event: chunk\ndata: {not json\n\n', PAGE_INFO_FRAME, DONE_FRAME]);
  const client = new SpiderClient('https://x', 'k', { fetch: mock.fetch });

  const events = await collect(client.routing.planStream(STREAM_OPTIONS));

  assert.deepEqual(events.map((e) => e.type), ['failure']);
  assert.equal(events[0].type === 'failure' && events[0].error.code, 'decoding');
});

test('planStream surfaces a 400 sent before the stream as bad_request naming the field', async () => {
  const fetch: FetchLike = async () => new Response(
    JSON.stringify({ code: 'bad_request', message: 'targetResults is out of range', field: 'targetResults' }),
    { status: 400, headers: { 'content-type': 'application/json' } },
  );
  const client = new SpiderClient('https://x', 'k', { fetch });

  const events = await collect(client.routing.planStream({ ...STREAM_OPTIONS, targetResults: 500 }));

  assert.equal(events.length, 1);
  const ev = events[0];
  assert.equal(ev.type, 'failure');
  if (ev.type === 'failure') {
    assert.equal(ev.error.code, 'bad_request');
    assert.equal(ev.error.httpStatus, 400);
    assert.equal(ev.error.field, 'targetResults');
    assert.equal(ev.error.message, 'POST /routing/v1/plan-stream -> 400: targetResults is out of range');
  }
});

test('planStream surfaces a plan-limit 403 before the stream starts as a single failure with its code', async () => {
  for (const [code, message] of [
    ['planning_limit_reached', 'trip planning limit reached'],
    ['agreement_inactive', 'agreement is not active'],
  ] as const) {
    const fetch: FetchLike = async () =>
      new Response(JSON.stringify({ error: code, message }), { status: 403, headers: { 'content-type': 'application/json' } });
    const client = new SpiderClient('https://x', 'k', { fetch });

    for (const stream of [
      client.routing.planStream(STREAM_OPTIONS),
      client.routing.planStreamNext(STREAM_OPTIONS, 'cursor'),
    ]) {
      const events = await collect(stream);

      assert.equal(events.length, 1);
      const ev = events[0];
      assert.equal(ev.type, 'failure');
      if (ev.type === 'failure') {
        assert.equal(ev.error.code, code);
        assert.equal(ev.error.httpStatus, 403);
        assert.equal(ev.error.serverCode, code);
        assert.equal(ev.error.message, message);
      }
    }
  }
});

test('planStream surfaces a non-2xx response as a single failure event', async () => {
  const fetch: FetchLike = async () => new Response('forbidden', { status: 403 });
  const client = new SpiderClient('https://x', 'k', { fetch });

  const events = await collect(client.routing.planStream(STREAM_OPTIONS));

  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'failure');
  if (events[0].type !== 'failure') return;
  assert.equal(events[0].error.code, 'unauthorized');
  assert.equal(events[0].error.httpStatus, 403);
});

async function collect(stream: AsyncGenerator<PlanStreamEvent>): Promise<PlanStreamEvent[]> {
  const events: PlanStreamEvent[] = [];
  for await (const ev of stream) events.push(ev);
  return events;
}

function streamResponse(frames: readonly string[], cut?: Error): Response {
  const encoder = new TextEncoder();
  let next = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (next < frames.length) controller.enqueue(encoder.encode(frames[next++]));
      else if (cut != null) controller.error(cut);
      else controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

function sseFetch(frames: readonly string[]): { fetch: FetchLike; calls: Captured[] } {
  const calls: Captured[] = [];
  const fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    calls.push({
      url: String(input),
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? init.body : '',
    });
    return streamResponse(frames);
  };
  return { fetch: fetch as FetchLike, calls };
}

test('planStream and its continuations send excludedTransitModes as modes.transit.exclude', async () => {
  const mock = sseFetch([PAGE_INFO_FRAME, DONE_FRAME]);
  const client = new SpiderClient('https://x', 'k', { fetch: mock.fetch });
  const options: PlanStreamRequestOptions = {
    origin: Location.stop('1:A'),
    destination: Location.stop('1:B'),
    departAt: new Date('2026-07-15T08:00:00Z'),
    targetResults: 5,
    maxWindowMinutes: 120,
    excludedTransitModes: ['TRAM', 'WALK', 'UNKNOWN'],
  };

  await collect(client.routing.planStream(options));
  await collect(client.routing.planStreamNext(options, 'c-end'));
  await collect(client.routing.planStreamPrevious(options, 'c-start'));
  await collect(client.routing.planStream({ ...options, excludedTransitModes: [] }));
  await collect(client.routing.planStream({ ...options, allowedTransitModes: ['WALK'], excludedTransitModes: ['TRAM'] }));

  const body = '{"dateTime":{"earliestDeparture":"2026-07-15T08:00:00.000Z"},'
    + '"origin":{"location":{"stopLocation":{"stopLocationId":"1:A"}}},'
    + '"destination":{"location":{"stopLocation":{"stopLocationId":"1:B"}}},'
    + '"modes":{"transit":{"exclude":["TRAM"]}},'
    + '"targetResults":5,"maxWindow":"PT120M"';
  assert.equal(mock.calls[0].body, body + '}');
  assert.equal(mock.calls[1].body, body + ',"after":"c-end"}');
  assert.equal(mock.calls[2].body, body + ',"before":"c-start"}');
  assert.equal('modes' in JSON.parse(mock.calls[3].body), false);
  assert.equal(mock.calls[4].body, body + '}');
});

test('planStream and its continuations with both allowed and excluded transit modes fail on modes.transit before any request', async () => {
  const mock = sseFetch([PAGE_INFO_FRAME, DONE_FRAME]);
  const client = new SpiderClient('https://x', 'k', { fetch: mock.fetch });
  const options = { ...STREAM_OPTIONS, allowedTransitModes: ['BUS'], excludedTransitModes: ['TRAM'] } as const;

  for (const stream of [
    client.routing.planStream(options),
    client.routing.planStreamNext(options, 'c'),
    client.routing.planStreamPrevious(options, 'c'),
  ]) {
    const events = await collect(stream);
    assert.equal(events.length, 1);
    const ev = events[0];
    assert.equal(ev.type, 'failure');
    if (ev.type === 'failure') {
      assert.equal(ev.error.code, 'bad_request');
      assert.equal(ev.error.field, 'modes.transit');
      assert.equal(ev.error.message, 'modes.transit is invalid');
    }
  }
  assert.equal(mock.calls.length, 0);
});

test('planStream and its continuations send preferences and transitOnly, and nothing when absent', async () => {
  const mock = sseFetch([PAGE_INFO_FRAME, DONE_FRAME]);
  const client = new SpiderClient('https://x', 'k', { fetch: mock.fetch });
  const options: PlanStreamRequestOptions = {
    ...STREAM_OPTIONS,
    maxTransfers: 0,
    wheelchairAccessible: true,
    excludedTransitModes: ['TRAM'],
    transitOnly: true,
    preferences: { walkReluctance: 2, boardCost: 600, waitReluctance: 1.5, alightSlackSeconds: 60, excludedAgencies: ['1:X'] },
  };

  await collect(client.routing.planStream(options));
  await collect(client.routing.planStreamNext(options, 'c-end'));
  await collect(client.routing.planStreamPrevious(options, 'c-start'));
  await collect(client.routing.planStream({ ...options, transitOnly: false, preferences: {} }));

  const bodies = mock.calls.map((c) => JSON.parse(c.body));
  const preferences = {
    street: { walk: { reluctance: 2, boardCost: 600 } },
    transit: {
      transfer: { maximumTransfers: 1 },
      board: { waitReluctance: 1.5 },
      alight: { slack: 'PT60S' },
      filters: [{ exclude: [{ agencies: ['1:X'] }] }],
    },
    accessibility: { wheelchair: { enabled: true } },
  };
  for (const body of bodies.slice(0, 3)) {
    assert.deepEqual(body.preferences, preferences);
    assert.deepEqual(body.modes, { transitOnly: true, transit: { exclude: ['TRAM'] } });
    assert.equal('first' in body, false);
    assert.equal('last' in body, false);
  }
  assert.deepEqual(bodies[3].preferences, { transit: { transfer: { maximumTransfers: 1 } }, accessibility: { wheelchair: { enabled: true } } });
  assert.deepEqual(bodies[3].modes, { transit: { exclude: ['TRAM'] } });
});

test('planStream and its continuations reject a preference out of range on its path before any request', async () => {
  const mock = sseFetch([PAGE_INFO_FRAME, DONE_FRAME]);
  const client = new SpiderClient('https://x', 'k', { fetch: mock.fetch });
  const options = { ...STREAM_OPTIONS, preferences: { boardSlackSeconds: 7200 } };

  for (const stream of [
    client.routing.planStream(options),
    client.routing.planStreamNext(options, 'c'),
    client.routing.planStreamPrevious(options, 'c'),
  ]) {
    const events = await collect(stream);
    assert.equal(events.length, 1);
    const ev = events[0];
    assert.equal(ev.type === 'failure' && ev.error.code, 'bad_request');
    assert.equal(ev.type === 'failure' && ev.error.field, 'preferences.transit.board.slack');
    assert.equal(ev.type === 'failure' && ev.error.message, 'preferences.transit.board.slack is out of range');
  }
  assert.equal(mock.calls.length, 0);
});

test('planStream and its continuations send modeReluctance as costs, or on the allowed list, and reject one out of range', async () => {
  const mock = sseFetch([PAGE_INFO_FRAME, DONE_FRAME]);
  const client = new SpiderClient('https://x', 'k', { fetch: mock.fetch });
  const options: PlanStreamRequestOptions = {
    ...STREAM_OPTIONS,
    excludedTransitModes: ['RAIL'],
    preferences: { modeReluctance: { TRAM: 0.5, BUS: 2 } },
  };

  await collect(client.routing.planStream(options));
  await collect(client.routing.planStreamNext(options, 'c-end'));
  await collect(client.routing.planStreamPrevious(options, 'c-start'));
  await collect(client.routing.planStream({ ...STREAM_OPTIONS, allowedTransitModes: ['TRAM'], preferences: { modeReluctance: { TRAM: 0.5, BUS: 2 } } }));
  await collect(client.routing.planStream({ ...STREAM_OPTIONS, preferences: { modeReluctance: {} } }));

  const modes = { transit: { exclude: ['RAIL'], costs: [{ mode: 'BUS', reluctance: 2 }, { mode: 'TRAM', reluctance: 0.5 }] } };
  const bodies = mock.calls.map((c) => JSON.parse(c.body));
  assert.deepEqual(bodies.map((b) => b.modes), [modes, modes, modes, { transit: { transit: [{ mode: 'TRAM', cost: { reluctance: 0.5 } }] } }, undefined]);

  const events = await collect(client.routing.planStreamNext({ ...options, preferences: { modeReluctance: { BUS: 200_000 } } }, 'c'));
  assert.equal(events.length, 1);
  const ev = events[0];
  assert.equal(ev.type === 'failure' && ev.error.field, 'modes.transit.costs.reluctance');
  assert.equal(mock.calls.length, 5);
});

test('a chunk leg carries its stops parent stations', () => {
  const stop = (parentStation: unknown) => ({ gtfsId: '1:A', wheelchairBoarding: 'POSSIBLE', platformCode: null, zoneId: null, parentStation });
  const leg = {
    mode: 'BUS',
    start: { scheduledTime: '2026-07-15T08:00:00Z', estimated: null, level: null },
    end: { scheduledTime: '2026-07-15T08:10:00Z', estimated: null, level: null },
    realtimeState: 'SCHEDULED',
    realTime: false,
    from: { name: 'A', stopPosition: 1, stop: stop({ gtfsId: '1:ST', name: 'Station' }) },
    to: { name: 'B', stopPosition: 2, stop: stop(null) },
    distance: 1000,
    duration: 600,
    interlineWithPreviousLeg: false,
    pickupType: 'SCHEDULED',
    dropoffType: 'SCHEDULED',
    legGeometry: { points: '' },
  };
  const itinerary = { start: leg.start.scheduledTime, end: leg.end.scheduledTime, duration: 600, waitingTime: 0, numberOfTransfers: 0, legs: [leg] };
  const ev = parsePlanStreamRecord('chunk', JSON.stringify({ results: [itinerary] }));
  assert.equal(ev?.type, 'result');
  if (ev?.type !== 'result') return;
  assert.deepEqual(ev.itineraries[0].legs[0].fromParentStation, { gtfsId: '1:ST', name: 'Station' });
  assert.equal(ev.itineraries[0].legs[0].toParentStation, null);
});
