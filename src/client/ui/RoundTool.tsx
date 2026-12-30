import { Icon } from './Icon.tsx';
import type { IconName } from './icon-paths.ts';
import './round-tool.css';

interface RoundToolProps {
  icon: IconName;
  /** What it does, for whoever can't see the icon or points at it. */
  label: string;
  href?: string;
  onClick?: () => void;
}

/** A small thing to do that an icon says well enough, such as calling somebody. */
export function RoundTool({ icon, label, href, onClick }: RoundToolProps) {
  const looks = { className: 'round-tool', 'aria-label': label, title: label };
  const drawing = <Icon name={icon} size={20} />;
  return href ? (
    <a href={href} {...looks}>
      {drawing}
    </a>
  ) : (
    <button type="button" onClick={onClick} {...looks}>
      {drawing}
    </button>
  );
}
