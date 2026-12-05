import './globals.css';

export const metadata = {
  title: 'Virtual HVAC & Building Energy Management System — Edge AI Simulation',
  description: 'High-End Graphical Digital Twin with Simulated HVAC Graphics, Automatic Edge AI & Manual Override Modes',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}

