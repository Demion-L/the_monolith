import { createApp } from 'vue';
import App from './App.vue';
import { initSkin } from './skin';
import './styles/main.css';
import './styles/handover-v2.css';
import './styles/overview.css';
import './styles/unified.css';
import './styles/skins/cosmic-glass.css';
import './styles/themes.css';
import './styles/skins/boring-corporate.css';
import './styles/narrow.css';

initSkin();
createApp(App).mount('#app');
