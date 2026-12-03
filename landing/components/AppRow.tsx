import Image from "next/image";
import type { GazeApp } from "./apps";
import { FlightIllustration } from "./FlightIllustration";

interface AppRowProps {
  app: GazeApp;
  /** Image on the right instead of the left. */
  flip: boolean;
}

const IMAGES: Partial<Record<GazeApp["id"], { src: string; alt: string }>> = {
  find: { src: "/apps/find.png", alt: "A crowded beach scene from FIND, full of objects to search for" },
  judge: { src: "/apps/judge.png", alt: "An airport security checkpoint from JUDGE with an unattended red bag on the conveyor" },
};

export function AppRow({ app, flip }: AppRowProps) {
  const image = IMAGES[app.id];
  return (
    <article id={app.id} className="grid scroll-mt-24 items-center gap-10 md:grid-cols-2 md:gap-16">
      <div className={`relative aspect-[16/10] overflow-hidden rounded-[28px] shadow-[0_40px_100px_-40px_rgb(0_0_0/0.9)] ring-1 ring-inset ring-white/10 ${flip ? "md:order-2" : ""}`}>
        {image ? (
          <Image src={image.src} alt={image.alt} fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" />
        ) : (
          <FlightIllustration />
        )}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-t from-background/40 to-transparent" />
      </div>
      <div className={flip ? "md:order-1" : ""}>
        <h2 className="type-display text-6xl">{app.name}</h2>
        <p className="mt-3 text-2xl font-medium tracking-[-0.02em] text-text-secondary">{app.tagline}</p>
        <p className="type-body mt-6 max-w-[34rem] text-lg">{app.description}</p>
        <p className="mt-4 max-w-[34rem] text-[0.9375rem] leading-relaxed text-text-secondary">{app.howToPlay}</p>
        {app.url ? (
          <a href={app.url} className="btn btn-primary mt-8">
            {app.cta}
            <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 10h11M11 5.5 15.5 10 11 14.5" />
            </svg>
          </a>
        ) : (
          <p className="btn btn-secondary mt-8 cursor-default opacity-70" aria-disabled="true">
            Coming soon
          </p>
        )}
      </div>
    </article>
  );
}