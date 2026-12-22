import { splitAttachmentMarks } from "@koloda/srs";
import type { AttachmentKind } from "@koloda/srs";
import { AudioIcon, ImageIcon, Table, VideoIcon } from "@koloda/ui";
import type { IconComponent } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { useLingui } from "@lingui/react";
import { Fragment, useContext } from "react";
import { AttachmentKindsContext } from "./cards-table-attachments";

const KIND_ICONS: Record<AttachmentKind, { Icon: IconComponent; label: MessageDescriptor }> = {
  image: { Icon: ImageIcon, label: msg`cards-table.content.image` },
  audio: { Icon: AudioIcon, label: msg`cards-table.content.audio` },
  video: { Icon: VideoIcon, label: msg`cards-table.content.video` },
};

type CardsTableCellContentProps = { value: string };

export function CardsTableCellContent({ value }: CardsTableCellContentProps) {
  const { _ } = useLingui();
  const kinds = useContext(AttachmentKindsContext);

  return (
    // WHY: the table has no fixed width, so text that cannot wrap would widen its column. Taking the
    // cell out of the flow keeps the column widths; the row's height comes from the action cells.
    <Table.CellContent variants={{ size: "full", class: "flex items-center" }}>
      <span className="min-w-0 truncate">
        {splitAttachmentMarks(value).map((part, i) => {
          if (typeof part === "string") return <Fragment key={i}>{part}</Fragment>;
          const { Icon, label } = KIND_ICONS[kinds.get(part.attachmentId) ?? "image"];
          return (
            <Icon key={i} className="inline size-4 align-text-bottom text-level-3" role="img" aria-label={_(label)} />
          );
        })}
      </span>
    </Table.CellContent>
  );
}
