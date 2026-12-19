// Vite also loads the mission definitions in Node when generating page metadata.
export const mediaOrigin =
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- Node has no import.meta.env
  import.meta.env?.DEV && import.meta.env.MODE === "staged"
    ? "/staged"
    : "https://media.apolloinrealtime.org";
