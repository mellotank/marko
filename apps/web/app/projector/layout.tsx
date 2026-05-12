import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Marko Bravo — Live Captions'
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover'
};

export default function ProjectorLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#0a0a0a',
        color: '#f8f8f2'
      }}
    >
      {children}
    </div>
  );
}
