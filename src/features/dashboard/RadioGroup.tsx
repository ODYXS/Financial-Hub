// Radiogroup dock: ghost pills in a glass capsule with one liquid selection pill (components/LiquidTabs.tsx). One tab stop, arrows / Home / End move and select.
// The dock fills its container with equal segments; `layout` picks the grid (see theme/dashboard.css): row (default), split (3 + 2) or wrap.
import type { ReactNode } from 'react';
import { LiquidTabs } from '../../components/LiquidTabs';

type Option<T extends string> = { value: T; label: ReactNode };

type RadioGroupProps<T extends string> = {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  describedBy?: string;
  layout?: 'row' | 'split' | 'wrap';
};

export const RadioGroup = <T extends string>({ options, ...rest }: RadioGroupProps<T>) => <LiquidTabs kind="radio" items={options} {...rest} />;
