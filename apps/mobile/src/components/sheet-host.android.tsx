import { SheetRoot } from "../parts/sheet-root";
import type { SheetHostProps } from "./sheet-host";

export function SheetHost({ children }: SheetHostProps) {
  return <SheetRoot>{children}</SheetRoot>;
}
