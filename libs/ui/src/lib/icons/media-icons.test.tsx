import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AudioIcon } from "./audio-icon";
import { ImageIcon } from "./image-icon";
import { VideoIcon } from "./video-icon";

describe("card media icons", () => {
  const icons = [
    ["image", ImageIcon],
    ["audio", AudioIcon],
    ["video", VideoIcon],
  ] as const;

  it.each(icons)("draws the %s icon on the shared 24px shell, with the label it is given", (kind, KindIcon) => {
    const { getByRole } = render(<KindIcon role="img" aria-label={kind} />);

    const svg = getByRole("img", { name: kind });
    expect([svg.getAttribute("viewBox"), svg.getAttribute("stroke"), svg.getAttribute("fill")]).toEqual([
      "0 0 24 24",
      "currentColor",
      "none",
    ]);
    expect(svg.children.length).toBeGreaterThan(0);
  });

  it("gives each kind a shape of its own", () => {
    const shapes = icons.map(([, KindIcon]) => render(<KindIcon />).container.innerHTML);

    expect(new Set(shapes).size).toBe(icons.length);
  });
});
