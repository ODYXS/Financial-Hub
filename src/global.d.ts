// Types for the globals the kit scripts (public/kit/design.js, flute.js) put on window.
type FluteOptions = {
  accent?: string;
  around?: Element;
  clear?: number | ((width: number) => number);
  reed?: number;
  strength?: number;
  animate?: boolean;
};

declare global {
  interface Window {
    mountFlute: (opts?: FluteOptions) => { redraw: () => void; destroy: () => void };
    mountMood: (host: Element) => HTMLElement; // builds and wires a Night / Day switch into host
    setMood: (mood: 'night' | 'day') => void;
  }
}

export {};
