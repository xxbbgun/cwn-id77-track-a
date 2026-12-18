import "./globals.css";

export const metadata = { title: "RoadCount · นับรถจากภาพถนน" };

export default function RootLayout({ children }) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
