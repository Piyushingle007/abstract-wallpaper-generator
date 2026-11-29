import './styles.css';
import './generators/index.ts';
import { WallpaperAppShell } from './ui/app-shell.ts';

const mount = document.getElementById('app');
if (!mount) {
  throw new Error('Root #app container not found.');
}

new WallpaperAppShell(mount);
