import type { ComponentProps } from "react";

// Vinext's Link needs the app's build and router. Stories only need the anchor.
export default function Link(props: ComponentProps<"a">) {
  return <a {...props} />;
}
