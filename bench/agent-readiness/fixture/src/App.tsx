import { type ComponentType, lazy, Suspense } from "react";

// Every screen is a file in src/screens/ whose default export is the screen.
// Open one with ?screen=<file name without .tsx>.
const screens = import.meta.glob<{ default: ComponentType }>("./screens/*.tsx");

function screenFromUrl() {
  const id = new URLSearchParams(window.location.search).get("screen");
  const load = id ? screens[`./screens/${id}.tsx`] : undefined;
  return load ? lazy(load) : null;
}

const Screen = screenFromUrl();

export function App() {
  if (!Screen) {
    return (
      <main className="p-6 text-text-secondary">
        No screen yet. Add one to src/screens/ and open it with ?screen=name.
      </main>
    );
  }
  return (
    <Suspense fallback={null}>
      <Screen />
    </Suspense>
  );
}
