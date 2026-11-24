// Lets the functions project import test fixtures with Vite ?raw.
declare module "*?raw" {
  const content: string;
  export default content;
}
