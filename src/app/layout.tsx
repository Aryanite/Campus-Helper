import type { Metadata, Viewport } from 'next';
import '@/styles/globals.css';
import '@/styles/campus.css';
import '@/styles/room-finder.css';
import '@/styles/timetable-setup.css';
import '@/styles/timetable.css';

export const metadata: Metadata = {
  title: 'Free Period | IILM University',
  description: 'Find classrooms without scheduled bookings and look up your section timetable at IILM University, Greater Noida.',
};

export const viewport: Viewport = { viewportFit: 'cover', interactiveWidget: 'resizes-content' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
