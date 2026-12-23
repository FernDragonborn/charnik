/** What a player can say happened to the hit points. An open enum: the block asks for the act first,
 *  then for the number in the same place (`HpActs`), and the number pad is drawn for one of them. */
export const HP_ACT = { damage: 'damage', heal: 'heal', temp: 'temp' } as const;
export type HpAct = (typeof HP_ACT)[keyof typeof HP_ACT];
