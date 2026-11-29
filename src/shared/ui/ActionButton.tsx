import type { ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";

export function ActionButton({
  label,
  onClick,
  icon,
  disabled = false,
  size = "md",
}: {
  label: string;
  onClick: () => void;
  icon?: ReactNode;
  disabled?: boolean;
  size?: "sm" | "md" | "lg";
}) {
  return <Button label={label} variant="primary" size={size} icon={icon} isDisabled={disabled} onClick={onClick} />;
}

export function QuietButton({
  label,
  onClick,
  icon,
}: {
  label: string;
  onClick: () => void;
  icon?: ReactNode;
}) {
  return <Button label={label} variant="secondary" size="md" icon={icon} onClick={onClick} />;
}
