import type { FlightRoute } from "../types";
import alpinePass from "./alpine-pass.json";
import coastalDescent from "./coastal-descent.json";

export const ROUTES: FlightRoute[] = [alpinePass as FlightRoute, coastalDescent as FlightRoute];

export const DEFAULT_ROUTE_ID = "alpine-pass";

export function getRoute(id: string): FlightRoute {
  return ROUTES.find((r) => r.id === id) ?? ROUTES[0] as FlightRoute;
}
