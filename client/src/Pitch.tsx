import { useRef, useState, type PointerEvent } from "react";
import { formationOrDefault, POS_LABEL, POS_SHORT, positionPenalty } from "../../shared/formations";
import { legendById } from "../../shared/legends";
import type { Kit } from "./kits";

interface Drag {
  index: number;
  x: number;
  y: number;
  moved: boolean;
  pointerId: number;
}

interface PitchProps {
  formationId: string;
  slots: (string | null)[];
  kit: Kit;
  interactive?: boolean;
  selected?: number | null;
  showPeak?: boolean;
  onSelect?: (index: number) => void;
  onSwap?: (from: number, to: number) => void;
}

export function Pitch({ formationId, slots, kit, interactive, selected, showPeak, onSelect, onSwap }: PitchProps) {
  const formation = formationOrDefault(formationId);
  const dragRef = useRef<Drag | null>(null);
  const [ghost, setGhost] = useState<{ name: string; x: number; y: number } | null>(null);

  function pointerDown(event: PointerEvent<HTMLButtonElement>, index: number) {
    if (!interactive) {
      onSelect?.(index);
      return;
    }
    if (!slots[index]) {
      onSelect?.(index);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { index, x: event.clientX, y: event.clientY, moved: false, pointerId: event.pointerId };
  }

  function pointerMove(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 8) drag.moved = true;
    const legend = legendById.get(slots[drag.index] ?? "");
    if (drag.moved && legend) setGhost({ name: legend.short, x: event.clientX, y: event.clientY });
  }

  function pointerUp(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    dragRef.current = null;
    setGhost(null);
    if (!drag.moved) {
      onSelect?.(drag.index);
      return;
    }
    const under = document.elementFromPoint(event.clientX, event.clientY);
    const target = under?.closest<HTMLElement>("[data-slot]");
    const to = target ? Number(target.dataset.slot) : -1;
    if (to >= 0 && to !== drag.index) onSwap?.(drag.index, to);
  }

  return (
    <div className={interactive ? "pitch live" : "pitch"} aria-label="Campo com ataque para cima">
      <div className="grass" />
      <div className="lines" aria-hidden="true">
        <span className="halfway" />
        <span className="circle" />
        <span className="box top" />
        <span className="box bot" />
        <span className="six top" />
        <span className="six bot" />
        <span className="goal top" />
        <span className="goal bot" />
      </div>
      {formation.slots.map((slot, index) => {
        const legend = legendById.get(slots[index] ?? "");
        const penalty = legend ? positionPenalty(legend.positions, slot.pos) : 0;
        const dragging = ghost && dragRef.current?.index === index;
        return (
          <button
            key={`${slot.pos}-${index}`}
            type="button"
            data-slot={index}
            className={["shirt-slot", legend ? "filled" : "empty", selected === index ? "is-selected" : "", penalty >= 8 ? "off" : ""]
              .filter(Boolean)
              .join(" ")}
            style={{ left: `${slot.x}%`, top: `${slot.y}%`, pointerEvents: dragging ? "none" : undefined }}
            onPointerDown={(event) => pointerDown(event, index)}
            onPointerMove={pointerMove}
            onPointerUp={pointerUp}
            onPointerCancel={() => {
              dragRef.current = null;
              setGhost(null);
            }}
            aria-label={legend ? `${legend.name}, ${POS_LABEL[slot.pos]}` : `Vaga de ${POS_LABEL[slot.pos]}`}
          >
            {legend ? (
              <>
                <Jersey kit={kit} warn={penalty >= 8} />
                <span className="shirt-name">{legend.short}</span>
                {showPeak ? <span className="shirt-peak">{legend.peak - penalty}</span> : null}
              </>
            ) : (
              <span className="slot-tag">{POS_SHORT[slot.pos]}</span>
            )}
          </button>
        );
      })}
      {ghost ? (
        <div className="drag-ghost" style={{ left: ghost.x, top: ghost.y }}>
          {ghost.name}
        </div>
      ) : null}
    </div>
  );
}

function Jersey({ kit, warn }: { kit: Kit; warn: boolean }) {
  return (
    <svg className="jersey" viewBox="0 0 64 52" aria-hidden="true">
      <path
        d="M18 11 24 6h16l6 5 10 8-6 6-5-3v24H19V22l-5 3-6-6z"
        fill={kit.shirt}
        stroke={kit.trim}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path d="M26 7c1.6 3.2 4 4.6 6 4.6s4.4-1.4 6-4.6" fill="none" stroke={kit.trim} strokeWidth="2" />
      {warn ? <circle cx="50" cy="10" r="5" fill="#ffb0a4" stroke="#3a1210" strokeWidth="1" /> : null}
    </svg>
  );
}
