import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'APEX BLAST · Smart Roster Management System',
  description:
    'Operational workforce scheduling, brand SLA coverage validation, and conflict resolution for multi-pod D2C operations.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased bg-surface-subtle text-ink">{children}</body>
    </html>
  );
}
