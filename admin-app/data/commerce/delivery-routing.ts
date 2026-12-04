import 'server-only';

type Point = { latitude: number; longitude: number };
type Gateway = Point & { name: string };
const radians = (degrees: number) => degrees * Math.PI / 180;

function estimatedKm(origin: Point, destination: Point) {
  const latitude = radians(destination.latitude - origin.latitude);
  const longitude = radians(destination.longitude - origin.longitude);
  const chord = Math.sin(latitude / 2) ** 2 + Math.cos(radians(origin.latitude)) *
    Math.cos(radians(destination.latitude)) * Math.sin(longitude / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, chord))) * 1.4;
}

export async function nearestDeliveryGateway(gateways: Gateway[], destination: Point) {
  const routes = await Promise.all(gateways.map(async (gateway) => {
    const coordinates = `${gateway.longitude},${gateway.latitude};${destination.longitude},${destination.latitude}`;
    const url = new URL(
      '/route/v1/driving/' + coordinates,
      process.env.DELIVERY_OSRM_URL || 'https://router.project-osrm.org',
    );
    url.searchParams.set('exclude', 'motorway');
    url.searchParams.set('overview', 'false');
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(4500), cache: 'no-store' });
      if (response.ok || response.status === 400) {
        const body = await response.json();
        const meters = body.routes?.[0]?.distance;
        if (body.code === 'Ok' && typeof meters === 'number' && Number.isFinite(meters) && meters >= 0) {
          return { gateway, distanceKm: meters / 1000, estimated: false };
        }
        if (body.code === 'NoRoute' || body.code === 'NoSegment') return null;
      }
    } catch {
      // A routing outage can still produce an explicitly labeled estimate.
    }
    return { gateway, distanceKm: estimatedKm(gateway, destination), estimated: true };
  }));
  const available = routes.filter((route) => route !== null);
  if (!available.length) return null;
  const routed = available.filter((route) => !route.estimated);
  return (routed.length ? routed : available).sort((a, b) => a.distanceKm - b.distanceKm)[0];
}
