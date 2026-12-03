export interface GazeApp {
  id: "flight" | "find" | "judge";
  name: string;
  tagline: string;
  description: string;
  howToPlay: string;
  /** Where the Play button goes, or null when no deployed URL is configured yet. */
  url: string | null;
  cta: string;
}

const isDev = process.env.NODE_ENV === "development";

/**
 * Public URLs come from env so each deploy points at its own sites. In development the apps run locally
 * (pnpm dev:all): FLIGHT on 3001, FIND on 3002, JUDGE on 3003. In production a missing URL shows "Coming soon"
 * instead of a broken link.
 */
function appUrl(value: string | undefined, localPort: number): string | null {
  if (value) return value;
  return isDev ? `http://localhost:${localPort}` : null;
}

export const APPS: GazeApp[] = [
  {
    id: "flight",
    name: "Flight",
    tagline: "Explore the real world.",
    description: "Fly a paper airplane over real terrain from satellite imagery, through checkpoints, steering only with where you look.",
    howToPlay: "Look left or right to turn, up to climb, down to descend. Blink and the plane holds its course.",
    url: appUrl(process.env.NEXT_PUBLIC_FLIGHT_URL, 3001),
    cta: "Fly now",
  },
  {
    id: "find",
    name: "Find",
    tagline: "Discover what is hidden.",
    description: "A busy scene, a list of things to spot, and a clock. Rest your eyes on an object for a moment to pick it.",
    howToPlay: "Look at an object for 0.8 seconds to select it. Wrong picks cost nothing but time.",
    url: appUrl(process.env.NEXT_PUBLIC_FIND_URL, 3002),
    cta: "Start searching",
  },
  {
    id: "judge",
    name: "Judge",
    tagline: "Spot the danger.",
    description: "Scan an airport, a city crossing or a warehouse for hazards. Nobody tells you what to look for.",
    howToPlay: "Hold your gaze on a danger while the ring fills. Each one explains why it matters.",
    url: appUrl(process.env.NEXT_PUBLIC_JUDGE_URL, 3003),
    cta: "Start judging",
  },
];

export const REPO_URL = "https://github.com/AlphaTheGoat27/what-s-the-verdict";