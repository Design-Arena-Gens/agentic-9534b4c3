export const metadata = {
  title: 'cx_Freeze EXE Builder',
  description: 'Drag-and-drop cx_Freeze builder generator',
};

import './globals.css';

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
