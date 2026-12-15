import { QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { queryClient } from "./api/queryClient.js";
import { LandingPage } from "./pages/LandingPage.js";
import { MissionPage } from "./pages/MissionPage.js";
import { missionConfigs } from "./missions/index.js";
import { useMissionStore } from "./store/missionStore.js";

// Initialize before mounting. Slow data requests cannot reset a newer user seek.
const router = createBrowserRouter([
  { path: "/", element: <LandingPage /> },
  { path: "/index.html", element: <LandingPage /> },
  ...missionConfigs.flatMap((mission) => {
    const staged = import.meta.env.DEV && import.meta.env.MODE === "staged";
    const origin = staged
      ? "/staged/video"
      : (import.meta.env.VITE_VIDEO_ORIGIN as string | undefined);
    const config = {
      ...mission,
      ...(staged && mission.id === "15" && { mediaRoot: "/staged/A15" }),
      ...(mission.videoRoot &&
        origin && { videoRoot: `${origin.replace(/\/$/, "")}/A${mission.id}` }),
    };
    const route = {
      loader: ({ request }: { request: Request }) => {
        useMissionStore.getState().initialize(config, new URL(request.url).search);
        return null;
      },
      element: <MissionPage key={config.id} config={config} />,
    };
    // Preserve explicit index.html URLs as well as the public mission routes.
    return [
      { path: `/${config.id}/`, ...route },
      { path: `/${config.id}/index.html`, ...route },
    ];
  }),
  {
    path: "*",
    element: (
      <main>
        <h1>Mission not found</h1>
        <a href="/">Choose an Apollo mission</a>
      </main>
    ),
  },
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
