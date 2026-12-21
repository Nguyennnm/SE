import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

interface Props {
  label: string;
  children: ReactNode;
  itemCount: number;
}

export function ProductCarousel({ label, children, itemCount }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const updateScrollState = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const maxScroll = track.scrollWidth - track.clientWidth;
    setCanPrev(track.scrollLeft > 4);
    setCanNext(maxScroll > 4 && track.scrollLeft < maxScroll - 4);
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    updateScrollState();
    const onScroll = () => updateScrollState();
    const onResize = () => updateScrollState();
    track.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateScrollState);
      observer.observe(track);
    }
    return () => {
      track.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
    };
  }, [itemCount, updateScrollState]);

  const scrollByPage = (direction: -1 | 1) => {
    const track = trackRef.current;
    if (!track) return;
    const step = Math.max(240, Math.round(track.clientWidth * 0.82));
    track.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  return (
    <div className="home-carousel-wrap" role="region" aria-roledescription="carousel" aria-label={label}>
      {canPrev && (
        <button
          type="button"
          className="carousel-nav-btn carousel-nav-prev"
          aria-label={`Xem ${label} trước`}
          onClick={() => scrollByPage(-1)}
        >
          <Icon name="chevron" size={18} style={{ transform: 'rotate(180deg)' }} />
        </button>
      )}
      <div className="home-products home-carousel-track" ref={trackRef}>
        {children}
      </div>
      {canNext && (
        <button
          type="button"
          className="carousel-nav-btn carousel-nav-next"
          aria-label={`Xem ${label} tiếp theo`}
          onClick={() => scrollByPage(1)}
        >
          <Icon name="chevron" size={18} />
        </button>
      )}
    </div>
  );
}
