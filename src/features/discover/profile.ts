// The ONE file to edit for the "who is behind this" block on the Discover page and the publisher line on the Legal page.
// Customise at build time: change the values below, then run `npm run build` (nothing is fetched at runtime).
// - Photo: replace src/assets/portrait.jpg (about 1200px wide, black and white is applied by CSS). Keep PHOTO_SIZE in step with the file.
// - More links: add one entry to `links` (kind 'linkedin' or 'email'; a new kind also needs an icon in icons.tsx).
export type ProfileLink = { kind: 'linkedin' | 'email'; label: string; href: string };

export type Profile = {
  name: string;
  role: string;
  bio: string;
  photoAlt: string;
  links: ProfileLink[];
};

export const PHOTO_SIZE = { width: 1200, height: 902 } as const;

export const PROFILE: Profile = {
  name: 'Zadig Colin',
  role: 'Creator of ODYXS',
  bio: "18-year-old business school student in Lille. I built ODYXS to make finance clearer and more accessible, combining what I'm learning in business school with my passion for tech and AI.",
  photoAlt: 'Black and white portrait of Zadig Colin, looking to the side with a hand resting on his chin',
  links: [
    { kind: 'linkedin', label: 'LinkedIn', href: 'https://www.linkedin.com/in/zadig-colin/' },
    { kind: 'email', label: 'Email', href: 'mailto:zadigcolin76@gmail.com' },
  ],
};

// The plain address of the first email link, for the Legal page.
export const contactEmail = (profile: Profile = PROFILE): string | undefined =>
  profile.links.find((l) => l.kind === 'email')?.href.replace(/^mailto:/, '');
