// Links to the public trust pages (static pages outside the app, 2026-12-14, James: what sites need
// to submit chowkitty.com to security and reputation services). Shown on the landing page, sign-in and More.
export const LEGAL_LINKS = [
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/security", label: "Security" },
  { href: "/contact", label: "Contact" },
];

export function LegalLinks() {
  return (
    <nav className="legal-links" aria-label="Policies">
      {LEGAL_LINKS.map((l) => (
        <a key={l.href} href={l.href}>{l.label}</a>
      ))}
    </nav>
  );
}
