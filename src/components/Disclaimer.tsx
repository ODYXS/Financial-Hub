// The "informational only" strip in the footer, high contrast on purpose. `text` swaps the wording.
import { Link } from 'react-router-dom';

export const Disclaimer = ({ text = 'Informational only. Not financial advice.' }: { text?: string }) => (
  <p className="glass-card lg foot-card disclaimer">
    <span>{text}</span>
    <Link to="/legal" viewTransition>Legal notice</Link>
  </p>
);
