import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'VITALS', description: 'Versatile Informatics and Triage-Accelerated Lifesaving System' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
