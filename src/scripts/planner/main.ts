// Entry of the public planner (/planner/): the plan is saved in this browser.
import { startPlanner } from './app';
import { createStore } from './store';
import { initVisitorExtras } from './visitor';

const store = createStore();
startPlanner(store);
initVisitorExtras(store);
