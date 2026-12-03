export interface GazeApp {
  id: "flight" | "find" | "judge";
  name: string;
  tagline: string;
  description: string;
  howToPlay: string;
  url: string;
  cta: string;
}

/** Public URLs come from env so each deploy can point at its own sites. Defaults are the Netlify site names. */
export const APPS: GazeApp[] = [
  {
    id: "flight",
    name: "Flight",
    tagline: "Explore the real world.",
    description: "Fly a paper airplane over real terrain from satellite imagery, through checkpoints, steering only with where you look.",
    howToPlay: "Look left or right to turn, up to climb, down to descend. Blink and the plane holds its course.",
    url: process.env.NEXT_PUBLIC_FLIGHT_URL || "https://gaze-flight.netlify.app",
    cta: "Fly now",
  },
  {
    id: "find",
    name: "Find",
    tagline: "Discover what is hidden.",
    description: "A busy scene, a list of things to spot, and a clock. Rest your eyes on an object for a moment to pick it.",
    howToPlay: "Look at an object for 0.8 seconds to select it. Wrong picks cost nothing but time.",
    url: process.env.NEXT_PUBLIC_FIND_URL || "https://gaze-find.netlify.app",
    cta: "Start searching",
  },
  {
    id: "judge",
    name: "Judge",
    tagline: "Spot the danger.",
    description: "Scan an airport, a city crossing or a warehouse for hazards. Nobody tells you what to look for.",
    howToPlay: "Hold your gaze on a danger while the ring fills. Each one explains why it matters.",
    url: process.env.NEXT_PUBLIC_JUDGE_URL || "https://gaze-judge.netlify.app",
    cta: "Start judging",
  },
];

export const REPO_URL = "https://github.com/AlphaTheGoat27/what-s-the-verdict";