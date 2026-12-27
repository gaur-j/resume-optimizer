// app/ats-resume/layout.tsx
//
// /ats-resume (the role directory) is a client component, so it cannot export
// metadata itself. Without this file the page inherited the HOMEPAGE's title,
// description and og:url and declared no canonical, so it looked like a copy
// of "/" to search engines. Role pages (/ats-resume/<role>) define their own
// metadata, which replaces this for them.
import type { Metadata } from "next";

// No brand suffix here: the root layout's title template adds " | Get Resume AI".
const TITLE = "ATS Resume Checker by Job Role: 259 Role Guides";
const DESCRIPTION =
  "Pick your job role to see the ATS keywords, action verbs, tools and formatting rules recruiters screen for. Then check your resume against a job description for free.";
const PATH = "/ats-resume";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: PATH,
    type: "website",
    images: [{ url: "/og-image.png", width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/og-image.png"],
  },
};

export default function AtsResumeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
