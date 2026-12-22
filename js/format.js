// Turning numbers into words and clock times, always in Singapore time. Pure.
import { DUE } from "./config.js";

const clockFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Singapore" });
export const clock = ms => clockFmt.format(new Date(ms));
export const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), r = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(r).padStart(2, "0"); };
export const ago = ms => ms < 60000 ? Math.max(0, Math.round(ms / 1000)) + " s ago" : Math.round(ms / 60000) + " min ago";
// Nearby: the 15 closest stops to you, or stops whose number, name or road matches the search.
export const dist = m => m < 1000 ? Math.round(m / 10) * 10 + " m" : (m / 1000).toFixed(1) + " km";
export const byNo = (a, b) => a.localeCompare(b, undefined, { numeric: true });
export const away = n => n === 1 ? "1 stop away" : n + " stops away";
export function countdown(b, now) { return !b ? "-" : b.at - now <= DUE ? "Now" : mmss(b.at - now); }
export const mins = (b, now) => !b ? "-" : b.at - now <= DUE ? "Now" : Math.floor((b.at - now) / 60000) + "";
export const spoken = (b, now) => { const s = Math.max(0, Math.ceil((b.at - now) / 1000)), m = Math.floor(s / 60); return b.at - now <= DUE ? "arriving now" : "in " + (m >= 60 ? Math.floor(m / 60) + " hour " + (m % 60) + " minutes" : m + " minutes " + (s % 60) + " seconds"); };
