// Template (not layout): Next.js remounts this on every navigation, so the
// fade replays between routes. A layout would persist and never replay.
//
// Opacity only, from a keyframe of our own. A slide is a transform, and
// tw-animate's `animate-in` sets a transform and a filter even for a plain
// fade; either makes this element the box every `position: fixed` child is
// placed in for as long as it runs. The chat launcher and the review bar sat
// at the foot of the document, not of the window, and jumped when it ended.
export default function Template({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="motion-safe:animate-route-fade">{children}</div>
  );
}
