// Pure dispatch assignment rules shared between the UI and smoke tests.
export function nextOpenDoor(trailers, reefer, reserveReefer = true) {
  const used = new Set(trailers.filter((t) => t.status === 'docked').map((t) => t.location));
  const pool = reefer ? ['Door 15', 'Door 16', 'Door 14', 'Door 13'] : ['Door 11', 'Door 13', 'Door 14', 'Door 18'];
  const allowed = reserveReefer && !reefer ? pool.filter((d) => d !== 'Door 15' && d !== 'Door 16') : pool;
  return allowed.find((d) => !used.has(d)) || 'Row B-06';
}

export function assignTrailer(trailer, dest) {
  trailer.location = dest;
  trailer.status = dest.startsWith('Door ') ? 'docked' : 'inbound';
}
