// "/legal" (public): a plain-language notice in one content glass card, with an in-page contents list. Wording is facts about this code base;
// contents links are plain hash Links (no page transition): app/useHashScroll.ts glides to the section. The data sources live in legalContent.ts, the publisher name and email in discover/profile.ts. Styles: theme/legal.css.
import { Link } from 'react-router-dom';
import { GlassCard } from '../../components/GlassCard';
import '../../theme/legal.css';
import { openConsentPreferences } from '../cookies/consentStore';
import { contactEmail, PROFILE } from '../discover/profile';
import { formatDate, LAST_UPDATED, SOURCES, STORAGE_ITEMS } from './legalContent';

const CONTENTS = [
  ['informational', 'Informational only'],
  ['liability', 'No liability'],
  ['data', 'Data sources and accuracy'],
  ['infrastructure', 'Infrastructure'],
  ['accounts', 'Accounts and your data'],
  ['cookies', 'Cookies and local storage'],
  ['publisher', 'Publisher and contact'],
] as const;

export const LegalPage = () => {
  const email = contactEmail();
  const mail = email && <a href={`mailto:${email}`}>{email}</a>;
  return (
    <div className="lgl">
      <GlassCard
        eyebrow="Legal"
        display={<><b>Legal</b> <span className="lite">notice</span></>}
        lede={<>Last updated <time dateTime={LAST_UPDATED}>{formatDate(LAST_UPDATED)}</time>. This page is a plain-language notice, not legal advice, and has not been reviewed by a lawyer.</>}
      />

      <article className="glass-card lg lgl-card">
        <nav className="lgl-toc" aria-labelledby="lgl-toc-title">
          <h2 id="lgl-toc-title">Contents</h2>
          <ol>
            {CONTENTS.map(([id, title]) => <li key={id}><Link to={`#${id}`}>{title}</Link></li>)}
          </ol>
        </nav>

        <section id="informational" aria-labelledby="informational-h">
          <h2 id="informational-h">1. Informational only</h2>
          <p>
            Market data, projections, news summaries and asset insights on ODYXS are for information and education. They are not financial,
            investment, legal or tax advice, and nothing here is an offer or a recommendation to buy or sell anything.
          </p>
          <p>
            The recommendations on the dashboard come from a fixed, rule-based screen of a set list of assets. They are not personal advice and do not take
            your situation, goals or risk tolerance into account.
          </p>
        </section>

        <section id="liability" aria-labelledby="liability-h">
          <h2 id="liability-h">2. No liability</h2>
          <p>
            The creator and operator of ODYXS assume no responsibility or liability for trading decisions, financial losses or damages that result
            from using the platform. You use it at your own risk and decide for yourself.
          </p>
        </section>

        <section id="data" aria-labelledby="data-h">
          <h2 id="data-h">3. Data sources and accuracy</h2>
          <p>ODYXS gets its data from the outside services below. Their status is stated as honestly as we know it.</p>
          <ul className="lgl-sources">
            {SOURCES.map(({ name, use, status }) => (
              <li key={name}>
                <b>{name}</b>
                <span>{use}</span>
                <span className="lgl-status">{status}</span>
              </li>
            ))}
          </ul>
          <p>
            Newsletter headlines, short summaries and links come from the publishers’ public RSS feeds. They belong to those publishers, and every
            card links back to the original page.
          </p>
          <p>
            The Grok section at the top of the newsletter holds summaries written with Grok, an AI, that the site owner pastes in and posts by hand.
            They are AI-generated, may contain errors, and are not financial advice. Anyone can read them; only the site owner can post or delete one.
          </p>
          <p>
            Data can be delayed, incomplete or wrong, and a source can fail or change without notice. Check the figures at the source before you act on them.
          </p>
          <p>
            Ask AI answers are written by an AI model (Google Gemini, or Groq as a fallback). They are general information, not advice, and they can be
            wrong or out of date. Your question, and up to eight headlines from the digest, are sent to that provider to produce the answer. Ask AI
            stores no questions and no answers. Do not enter personal or sensitive information, such as your name, account numbers or details of your
            own finances. The free tiers of these services may allow the provider to use submitted content, for example to improve their models:
            check the terms of Google and Groq before you ask.
          </p>
          <p>
            The daily AI check in the dashboard’s Risk check works the same way, once per account per day, and only when you press its button. It sends
            your risk figures (the score, the six factors, and up to eight tickers with their weight in percent, never amounts, quantities, prices, dates
            or account details) and the optional note you typed. Its answer is general information, not advice, and is stored in your account for that day.
          </p>
        </section>

        <section id="infrastructure" aria-labelledby="infrastructure-h">
          <h2 id="infrastructure-h">4. Infrastructure</h2>
          <p>
            ODYXS is hosted on Cloudflare (Workers). Sign-in and saved data are handled by Supabase, with Google sign-in. Each account can
            only read and write its own rows. The one exception is the Grok briefs table, which anyone can read and only the site owner can write.
          </p>
        </section>

        <section id="accounts" aria-labelledby="accounts-h">
          <h2 id="accounts-h">5. Accounts and your data</h2>
          <p>
            Signing in is optional. The public pages, including the savings calculator and the newsletter, work without an account. When you sign in, we store:
          </p>
          <ul>
            <li>your email address, as provided by your Google account;</li>
            <li>your display currency preference;</li>
            <li>your portfolio positions (ticker, quantity, buy price and date);</li>
            <li>your watchlist;</li>
            <li>if you use the daily AI check, its answer for that day, with the date, the time and which AI wrote it.</li>
          </ul>
          <p>
            Your browser also keeps a few small items in its local storage. Section 6 lists them and says which ones need your consent.
          </p>
          <p>
            The code does not sell or share this data, and has no analytics, advertising or tracking scripts. Two things to know: the page loads the Geist
            font from Google Fonts, so Google sees a normal font request from your browser, and our servers use your IP address briefly in memory to limit
            how often the data endpoints, Ask AI and the daily AI check are called (for the daily check, your account id too). When prices load, only ticker symbols and currency codes are passed on to the data sources above, not your name or email.
          </p>
          <p>
            Only you can read a stored AI check answer: row level security limits it to your own account, and nobody can edit it. Answers older than
            30 days may be purged, and deleting your account deletes them all.
          </p>
          <p>To have your account and saved data deleted, email {mail ?? 'the address in section 7'} and say which sign-in email to remove.</p>
        </section>

        <section id="cookies" aria-labelledby="cookies-h">
          <h2 id="cookies-h">6. Cookies and local storage</h2>
          <p>
            ODYXS sets no cookies of its own. It keeps a few small items in your browser&rsquo;s local storage. No analytics, advertising or
            tracking cookies are used.
          </p>
          <p>Strictly necessary, always on:</p>
          <ul>
            {STORAGE_ITEMS.filter((i) => i.group === 'necessary').map((i) => <li key={i.name}><b>{i.name}</b>: {i.why};</li>)}
          </ul>
          <p>Preferences, only if you allow them:</p>
          <ul>
            {STORAGE_ITEMS.filter((i) => i.group === 'preferences').map((i) => <li key={i.name}><b>{i.name}</b>: {i.why}.</li>)}
          </ul>
          <p>
            You can change your choice at any time with{' '}
            <button type="button" className="lgl-link" onClick={openConsentPreferences}>Cookie preferences</button>
            {' '}(also in the footer), or clear the items in your browser settings.
          </p>
        </section>

        <section id="publisher" aria-labelledby="publisher-h">
          <h2 id="publisher-h">7. Publisher and contact</h2>
          <p>
            ODYXS is published by {PROFILE.name}. Contact: {mail}.
          </p>
        </section>
      </article>
    </div>
  );
};
