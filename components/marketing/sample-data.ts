// Fictional sample used by the "Try a sample" button so visitors without a
// resume or job description handy can see a real score in seconds.
// The resume is intentionally imperfect (vague bullets, missing keywords).

export const SAMPLE_RESUME = `Alex Morgan
Frontend Developer | alex.morgan@example.com | Austin, TX | github.com/alexmorgan-dev

SUMMARY
Frontend developer with 3 years of experience building websites for small companies. Hard-working team player who learns quickly.

EXPERIENCE
Frontend Developer, BrightCart (2023 - Present)
- Worked on React projects for the team
- Helped fix bugs and improve the website
- Responsible for updating the checkout pages

Junior Web Developer, Northwind Studio (2021 - 2023)
- Built landing pages using HTML, CSS and JavaScript
- Assisted senior developers with client websites

SKILLS
JavaScript, React, HTML, CSS, Git, Figma

EDUCATION
B.S. Information Systems, University of Texas at Austin, 2021`;

export const SAMPLE_JD = `Frontend Developer (React / TypeScript)

We are looking for a Frontend Developer to build fast, accessible customer-facing web applications.

Responsibilities
- Build and maintain React and Next.js applications written in TypeScript
- Improve page performance and Core Web Vitals
- Write unit and end-to-end tests with Jest and Cypress
- Collaborate with designers and backend engineers on REST and GraphQL APIs
- Ensure interfaces meet WCAG accessibility standards

Requirements
- 3+ years of experience with React and TypeScript
- Experience with Next.js, state management and CI/CD pipelines
- Familiarity with automated testing and accessibility
- Strong communication skills and a track record of measurable impact`;

export function roleSample(role: import("@/types/role").Role) {
  return {
    title: role.title,
    resume: [
      "Alex Morgan",
      role.title + " | alex.morgan@example.com",
      "EXPERIENCE",
      role.title + " at Example Company",
      ...(role.sampleBullets ?? []).slice(0, 3).map((text) => "- " + text),
      "SKILLS",
      role.topSkills.slice(0, 3).join(", "),
    ].join("\n"),
    job: [
      role.title,
      "We are hiring a " +
        role.title +
        " with experience in " +
        role.topSkills.join(", ") +
        ".",
      role.tools?.length
        ? "Tools used by our team include " + role.tools.join(", ") + "."
        : "",
      role.softSkills?.length
        ? "We value " + role.softSkills.join(", ") + "."
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}
