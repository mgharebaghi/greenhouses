import { dotCaption } from "../printing/dot-caption";
import type { Ref } from "react";
import { DOTS_PER_MM, LABEL_FONT, type Label } from "../printing/qr-label";

export default function PrintQrLabel({
  label,
  labelRef,
}: {
  label: Label;
  labelRef: Ref<HTMLDivElement>;
}) {
  const {
    width,
    height,
    side,
    extent,
    modules,
    positions,
    lines,
    baselines,
    path,
  } = label;
  const lineDots = label.lineHeight * DOTS_PER_MM;
  // Keep compact text on 60 × 40 stock identical to the dense grid.
  const captionLimit = label.width === 60 && label.height === 40 ? 8 : 10;
  const captionDots = Math.max(
    8,
    Math.min(captionLimit, Math.round(lineDots) - 1),
  );
  const captions = lines.map((line, index) =>
    side === 10
      ? dotCaption(
          line,
          Math.round(side * DOTS_PER_MM),
          captionDots,
          index === 1,
        )
      : null,
  );
  // Snap the ink origin to the printer grid inside the fixed white square.
  function inset(position: number, bottom = false) {
    const moduleMm = side / extent;
    // Keep four modules below the ink. Place surplus white space above it.
    const origin =
      position +
      (bottom
        ? side - (modules + 4) * moduleMm
        : (side - modules * moduleMm) / 2);
    const snap = bottom ? Math.floor : Math.round;
    const offset =
      (snap(origin * DOTS_PER_MM) / DOTS_PER_MM - position) / moduleMm;
    return Math.max(4, Math.min(extent - modules - 4, offset));
  }
  return (
    <div
      ref={labelRef}
      dir="rtl"
      style={{ width: `${width}mm`, height: `${height}mm` }}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${width} ${height}`}
        style={{
          display: "block",
          width: `${width}mm`,
          height: `${height}mm`,
          maxWidth: "none",
        }}
        role="img"
        aria-label={lines.join("، ") || "QR سفارش"}
      >
        <rect width={width} height={height} fill="white" />
        {positions.map(({ x, y }, index) => {
          const insetX = inset(x);
          const insetY = inset(y, true);
          // Anchor captions to the actual end of the bottom quiet zone.
          const captionY = y + ((insetY + modules + 4) * side) / extent;
          return (
            <g key={index}>
              <svg
                x={x}
                y={y}
                width={side}
                height={side}
                viewBox={`${-insetX} ${-insetY} ${extent} ${extent}`}
              >
                <rect
                  x={-insetX}
                  y={-insetY}
                  width={extent}
                  height={extent}
                  fill="white"
                />
                <path
                  data-qr=""
                  d={path}
                  fill="black"
                  shapeRendering="crispEdges"
                />
              </svg>
              {lines.map((line, index) => {
                const glyphs = captions[index];
                if (glyphs) {
                  const left = Math.round(
                    (x + side / 2) * DOTS_PER_MM - glyphs.width / 2,
                  );
                  const top =
                    captionY +
                    Math.round(index * Math.min(lineDots, captionDots + 1)) /
                      DOTS_PER_MM;
                  return (
                    <path
                      key={index}
                      data-caption=""
                      aria-label={line}
                      fill="black"
                      transform={`translate(${left / DOTS_PER_MM} ${top}) scale(${1 / DOTS_PER_MM})`}
                      d={glyphs.path}
                    />
                  );
                }
                return (
                  <text
                    key={index}
                    x={x + side / 2}
                    y={captionY + (baselines[index] - side)}
                    data-caption=""
                    direction="ltr"
                    style={{
                      fontFamily: LABEL_FONT,
                      fontWeight: 700,
                      fontSize: label.fontSize + "px",
                      textAnchor: "middle",
                      fill: "black",
                    }}
                  >
                    {line}
                  </text>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
