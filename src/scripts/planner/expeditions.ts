// What the signed-in planner knows about expeditions: enough to tag a block, suggest the routine and log a session.
import { DAY_MINUTES, SLOT } from './time';

export interface ExpeditionInfo {
	id: string;
	title: string;
	track: string;
	/** first and last day of the expedition, 'YYYY-MM-DD' */
	start: string;
	end: string;
	routine: Array<{ when: string; what: string; minutes: number }>;
}

/** Blocks are whole 30-minute slots: a 45-minute session takes 60. */
export const sessionBlockLength = (minutes: number): number => Math.min(DAY_MINUTES, Math.max(SLOT, Math.ceil(minutes / SLOT) * SLOT));

/** Expeditions that cover `day`. */
export const activeOn = (all: readonly ExpeditionInfo[], day: string): ExpeditionInfo[] => all.filter((e) => e.start <= day && day <= e.end);
