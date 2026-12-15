// Entry of the public Defog page (/defog/): pages are kept in this browser only.
import { startDefog } from './app';
import { initDownload } from './download';
import { initFocus } from './focus';
import { initGuide } from './guide';
import { initJump } from './jump';
import { initMonth } from './month';
import { createDefogStore } from './pages';

const store = createDefogStore();
const page = startDefog(store);
initDownload(store, page, initJump(store, page));
initMonth(store, page);
initFocus(page);
initGuide();
