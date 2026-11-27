// Distance and nearest-public-landmark helpers. No reverse geocoding to street addresses.

export const EARTH_M = 6371000;

export function haversineMeters(aLat, aLon, bLat, bLon) {
  const r = Math.PI / 180;
  const dLat = (bLat - aLat) * r;
  const dLon = (bLon - aLon) * r;
  const lat1 = aLat * r;
  const lat2 = bLat * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistance(meters) {
  if (!Number.isFinite(meters) || meters < 0) return '';
  if (meters < 0.5) return 'less than a meter';
  if (meters < 10) return `${Math.round(meters)} meters`;
  if (meters < 300) return `${Math.round(meters / 5) * 5} meters`;
  if (meters < 1609.34 / 2) {
    const rounded = Math.round(meters / 10) * 10;
    return `${rounded} meters`;
  }
  const miles = meters / 1609.34;
  if (miles < 10) return `${miles.toFixed(1)} miles`;
  return `${Math.round(miles)} miles`;
}

/** Language a non-expert can use: how identifying is this pin? */
export function pinpointLanguage(hErrorMeters) {
  const err = Number.isFinite(hErrorMeters) ? hErrorMeters : 10;
  if (err <= 25) {
    return {
      level: 'building',
      label: 'Precise enough to identify a building',
      detail: 'A typical phone GPS pin is accurate to about 5 to 15 meters — enough for someone to recognize a home, school, or workplace.',
    };
  }
  if (err <= 150) {
    return {
      level: 'block',
      label: 'Precise enough to identify a city block',
      detail: 'The stored accuracy is coarser than a doorway, but still tight enough to narrow the scene to a short stretch of street.',
    };
  }
  return {
    level: 'neighborhood',
    label: 'Accurate to a neighborhood, not a doorway',
    detail: 'The coordinate is too coarse to pin a single building, but it still reveals the general area where the photo was taken.',
  };
}

export function nearestLandmark(lat, lon, landmarks, maxResults = 3) {
  if (!Array.isArray(landmarks) || !Number.isFinite(lat) || !Number.isFinite(lon)) return [];
  const scored = [];
  for (const place of landmarks) {
    if (!Number.isFinite(place.lat) || !Number.isFinite(place.lon)) continue;
    const meters = haversineMeters(lat, lon, place.lat, place.lon);
    scored.push({ ...place, meters });
  }
  scored.sort((a, b) => a.meters - b.meters);
  return scored.slice(0, maxResults);
}

export function describeNearest(nearest) {
  if (!nearest) return '';
  const dist = formatDistance(nearest.meters);
  const area = nearest.area ? ` in ${nearest.area}` : '';
  const kind = nearest.kind || 'public landmark';
  const nameHasKind = nearest.name && kind && nearest.name.toLowerCase().includes(String(kind).toLowerCase());
  const named = `${nearest.name}${area}`;
  const kindBit = nameHasKind ? '' : `, a ${kind}`;
  if (nearest.meters <= 80) return `Right by ${named}${kindBit}.`;
  if (nearest.meters <= 400) return `About ${dist} from ${named}${kindBit}.`;
  const kindParen = nameHasKind ? '' : ` (${kind})`;
  return `The nearest public landmark we know is ${named}${kindParen}, about ${dist} away.`;
}

/** Rough bounding box for the five boroughs, used only to pick a map style. */
export function isInNewYorkCity(lat, lon) {
  return lat >= 40.49 && lat <= 40.92 && lon >= -74.26 && lon <= -73.70;
}

export function isInUnitedStatesBox(lat, lon) {
  return lat >= 24.4 && lat <= 49.5 && lon >= -124.8 && lon <= -66.8;
}

export function formatLatLonPlain(lat, lon) {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(6)} ${ns}, ${Math.abs(lon).toFixed(6)} ${ew}`;
}
