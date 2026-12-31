/// <reference types="vite/client" />

import type { RajDebugGlobal } from './types/debug';

declare global {
  interface Window {
    __RAJ_DEBUG__?: RajDebugGlobal;
  }
}

export {};
