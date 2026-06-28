import { useEffect, useMemo, useState } from "react";

type TextFlippingBoardProps = {
  texts: string[];
  columns?: number;
  intervalMs?: number;
  className?: string;
};

const EMPTY = " ";

function padText(value: string, columns: number) {
  return value.toUpperCase().padEnd(columns, EMPTY).slice(0, columns);
}

export function TextFlippingBoard({
  texts,
  columns = 18,
  intervalMs = 2200,
  className = "",
}: TextFlippingBoardProps) {
  const normalizedTexts = useMemo(() => {
    const safe = texts.length > 0 ? texts : ["UNIAPPLY"];
    return safe.map((text) => padText(text, columns));
  }, [texts, columns]);

  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (normalizedTexts.length <= 1) return;
    const timer = window.setInterval(() => {
      setIndex((value) => (value + 1) % normalizedTexts.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs, normalizedTexts.length]);

  const current = normalizedTexts[index];

  return (
    <div className={`textBoard ${className}`.trim()} aria-label={current.trim()}>
      {current.split("").map((char, charIndex) => (
        <span className="textBoardCell" key={`${index}-${charIndex}-${char}`}>
          <span
            className="textBoardGlyph"
            style={{ animationDelay: `${charIndex * 26}ms` }}
          >
            {char === EMPTY ? "\u00A0" : char}
          </span>
        </span>
      ))}
    </div>
  );
}
