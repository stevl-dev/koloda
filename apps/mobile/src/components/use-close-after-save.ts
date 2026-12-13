import { useEffect, useRef, useState } from "react";

// WHY: the leave guard reads isDirty from the last render, so a form that closes itself once it saves must first
// render as clean; `close` runs after that render, and `isClosing` is what the form passes to clear isDirty.
export function useCloseAfterSave(close: () => void) {
  const [isClosing, setIsClosing] = useState(false);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (isClosing) closeRef.current();
  }, [isClosing]);
  return { isClosing, closeAfterSave: () => setIsClosing(true) };
}
