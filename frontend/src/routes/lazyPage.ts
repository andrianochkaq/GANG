import { Suspense, createElement, lazy } from 'react';
import type { ComponentType, ReactElement } from 'react';

import TheRouteFallback from './TheRouteFallback';

// A screen in its own chunk: downloaded when its route opens, with skeleton
// blocks in its place until then. The sign-in screens and the app shell stay
// in the main bundle; every screen inside the shell goes through here.
export function lazyPage(loadPage: () => Promise<{ default: ComponentType }>): ReactElement {
  return createElement(
    Suspense,
    { fallback: createElement(TheRouteFallback) },
    createElement(lazy(loadPage)),
  );
}
