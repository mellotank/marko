import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProjectorCaptionDisplay } from '@/components/ProjectorCaptionDisplay';

describe('ProjectorCaptionDisplay', () => {
  it('renders only the audience-safe fallback when fallback is shown', () => {
    render(<ProjectorCaptionDisplay captions={['Do not show while unavailable']} showFallback />);

    expect(screen.getByText('Translation temporarily unavailable')).toBeTruthy();
    expect(screen.queryByText('Do not show while unavailable')).toBeNull();
  });

  it('renders the last eight captions in order with newest at the bottom', () => {
    const captions = Array.from({ length: 10 }, (_, index) => `Caption ${index + 1}`);
    const { container } = render(<ProjectorCaptionDisplay captions={captions} showFallback={false} />);

    expect(screen.queryByText('Caption 1')).toBeNull();
    expect(screen.queryByText('Caption 2')).toBeNull();

    const renderedCaptions = Array.from(container.querySelectorAll('p')).map((node) => node.textContent);
    expect(renderedCaptions).toEqual([
      'Caption 3',
      'Caption 4',
      'Caption 5',
      'Caption 6',
      'Caption 7',
      'Caption 8',
      'Caption 9',
      'Caption 10'
    ]);
  });

  it('uses the fullscreen dark projector styling', () => {
    const { container } = render(<ProjectorCaptionDisplay captions={['Let us pray.']} showFallback={false} />);
    const display = container.querySelector('main');
    const caption = screen.getByText('Let us pray.');

    expect(display?.style.position).toBe('fixed');
    expect(display?.style.inset).toBe('0px');
    expect(display?.style.justifyContent).toBe('flex-end');
    expect(display?.style.overflow).toBe('hidden');
    expect(display?.style.background).toBe('rgb(10, 10, 10)');
    expect(caption.style.fontSize).toBe('');
    expect(caption.style.fontWeight).toBe('700');
    expect(caption.style.color).toBe('rgb(248, 248, 242)');
    expect(caption.style.transition).toBe('opacity 0.3s ease');
  });
});
