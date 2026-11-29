/** Browser entry point. */
import { Dashboard } from './interface/dashboard.js';

const app = new Dashboard();
window.neurodash = app;   // handy for inspection from the console
app.init().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('afterbegin', `<p style="padding:12px;color:#ff4d6a">Failed to start: ${e.message}</p>`);
});
