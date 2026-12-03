import { AppRow } from "../../components/AppRow";
import { APPS, REPO_URL } from "../../components/apps";
import { EyeMark } from "../../components/EyeMark";
import { GazeSpotlight } from "../../components/GazeSpotlight";

const STEPS = [
  { title: "Calibrate", text: "Follow nine dots with your eyes. It takes about twenty seconds, once per session." },
  { title: "Look", text: "The pointer follows your gaze, holds still when you stare and ignores your blinks." },
  { title: "Hold", text: "Rest your eyes on something for 0.8 seconds to choose it. No clicking needed." },
];

export default function Page() {
  return (
    <>
      <header className="material-thin fixed inset-x-0 top-0 z-30">
        <nav aria-label="Main" className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <a href="#top" className="flex items-center gap-2 text-lg font-semibold tracking-[-0.02em]">
            <EyeMark />
            GAZE
          </a>
          <ul className="flex items-center gap-1 text-[0.9375rem]">
            {APPS.map((app) => (
              <li key={app.id} className="hidden sm:block">
                <a href={`#${app.id}`} className="btn-quiet inline-flex items-center">
                  {app.name}
                </a>
              </li>
            ))}
            <li>
              <a href={REPO_URL} className="btn-quiet inline-flex items-center">
                GitHub
              </a>
            </li>
          </ul>
        </nav>
      </header>

      <main id="top">
        <section className="relative flex min-h-[92vh] items-center overflow-hidden px-6 pt-16">
          <GazeSpotlight />
          <div className="relative mx-auto w-full max-w-6xl">
            <h1 className="type-display max-w-[12ch] text-[clamp(3.5rem,9vw,6rem)]">Play with your eyes.</h1>
            <p className="mt-6 max-w-[38rem] text-xl leading-relaxed text-text-secondary sm:text-2xl">
              Three browser games you control with where you look. A webcam is all you need, and the video never leaves your device.
            </p>
            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <a href="#games" className="btn btn-primary">
                Choose a game
              </a>
              <a href="#how" className="btn btn-secondary">
                How it works
              </a>
            </div>
          </div>
        </section>

        <section id="games" aria-label="Games" className="mx-auto flex max-w-6xl scroll-mt-16 flex-col gap-28 px-6 py-24 md:gap-40">
          {APPS.map((app, i) => (
            <AppRow key={app.id} app={app} flip={i % 2 === 1} />
          ))}
        </section>

        <section id="how" className="mx-auto max-w-6xl scroll-mt-16 px-6 py-24">
          <h2 className="type-display text-5xl">How it works</h2>
          <ol className="mt-12 grid gap-10 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="relative pt-8">
                <span aria-hidden="true" className="absolute left-0 top-0 h-px w-full bg-gradient-to-r from-accent/70 to-white/[0.06]" />
                <span className="type-numeric text-sm text-accent">Step {i + 1}</span>
                <h3 className="type-title mt-2">{step.title}</h3>
                <p className="mt-3 text-[0.9375rem] leading-relaxed text-text-secondary">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto max-w-6xl px-6 pb-24">
          <div className="surface-raised rounded-[28px] p-10 md:p-14">
            <h2 className="type-display max-w-[18ch] text-4xl md:text-5xl">Your camera stays yours.</h2>
            <p className="type-body mt-5 max-w-[40rem] text-lg">
              Eye tracking runs entirely in your browser. No frames, landmarks or gaze data are uploaded or stored. No webcam? Every
              game also plays with a mouse.
            </p>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-col gap-2 px-6 pb-12 text-sm text-text-secondary sm:flex-row sm:justify-between">
        <p className="flex items-center gap-2">
          <EyeMark className="h-4 w-4" />
          GAZE. Built with Kiro.
        </p>
        <p>Gaze accuracy depends on your webcam, lighting and calibration.</p>
      </footer>
    </>
  );
}