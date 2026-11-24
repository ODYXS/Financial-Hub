// Pure helper of the liquid selection indicator (components/LiquidTabs.tsx): the roving-key target.

// index a tab / radio key lands on (arrows wrap, Home / End jump), or -1 when the key is not ours
export const stepIndex = (key: string, at: number, n: number) =>
  key === 'ArrowRight' || key === 'ArrowDown' ? (at + 1) % n
  : key === 'ArrowLeft' || key === 'ArrowUp' ? (at - 1 + n) % n
  : key === 'Home' ? 0
  : key === 'End' ? n - 1
  : -1;
