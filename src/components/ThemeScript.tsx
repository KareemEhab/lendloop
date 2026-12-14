// Applies a saved Light or Dark choice before the first paint, so the page
// never flashes the wrong theme. System needs no script: CSS follows the
// device setting. The nonce lets it run under the strict Content-Security-Policy.
const script = `try{var t=localStorage.getItem("lendloop-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export function ThemeScript({ nonce }: { nonce?: string }) {
  return (
    <script
      nonce={nonce}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: script }}
    />
  );
}
