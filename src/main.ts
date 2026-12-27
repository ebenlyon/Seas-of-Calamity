import '@fontsource/cinzel/latin-500.css';
import '@fontsource/cinzel/latin-700.css';
import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-700.css';
import './ui/style.css';
import { App } from './ui/app';

const root = document.querySelector<HTMLElement>('#app')!;
try {
  const app = new App(root);
  if (import.meta.env.DEV) (window as any).app = app;
} catch (e) {
  console.error(e);
  root.innerHTML = '<p class="fatal">This game draws in 3D and needs WebGL. Try a recent version of Chrome, Edge, Firefox or Safari, with hardware acceleration switched on.</p>';
}
