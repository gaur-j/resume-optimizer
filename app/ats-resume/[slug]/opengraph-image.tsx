import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import roles from "@/data/ats-roles.json";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Role-specific ATS resume checker and keyword guide";

export default async function RoleImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const role = roles.find(item => item.slug === slug);
  if (!role) notFound();

  return new ImageResponse(
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between",
      width: "100%", height: "100%", background: "#11243e", color: "white", padding: 72 }}>
      <div style={{ fontSize: 38, color: "#6bdcbc" }}>Get Resume AI · Free ATS checker</div>
      <div style={{ fontSize: role.title.length > 26 ? 76 : 88, lineHeight: 1.08 }}>{role.title}</div>
      <div style={{ display: "flex", flexDirection: "column", borderTop: "2px solid #395373", paddingTop: 26 }}>
        <div style={{ fontSize: 28, color: "#a7d9ff" }}>Resume keywords to check</div>
        <div style={{ fontSize: 36, marginTop: 12 }}>{role.topSkills.slice(0, 3).join("   ·   ")}</div>
      </div>
    </div>, size
  );
}