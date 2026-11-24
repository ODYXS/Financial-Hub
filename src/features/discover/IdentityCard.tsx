// "Who is behind ODYXS": portrait (always visible, black and white by CSS), name, role, bio and the link pills. All text comes
// from profile.ts. External links open in a new tab with noopener; mailto links do not.
import portrait from '../../assets/portrait.jpg';
import { Pill } from '../../components/Pill';
import { Icon } from './icons';
import { PHOTO_SIZE, PROFILE } from './profile';
import type { ProfileLink } from './profile';

const accessibleName = (link: ProfileLink, name: string) =>
  link.kind === 'linkedin' ? `LinkedIn profile of ${name}, opens in a new tab` : `Email ${name}`;

export const IdentityCard = () => {
  const { name, role, bio, photoAlt, links } = PROFILE;
  return (
    <section className="glass-card lg dc-who" aria-labelledby="dc-who-title">
      <img className="dc-photo" src={portrait} width={PHOTO_SIZE.width} height={PHOTO_SIZE.height} alt={photoAlt} decoding="async" loading="lazy" />
      <div className="dc-who-text">
        <p className="eyebrow">
          <i aria-hidden="true" />
          <span>Behind ODYXS</span>
        </p>
        <h2 id="dc-who-title" className="dc-name">{name}</h2>
        <p className="dc-role">{role}</p>
        <p className="dc-bio">{bio}</p>
        <ul className="dc-links">
          {links.map((link) => {
            const external = link.href.startsWith('https:');
            return (
              <li key={link.kind + link.href}>
                <Pill href={link.href} aria-label={accessibleName(link, name)} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                  <Icon name={link.kind} />
                  {link.label}
                </Pill>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
};
