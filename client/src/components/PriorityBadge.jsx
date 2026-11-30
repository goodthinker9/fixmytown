// AI-assigned priority pill. Icon + text so the meaning never depends on
// colour alone; colours live in priority.css under the .pb- prefix.
import { ArrowUp, Minus, ArrowDown } from 'lucide-react';
import '../priority.css';

const PRIORITY_META = {
  high:   { label: 'High priority',   Icon: ArrowUp },
  medium: { label: 'Medium priority', Icon: Minus },
  low:    { label: 'Low priority',    Icon: ArrowDown },
};

export default function PriorityBadge({ priority }) {
  const meta = PRIORITY_META[priority];
  if (!meta) return null;
  const { label, Icon } = meta;
  return (
    <span className={`pb-badge pb-badge--${priority}`} title={label}>
      <Icon size={11} aria-hidden="true" strokeWidth={2.5} />
      {label}
    </span>
  );
}
