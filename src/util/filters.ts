// Formatting helpers that templates call as functions, e.g. `{{ friendlytime(timestamp) }}`.
// They were Vue 2 filters (`{{ timestamp | friendlytime }}`); Vue 3 dropped filters, so
// main.ts exposes these on every component instead.
import moment from 'moment';
import { friendlydate, seconds_to_duration } from './time';
import { periodReadable } from './timeperiod';

export const iso8601 = (timestamp: moment.MomentInput) => moment.parseZone(timestamp).format();

export const shortdate = (timestamp: moment.MomentInput) => moment(timestamp).format('YYYY-MM-DD');

export const shorttime = (timestamp: moment.MomentInput) => moment(timestamp).format('HH:mm');

export const friendlytime = (timestamp: moment.MomentInput) => friendlydate(timestamp as string);

export const friendlyduration = (seconds: number) => seconds_to_duration(seconds);

export const friendlyperiod = (timeperiod: Parameters<typeof periodReadable>[0]) =>
  periodReadable(timeperiod);
