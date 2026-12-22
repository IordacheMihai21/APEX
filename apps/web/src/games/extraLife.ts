import { load, save } from "../modes/circuits";

/**
 * An extra life: after a lost daily game the player can watch a rewarded ad for one more go at today's round.
 * One per game per day, kept on this device. Only games without a server leaderboard offer it (not the Daily Quali),
 * so an ad never buys a place on a board.
 */
const KEY = "lapdle-extra-life";

export const extraLives = (game: string, day: string): number => (load<Record<string, number>>(KEY, {})[`${game}:${day}`] ? 1 : 0);

export function grantExtraLife(game: string, day: string) {
  save(KEY, { ...load<Record<string, number>>(KEY, {}), [`${game}:${day}`]: 1 });
}
