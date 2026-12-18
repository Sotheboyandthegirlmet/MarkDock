"use client";

import { arrange } from "./themes/HostLayout";
import type { Layout } from "./themes/layouts";
import { useId, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  rectSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { contextMenuProps } from "./ContextMenu";

type Item = { id: number; name: string };
export function SortableCard({
  item,
  children,
  renderCard,
  onMenu,
}: {
  item: Item;
  children?: React.ReactNode;
  renderCard?: (grip: (className: string, content: React.ReactNode) => React.ReactNode) => React.ReactNode;
  onMenu: React.MouseEventHandler;
}) {
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id });
  function grip(className = "", content: React.ReactNode = null) {
    return (
      <button
        className={("icon grip " + className).trim()}
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={"拖动排序 " + item.name}
        title="拖动排序"
      >
        {content ?? <GripVertical size={15} />}
      </button>
    );
  }
  return (
    <article
      ref={setNodeRef}
      className={isDragging ? "dragging" : ""}
      {...contextMenuProps(onMenu)}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      {renderCard ? renderCard(grip) : <>{children}{grip()}</>}
    </article>
  );
}
function Row({ item }: { item: Item }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  });
  return (
    <button
      type="button"
      className="sortRow"
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 1 : 0 }}
    >
      <GripVertical size={16} />
      {item.name}
    </button>
  );
}
export function SortArea({
  ids,
  move,
  children,
}: {
  ids: number[];
  move: (ids: number[]) => void;
  children: React.ReactNode;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const id = useId();
  return (
    <DndContext
      id={id}
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id)
          move(arrayMove(ids, ids.indexOf(Number(active.id)), ids.indexOf(Number(over.id))));
      }}
    >
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}
export default function SortList({ items, layout, fields }: { items: Item[]; layout?: Layout; fields: Record<string, React.ReactNode> }) {
  const [ids, setIds] = useState(items.map((item) => item.id));
  const byId = new Map(items.map((item) => [item.id, item]));
  return (
    <>
      <input type="hidden" name="order" value={JSON.stringify(ids)} />
      {arrange(layout, {
        header: fields.header,
        help: <p>拖动调整顺序，或用空格键选中后按方向键移动。</p>,
        items: (
          <SortArea ids={ids} move={setIds}>
            <div className="sortRows">
              {ids.map((id) => (
                <Row key={id} item={byId.get(id)!} />
              ))}
            </div>
          </SortArea>
        ),
        actions: fields.actions,
      })}
    </>
  );
}
