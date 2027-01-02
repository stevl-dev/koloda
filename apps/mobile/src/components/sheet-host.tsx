import type { ReactNode } from "react";

export type SheetHostProps = {
  children: ReactNode;
};

/** Where Android draws its sheets and questions; iPhone uses the system's own. */
export function SheetHost({ children }: SheetHostProps) {
  return children;
}
