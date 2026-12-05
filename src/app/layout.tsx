import type { Metadata } from 'next';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: 'Free Period | IILM University',
  description: 'Find classrooms without scheduled bookings and look up your section timetable at IILM University, Greater Noida.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
