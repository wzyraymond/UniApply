import type { CSSProperties } from "react";

type ImagesBadgeProps = {
  text: string;
  images: Array<{ src: string; alt: string }>;
  className?: string;
};

export function ImagesBadge({ text, images, className = "" }: ImagesBadgeProps) {
  return (
    <div className={`imagesBadge ${className}`.trim()}>
      <div className="imagesBadgeStack" aria-hidden="true">
        {images.map((image, index) => (
          <img
            key={`${image.alt}-${index}`}
            src={image.src}
            alt=""
            className="imagesBadgeCard"
            style={{ "--badge-index": index } as CSSProperties}
          />
        ))}
      </div>
      <div className="imagesBadgeLabel">
        <span>Workflow</span>
        <strong>{text}</strong>
      </div>
    </div>
  );
}
