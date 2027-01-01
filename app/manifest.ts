import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Get Resume AI",
    short_name: "Resume AI",
    description:
      "Check your resume, compare job matches and return to saved versions.",
    start_url: "/dashboard/history",
    scope: "/",
    display: "standalone",
    background_color: "#f9fafb",
    theme_color: "#11243e",
    icons: [192, 512].map((size) => ({
      src: "/app-icon/" + size,
      sizes: size + "x" + size,
      type: "image/png",
    })),
    shortcuts: [
      { name: "New scan", url: "/dashboard" },
      { name: "Saved reports", url: "/dashboard/history" },
    ],
  };
}
