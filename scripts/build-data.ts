import { readdir, readFile } from 'node:fs/promises';
import type { NearbyIndex } from '../src/shared/types';
import { buildAll } from './pipeline';

await buildAll(process.argv.includes('--offline') ? { offline: true } : undefined);

const output = 'public/data/';
const [stations, lines, pois, nearby, fares, timetables] = await Promise.all([
  readFile(output + 'stations.json', 'utf8').then((json) => JSON.parse(json).length as number),
  readFile(output + 'lines.json', 'utf8').then((json) => JSON.parse(json).length as number),
  readFile(output + 'pois.json', 'utf8').then((json) => JSON.parse(json).length as number),
  readFile(output + 'nearby.json', 'utf8').then((json) => JSON.parse(json) as NearbyIndex),
  readdir(output + 'fares'),
  readdir(output + 'timetable'),
]);
const nearbyStations = Object.values(nearby).filter((entries) => entries.some((entry) => !entry.outside)).length;
console.log(
  'stations=' + stations + ' lines=' + lines + ' pois=' + pois + ' nearbyStations=' + nearbyStations
  + ' fares=' + fares.length + ' timetables=' + timetables.length,
);
