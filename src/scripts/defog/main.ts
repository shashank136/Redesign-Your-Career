// Entry of the public Defog page (/defog/): pages are kept in this browser only.
import { startDefog } from './app';
import { createDefogStore } from './pages';

startDefog(createDefogStore());
