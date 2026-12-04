/// <reference types="react" />
/// <reference types="react-dom/client" />

declare global {
  namespace JSX {
    interface IntrinsicElements {
      [elemName: string]: any;
    }
  }
}

export {};