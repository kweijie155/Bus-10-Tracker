// Fixed settings: the home bus, addresses and timing. No logic here.
// The home bus. want: which way it must be going (its last stop, Kent Ridge Ter).
export const HOME = { want: { dest: "16009", visit: 1 }, stop: { code: "82071", lat: 1.30726, lng: 103.89545, name: "Opp Tg Katong Girls' Sch", road: "Tg Katong Rd" }, bus: "10", home: true };
export const API = "https://arrivelah2.busrouter.sg/?id=";
export const POLL = 15000, RETRY = 8000, DUE = 60000, GRACE = 120000, STALE = 45000, SAVED_STALE = 90000, RING = 30;
export const LEAFLET = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.";
export const SG = [[1.144, 103.535], [1.494, 104.502]];   // OneMap only covers Singapore
