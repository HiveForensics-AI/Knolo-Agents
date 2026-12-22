# Build your Knolo

A walk through your real Knolo for its owners, opened from Show me around: Global's things (a model provider, This
device, Session defaults, coding tools, AGENTS.md files, skills), a session and its agent, what the agent makes in it
(with its Share), and your Knolo on your phone. Your Knolo is drawn as a box (Global, the session inside it), and each step's
card says what the step is about: a thing is shown big, then moves into its place in the box, its settings coming in.
Every step acts on the real Knolo. One track, **coding** (hands-on, all 12 steps, the session embedded in the card from
its first question on), opened from Home's tile and from Show me around under a new session's composer, straight in. The track has its own session, made in Global when the tour reaches
it, and its progress is kept per owner on the server, so the tour picks up where it was left on any device.

## How it plugs into Home

It builds on Home and Home names none of it: it draws Home's look through Home's component tokens
(`@knolo/roam/v1/web/home`: the squares, the hero and building logo, the provider choice, Global's things through
`GlobalThingsOf` and the mark's flight through `MarkFlight`), which time their own motion, its own fades on Knolo UI's
motion tokens (`motion.ts`), and adds to Home through `HomeParts`: Show me around as the tile beside Coding (a `tile`
part, the owner's only, opening the coding track where the owner left off, at once: lit from the start, it needs no
model provider, the track's first step adding one). Its own page contract (`@knolo/roam/v1/web/onboarding`) is the
`ShowAround` chip; its contract (`@knolo/roam/v1/onboarding`) the app, the tracks and steps, the owner's
progress (`Onboarding`) and its messages.

## License

Apache-2.0. See the repository [LICENSE](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/LICENSE).
