// The app's own lists, copies from data.busrouter.sg: every stop, every bus's stops in order, first and last buses, and road shapes.
// Each loads the first time it is needed; one that fails can be asked for again.
export function createData(getFile) {
  const data = { stops: null, svc: null, svcFailed: false, svcLower: {}, firstlast: null, shapes: null };
  const lazy = (name, keep) => { let p = null; return () => p ||= getFile(name + ".json").then(keep).catch(e => { p = null; throw e; }); };
  data.loadStops = lazy("stops", d => {
    const list = Object.entries(d).map(([code, v]) => ({ code, lng: v[0], lat: v[1], name: v[2], road: v[3], key: (code + " " + v[2] + " " + v[3]).toLowerCase() }));
    list.byCode = Object.fromEntries(list.map(s => [s.code, s]));
    return data.stops = list;
  });
  data.loadServices = lazy("services", d => { data.svcLower = Object.fromEntries(Object.keys(d).map(k => [k.toLowerCase(), k])); return data.svc = d; });
  data.loadFirstLast = lazy("firstlast", d => data.firstlast = d);
  data.loadShapes = lazy("routes", d => data.shapes = d);
  let asked = false;
  // Everything the ring and stop views use, once; `then` runs when it's in. again: something failed, so the next call asks for it anew.
  data.loadAll = then => {
    if (asked) return;
    asked = true;
    Promise.allSettled([data.loadStops(), data.loadServices(), data.loadFirstLast()]).then(() => { data.svcFailed = !data.svc; then(); });
  };
  data.again = () => { if (!data.stops || !data.svc || !data.firstlast) asked = false; };
  return data;
}
