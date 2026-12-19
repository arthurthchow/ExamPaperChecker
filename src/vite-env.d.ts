/// <reference types="vite/client" />

declare module '*.min.js?raw' {
  const content: string;
  export default content;
}
