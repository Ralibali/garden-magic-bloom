import profiles from '@/data/zone-profiles.json';

export const zoneProfiles = profiles;
export type ZoneProfile = (typeof profiles)[number];
export const ZONE_PATH = '/odlingszon';
export const ZONE_HEADING = 'Vilken odlingszon har jag?';
export const ZONE_DESCRIPTION = 'Hitta din odlingszon på kartan och jämför Sveriges åtta zoner. Se exempel på orter, såtider och grödor för platsen där du odlar.';
