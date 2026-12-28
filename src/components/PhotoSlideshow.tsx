import { useEffect } from "react";
import { PICTURE_SLIDES } from "../lib/content";

export function PhotoSlideshow({
  index,
  onIndexChange,
}: {
  index: number;
  onIndexChange: (index: number) => void;
}) {
  const slide = PICTURE_SLIDES[index] ?? PICTURE_SLIDES[0];
  const last = PICTURE_SLIDES.length - 1;

  useEffect(() => {
    for (const item of PICTURE_SLIDES) {
      const image = new Image();
      image.src = item.src;
    }
  }, []);

  return (
    <div className="photo-slideshow" data-testid="photo-slideshow">
      <div className="photo-slideshow-frame">
        <button
          type="button"
          className="photo-slideshow-nav"
          data-testid="photo-prev"
          aria-label="Previous photo"
          disabled={index <= 0}
          onClick={() => onIndexChange(Math.max(0, index - 1))}
        >
          ‹
        </button>
        <img src={slide.src} alt={slide.caption} data-testid="photo-slide" />
        <button
          type="button"
          className="photo-slideshow-nav"
          data-testid="photo-next"
          aria-label="Next photo"
          disabled={index >= last}
          onClick={() => onIndexChange(Math.min(last, index + 1))}
        >
          ›
        </button>
      </div>
      <p className="photo-slideshow-caption">
        <span data-testid="photo-caption">{slide.caption}</span>
        <span className="muted" data-testid="photo-count">
          {index + 1} of {PICTURE_SLIDES.length}
        </span>
      </p>
    </div>
  );
}
